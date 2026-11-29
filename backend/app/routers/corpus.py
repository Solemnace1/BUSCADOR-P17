"""Tesis y leyes: detalle, relacionadas, índice de leyes e importación del corpus."""

import json
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, UploadFile
from sqlalchemy import func, select

from app.auditoria import registrar
from app.busqueda import citas, corpus, motor
from app.config import get_settings
from app.deps import DB, Actual, ClienteInfo
from app.models import Articulo, Coleccion, ColeccionElemento, Tesis
from app.permisos import exigir
from app.schemas import (
    ArticuloDetalle,
    ArticuloSalida,
    ImportacionSalida,
    LeySalida,
    Relacionada,
    TesisDetalle,
    TesisResumen,
)

router = APIRouter(tags=["corpus"])

_NO = HTTPException(404, {"codigo": "no_encontrado", "mensaje": "No encontrado."})


async def _en_colecciones(db, usuario, campo, id_) -> list[uuid.UUID]:
    filas = await db.execute(
        select(ColeccionElemento.coleccion_id).join(Coleccion, Coleccion.id == ColeccionElemento.coleccion_id)
        .where(campo == id_, Coleccion.despacho_id == usuario.despacho_id, Coleccion.eliminado_en.is_(None))
    )
    return list(filas.scalars())


async def _tesis(db, id_: uuid.UUID) -> Tesis:
    t = await db.get(Tesis, id_)
    if t is None or t.eliminado_en is not None:
        raise _NO
    return t


@router.get("/tesis/{tesis_id}", response_model=TesisDetalle)
async def tesis(tesis_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "tesis:ver")
    t = await _tesis(db, tesis_id)
    registrar(db, usuario, "ver", "tesis", t.id, detalle={"registro": t.registro}, cliente=cli)
    await db.commit()
    base = TesisResumen.model_validate(t).model_dump()
    return TesisDetalle(
        **base, texto=t.texto, precedentes=t.precedentes, fecha_publicacion=t.fecha_publicacion, fuente=t.fuente,
        cita_escrito=citas.tesis_escrito(t), cita_ficha=citas.tesis_ficha(t),
        colecciones=await _en_colecciones(db, usuario, ColeccionElemento.tesis_id, t.id),
    )


@router.get("/tesis/{tesis_id}/relacionadas", response_model=list[Relacionada])
async def relacionadas(tesis_id: uuid.UUID, usuario: Actual, db: DB):
    exigir(usuario, "tesis:ver")
    t = await _tesis(db, tesis_id)
    return [Relacionada(tesis=x, relevancia=r) for x, r in await motor.relacionadas(db, t)]


@router.delete("/tesis/{tesis_id}", status_code=204)
async def eliminar_tesis(tesis_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    """Retira una tesis del corpus (borrado lógico: deja de salir en búsquedas y alertas)."""
    exigir(usuario, "tesis:eliminar")
    t = await _tesis(db, tesis_id)
    t.eliminado_en = datetime.now(UTC)
    registrar(db, usuario, "eliminar", "tesis", t.id, detalle={"registro": t.registro}, cliente=cli)
    await db.commit()


@router.get("/leyes", response_model=list[LeySalida])
async def leyes(usuario: Actual, db: DB):
    exigir(usuario, "tesis:ver")
    filas = await db.execute(
        select(Articulo.ley, Articulo.ley_nombre, Articulo.ambito, func.count(), func.max(Articulo.ultima_reforma), func.min(Articulo.fuente_url))
        .group_by(Articulo.ley, Articulo.ley_nombre, Articulo.ambito).order_by(Articulo.ambito, Articulo.ley)
    )
    return [LeySalida(ley=a, ley_nombre=b, ambito=c, articulos=n, ultima_reforma=r, fuente_url=u) for a, b, c, n, r, u in filas]


@router.get("/leyes/{ley}", response_model=list[ArticuloSalida])
async def articulos_de(ley: str, usuario: Actual, db: DB):
    exigir(usuario, "tesis:ver")
    filas = (await db.execute(select(Articulo).where(Articulo.ley == ley.upper()).order_by(Articulo.orden))).scalars().all()
    if not filas:
        raise _NO
    return filas


@router.get("/articulos/{articulo_id}", response_model=ArticuloDetalle)
async def articulo(articulo_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "tesis:ver")
    a = await db.get(Articulo, articulo_id)
    if a is None:
        raise _NO
    vecino = lambda cond, orden: select(Articulo.id).where(Articulo.ley == a.ley, cond).order_by(orden).limit(1)  # noqa: E731
    anterior = await db.scalar(vecino(Articulo.orden < a.orden, Articulo.orden.desc()))
    siguiente = await db.scalar(vecino(Articulo.orden > a.orden, Articulo.orden))
    registrar(db, usuario, "ver", "articulo", a.id, detalle={"ley": a.ley, "numero": a.numero}, cliente=cli)
    await db.commit()
    return ArticuloDetalle(
        **ArticuloSalida.model_validate(a).model_dump(), cita=citas.articulo(a),
        anterior=str(anterior) if anterior else None, siguiente=str(siguiente) if siguiente else None,
        colecciones=await _en_colecciones(db, usuario, ColeccionElemento.articulo_id, a.id),
    )


@router.post("/admin/importar", response_model=ImportacionSalida)
async def importar(archivo: UploadFile, usuario: Actual, db: DB, cli: ClienteInfo):
    """Carga tesis y artículos desde un archivo JSON (formato en docs/formato-corpus.md)."""
    exigir(usuario, "corpus:importar")
    datos = await archivo.read(get_settings().max_importacion_mb * 1024 * 1024 + 1)
    if len(datos) > get_settings().max_importacion_mb * 1024 * 1024:
        raise HTTPException(413, {"codigo": "archivo_grande", "mensaje": "El archivo es demasiado grande."})
    try:
        contenido = json.loads(datos)
        lote = corpus.leer(contenido)
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise HTTPException(422, {"codigo": "formato", "mensaje": "El archivo no es JSON válido."}) from None
    except corpus.ErrorCorpus as e:
        raise HTTPException(422, {"codigo": "formato", "mensaje": str(e)}) from None
    if not lote.tesis and not lote.articulos:
        raise HTTPException(422, {"codigo": "formato", "mensaje": "El archivo no trae tesis ni artículos."})
    cuenta = await corpus.importar(db, lote)
    registrar(db, usuario, "importar", "corpus", detalle=cuenta | {"archivo": (archivo.filename or "")[:120]}, cliente=cli)
    await db.commit()
    return cuenta
