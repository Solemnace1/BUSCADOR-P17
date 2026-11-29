"""Alertas por tema de cada usuario."""

import uuid

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from app import alertas as motor_alertas
from app.auditoria import registrar
from app.deps import DB, Actual, ClienteInfo, verificar_version
from app.models import AlertaTema, AvisoAlerta
from app.permisos import exigir
from app.schemas import AlertaCambio, AlertaEntrada, AlertaSalida, AvisoSalida, Relacionada

router = APIRouter(prefix="/alertas", tags=["alertas"])


async def _propia(db, usuario, alerta_id: uuid.UUID) -> AlertaTema:
    a = await db.get(AlertaTema, alerta_id)
    if a is None or a.usuario_id != usuario.id:
        raise HTTPException(404, {"codigo": "no_encontrado", "mensaje": "No encontrado."})
    return a


async def _salida(db, a: AlertaTema) -> AlertaSalida:
    s = AlertaSalida.model_validate(a)
    s.avisos = await db.scalar(select(func.count()).where(AvisoAlerta.alerta_id == a.id)) or 0
    return s


@router.get("", response_model=list[AlertaSalida])
async def listar(usuario: Actual, db: DB):
    exigir(usuario, "alerta:administrar")
    filas = (await db.execute(select(AlertaTema).where(AlertaTema.usuario_id == usuario.id).order_by(AlertaTema.creado_en.desc()))).scalars()
    return [await _salida(db, a) for a in filas]


@router.post("", response_model=AlertaSalida, status_code=201)
async def crear(datos: AlertaEntrada, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "alerta:administrar")
    a = AlertaTema(**datos.model_dump(), usuario_id=usuario.id, despacho_id=usuario.despacho_id)
    db.add(a)
    await db.flush()
    registrar(db, usuario, "crear", "alerta", a.id, detalle={"tema": a.tema}, cliente=cli)
    await db.commit()
    return await _salida(db, a)


@router.put("/{alerta_id}", response_model=AlertaSalida)
async def editar(alerta_id: uuid.UUID, datos: AlertaCambio, usuario: Actual, db: DB):
    exigir(usuario, "alerta:administrar")
    a = await _propia(db, usuario, alerta_id)
    verificar_version(a, datos.version)
    for k, v in datos.model_dump(exclude={"version"}).items():
        setattr(a, k, v)
    await db.commit()
    return await _salida(db, a)


@router.delete("/{alerta_id}", status_code=204)
async def eliminar(alerta_id: uuid.UUID, usuario: Actual, db: DB, cli: ClienteInfo):
    exigir(usuario, "alerta:administrar")
    a = await _propia(db, usuario, alerta_id)
    await db.delete(a)
    registrar(db, usuario, "eliminar", "alerta", a.id, detalle={"tema": a.tema}, cliente=cli)
    await db.commit()


@router.get("/{alerta_id}/avisos", response_model=list[AvisoSalida])
async def avisos(alerta_id: uuid.UUID, usuario: Actual, db: DB):
    """Historial: las tesis que esta alerta ha avisado."""
    a = await _propia(db, usuario, alerta_id)
    return (await db.execute(select(AvisoAlerta).where(AvisoAlerta.alerta_id == a.id).order_by(AvisoAlerta.creado_en.desc()).limit(100))).scalars().all()


@router.get("/{alerta_id}/vista-previa", response_model=list[Relacionada])
async def vista_previa(alerta_id: uuid.UUID, usuario: Actual, db: DB):
    """Qué tesis del corpus actual coinciden con el tema, para ajustar la alerta antes de esperar una semana."""
    a = await _propia(db, usuario, alerta_id)
    return [Relacionada(tesis=t, relevancia=r) for t, r in await motor_alertas.coincidencias(db, a, None, 10)]
