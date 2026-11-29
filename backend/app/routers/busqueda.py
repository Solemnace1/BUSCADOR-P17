"""Búsqueda universal, sugerencias e historial."""

import uuid

from fastapi import APIRouter, Query
from sqlalchemy import func, select, update

from app.auditoria import registrar
from app.busqueda import motor
from app.deps import DB, Actual, ClienteInfo
from app.models import Busqueda
from app.permisos import exigir
from app.schemas import BusquedaHistorial, BusquedaSalida, Pagina, ResultadoSalida, Sugerencia

router = APIRouter(tags=["búsqueda"])


@router.get("/buscar", response_model=BusquedaSalida)
async def buscar(
    usuario: Actual,
    db: DB,
    cli: ClienteInfo,
    q: str = Query(..., min_length=2, max_length=300),
    fuentes: str | None = Query(None, description="Separadas por coma: tesis, articulo, expediente, contrato"),
    materia: str | None = Query(None, max_length=30),
    instancia: str | None = Query(None, max_length=40),
    epoca: str | None = Query(None, max_length=40),
    anio: int | None = Query(None, ge=1917, le=2100),
    tipo: str | None = Query(None, max_length=20),
    ley: str | None = Query(None, max_length=30),
    pagina: int = Query(1, ge=1, le=50),
    limite: int = Query(20, ge=1, le=50),
):
    exigir(usuario, "buscar")
    elegidas = {f.strip() for f in (fuentes or "").split(",") if f.strip() in motor.FUENTES} or set(motor.FUENTES)
    f = motor.Filtros(fuentes=elegidas, materia=materia, instancia=instancia, epoca=epoca, anio=anio, tipo=tipo, ley=ley)
    r = await motor.buscar(db, q.strip(), f, pagina, limite)
    busqueda_id = None
    if pagina == 1:
        b = Busqueda(despacho_id=usuario.despacho_id, usuario_id=usuario.id, consulta=q.strip(), filtros=f.como_dict(), resultados_count=r.total)
        db.add(b)
        await db.flush()
        busqueda_id = b.id
        registrar(db, usuario, "buscar", "busqueda", b.id, detalle={"consulta": q.strip()[:120], "resultados": r.total}, cliente=cli)
        await db.commit()
    return BusquedaSalida(
        resultados=[ResultadoSalida(**x.__dict__) for x in r.resultados], total=r.total, por_fuente=r.por_fuente,
        fuentes_no_disponibles=r.fuentes_no_disponibles, pagina=r.pagina, limite=r.limite, busqueda_id=busqueda_id,
    )


@router.get("/sugerencias", response_model=list[Sugerencia])
async def sugerencias(usuario: Actual, db: DB, q: str = Query(..., min_length=1, max_length=120)):
    exigir(usuario, "buscar")
    historial = (await db.execute(
        select(Busqueda.consulta).where(Busqueda.usuario_id == usuario.id, Busqueda.oculta.is_(False))
        .order_by(Busqueda.creado_en.desc()).limit(50)
    )).scalars().all()
    unicos = list(dict.fromkeys(historial))
    return await motor.sugerencias(db, q, unicos)


@router.get("/historial", response_model=Pagina[BusquedaHistorial])
async def historial(usuario: Actual, db: DB, pagina: int = Query(1, ge=1), limite: int = Query(30, ge=1, le=100)):
    """Tus búsquedas, para repetir una sin escribirla. Cada quien ve solo las suyas."""
    exigir(usuario, "buscar")
    base = select(Busqueda).where(Busqueda.usuario_id == usuario.id, Busqueda.oculta.is_(False))
    total = await db.scalar(select(func.count()).select_from(base.subquery())) or 0
    filas = (await db.execute(base.order_by(Busqueda.creado_en.desc()).offset((pagina - 1) * limite).limit(limite))).scalars().all()
    return Pagina(elementos=filas, total=total, pagina=pagina, limite=limite)


@router.delete("/historial", status_code=204)
async def borrar_historial(usuario: Actual, db: DB, busqueda_id: uuid.UUID | None = None):
    """Quita búsquedas de tu historial. La bitácora de auditoría no cambia."""
    q = update(Busqueda).where(Busqueda.usuario_id == usuario.id)
    if busqueda_id:
        q = q.where(Busqueda.id == busqueda_id)
    await db.execute(q.values(oculta=True))
    await db.commit()
