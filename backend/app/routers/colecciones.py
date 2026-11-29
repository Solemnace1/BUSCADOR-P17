"""Colecciones: carpetas de tesis y artículos por caso."""

import asyncio
import uuid
from datetime import UTC, datetime
from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from sqlalchemy import select

from app import reporte
from app.auditoria import registrar
from app.deps import DB, Actual, ClienteInfo, obtener, verificar_version
from app.models import Articulo, Coleccion, ColeccionElemento, Tesis, TipoElemento
from app.permisos import exigir
from app.schemas import (
    ColeccionCambio,
    ColeccionDetalle,
    ColeccionEntrada,
    ColeccionResumen,
    ElementoEntrada,
    ElementoSalida,
    NotaCambio,
)

router = APIRouter(prefix="/colecciones", tags=["colecciones"])


def _resumen(c: Coleccion, n: int | None = None) -> ColeccionResumen:
    r = ColeccionResumen.model_validate(c)
    r.elementos_count = len(c.elementos) if n is None else n
    return r


def _detalle(c: Coleccion) -> ColeccionDetalle:
    return ColeccionDetalle(**_resumen(c).model_dump(), elementos=[ElementoSalida.model_validate(x) for x in c.elementos])


@router.get("", response_model=list[ColeccionResumen])
async def listar(usuario: Actual, db: DB):
    exigir(usuario, "coleccion:ver")
    filas = (await db.execute(
        select(Coleccion).where(Coleccion.despacho_id == usuario.despacho_id, Coleccion.eliminado_en.is_(None))
        .order_by(Coleccion.actualizado_en.desc())
    )).scalars().all()
    return [_resumen(c) for c in filas]


@router.post("", response_model=ColeccionResumen, status_code=201)
async def crear(datos: ColeccionEntrada, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "coleccion:crear")
    c = Coleccion(**datos.model_dump(), despacho_id=usuario.despacho_id, creado_por=usuario.id, elementos=[])
    db.add(c)
    await db.flush()
    registrar(db, usuario, "crear", "coleccion", c.id, c.id, {"nombre": c.nombre}, cli)
    await db.commit()
    return _resumen(c, 0)


@router.get("/{coleccion_id}", response_model=ColeccionDetalle)
async def ver(coleccion_id: uuid.UUID, usuario: Actual, db: DB):
    exigir(usuario, "coleccion:ver")
    return _detalle(await obtener(db, Coleccion, coleccion_id, usuario))


@router.put("/{coleccion_id}", response_model=ColeccionResumen)
async def editar(coleccion_id: uuid.UUID, datos: ColeccionCambio, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "coleccion:editar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    verificar_version(c, datos.version)
    for k, v in datos.model_dump(exclude={"version"}).items():
        setattr(c, k, v)
    registrar(db, usuario, "editar", "coleccion", c.id, c.id, {"nombre": c.nombre}, cli)
    await db.commit()
    return _resumen(c)


@router.delete("/{coleccion_id}", status_code=204)
async def eliminar(coleccion_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "coleccion:eliminar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    c.eliminado_en = datetime.now(UTC)
    registrar(db, usuario, "eliminar", "coleccion", c.id, c.id, {"nombre": c.nombre}, cli)
    await db.commit()


@router.post("/{coleccion_id}/tesis", response_model=ElementoSalida, status_code=201)
async def agregar(coleccion_id: uuid.UUID, datos: ElementoEntrada, usuario: Actual, db: DB, cli: ClienteInfo):
    """Agrega una tesis o un artículo (uno de los dos). Agregar lo que ya está responde 409."""
    exigir(usuario, "coleccion:editar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    if bool(datos.tesis_id) == bool(datos.articulo_id):
        raise HTTPException(422, {"codigo": "validacion", "mensaje": "Indica una tesis o un artículo."})
    if datos.tesis_id:
        t = await db.get(Tesis, datos.tesis_id)
        if t is None or t.eliminado_en is not None:
            raise HTTPException(404, {"codigo": "no_encontrado", "mensaje": "No encontrado."})
        ya = any(x.tesis_id == t.id for x in c.elementos)
        e = ColeccionElemento(tipo=TipoElemento.tesis, tesis_id=t.id, tesis=t)
    else:
        a = await db.get(Articulo, datos.articulo_id)
        if a is None:
            raise HTTPException(404, {"codigo": "no_encontrado", "mensaje": "No encontrado."})
        ya = any(x.articulo_id == a.id for x in c.elementos)
        e = ColeccionElemento(tipo=TipoElemento.articulo, articulo_id=a.id, articulo=a)
    if ya:
        raise HTTPException(409, {"codigo": "duplicado", "mensaje": "Ya está en esta colección."})
    e.coleccion_id, e.nota, e.agregado_por = c.id, datos.nota, usuario.id
    c.elementos.append(e)
    c.actualizado_en = datetime.now(UTC)
    await db.flush()
    registrar(db, usuario, "agregar", "coleccion", c.id, c.id, {"tesis_id": datos.tesis_id, "articulo_id": datos.articulo_id}, cli)
    await db.commit()
    return ElementoSalida.model_validate(e)


async def _elemento(db, c: Coleccion, elemento_id: uuid.UUID) -> ColeccionElemento:
    """Acepta el id del elemento o el de la tesis/artículo guardado."""
    for x in c.elementos:
        if elemento_id in (x.id, x.tesis_id, x.articulo_id):
            return x
    raise HTTPException(404, {"codigo": "no_encontrado", "mensaje": "No encontrado."})


@router.put("/{coleccion_id}/tesis/{elemento_id}", response_model=ElementoSalida)
async def nota(coleccion_id: uuid.UUID, elemento_id: uuid.UUID, datos: NotaCambio, usuario: Actual, db: DB):
    exigir(usuario, "coleccion:editar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    e = await _elemento(db, c, elemento_id)
    e.nota = datos.nota
    c.actualizado_en = datetime.now(UTC)
    await db.commit()
    return ElementoSalida.model_validate(e)


@router.delete("/{coleccion_id}/tesis/{elemento_id}", status_code=204)
async def quitar(coleccion_id: uuid.UUID, elemento_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "coleccion:editar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    e = await _elemento(db, c, elemento_id)
    c.elementos.remove(e)
    c.actualizado_en = datetime.now(UTC)
    registrar(db, usuario, "quitar", "coleccion", c.id, c.id, {"tesis_id": e.tesis_id, "articulo_id": e.articulo_id}, cli)
    await db.commit()


@router.get("/{coleccion_id}/exportar.pdf")
async def exportar(coleccion_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "coleccion:exportar")
    c = await obtener(db, Coleccion, coleccion_id, usuario)
    pdf = await asyncio.to_thread(reporte.generar, c, usuario.despacho.nombre, usuario.nombre_completo)
    registrar(db, usuario, "exportar", "coleccion", c.id, c.id, {"elementos": len(c.elementos)}, cli)
    await db.commit()
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(c.nombre)}.pdf", "Cache-Control": "no-store"})
