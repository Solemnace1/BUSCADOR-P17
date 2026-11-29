"""Panel de inicio y auditoría."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.busqueda.conectores import conectores
from app.deps import DB, Actual
from app.models import AlertaTema, Articulo, Auditoria, Busqueda, Coleccion, Tesis, TipoTesis
from app.permisos import exigir
from app.routers.colecciones import _resumen
from app.schemas import AuditoriaSalida, Pagina, Resumen

router = APIRouter(tags=["panel"])


@router.get("/dashboard/resumen", response_model=Resumen)
async def resumen(usuario: Actual, db: DB):
    exigir(usuario, "buscar")
    viva = Tesis.eliminado_en.is_(None)
    semana = datetime.now(UTC) - timedelta(days=7)

    async def n(q):
        return await db.scalar(q) or 0

    colecciones = (await db.execute(
        select(Coleccion).where(Coleccion.despacho_id == usuario.despacho_id, Coleccion.eliminado_en.is_(None))
        .order_by(Coleccion.actualizado_en.desc()).limit(4)
    )).scalars().all()
    recientes = (await db.execute(
        select(Busqueda).where(Busqueda.usuario_id == usuario.id, Busqueda.oculta.is_(False)).order_by(Busqueda.creado_en.desc()).limit(6)
    )).scalars().all()
    nuevas = (await db.execute(
        select(Tesis).where(viva).order_by(Tesis.fecha_publicacion.desc().nulls_last(), Tesis.registro.desc()).limit(5)
    )).scalars().all()
    return Resumen(
        tesis=await n(select(func.count()).where(viva)),
        jurisprudencias=await n(select(func.count()).where(viva, Tesis.tipo == TipoTesis.jurisprudencia)),
        articulos=await n(select(func.count()).select_from(Articulo)),
        leyes=await n(select(func.count(func.distinct(Articulo.ley)))),
        tesis_nuevas_semana=await n(select(func.count()).where(viva, Tesis.creado_en >= semana)),
        colecciones=await n(select(func.count()).where(Coleccion.despacho_id == usuario.despacho_id, Coleccion.eliminado_en.is_(None))),
        alertas_activas=await n(select(func.count()).where(AlertaTema.usuario_id == usuario.id, AlertaTema.activa.is_(True))),
        fuentes={"tesis": True, "articulo": True, **{k: c.activo for k, c in conectores().items()}},
        busquedas_recientes=recientes,
        colecciones_recientes=[_resumen(c) for c in colecciones],
        tesis_recientes=nuevas,
    )


@router.get("/auditoria", response_model=Pagina[AuditoriaSalida])
async def auditoria(usuario: Actual, db: DB, accion: str | None = None, usuario_id: uuid.UUID | None = None,
                    pagina: int = Query(1, ge=1), limite: int = Query(50, ge=1, le=100)):
    """Quién buscó qué, qué guardó y qué exportó."""
    exigir(usuario, "auditoria:ver")
    q = select(Auditoria).where(Auditoria.despacho_id == usuario.despacho_id)
    if accion:
        q = q.where(Auditoria.accion == accion)
    if usuario_id:
        q = q.where(Auditoria.usuario_id == usuario_id)
    total = await db.scalar(select(func.count()).select_from(q.subquery()))
    filas = (await db.execute(q.order_by(Auditoria.creado_en.desc()).offset((pagina - 1) * limite).limit(limite))).scalars().all()
    return Pagina(elementos=filas, total=total or 0, pagina=pagina, limite=limite)
