"""Alertas por tema: correo semanal con las tesis nuevas que coinciden con cada tema.

Lo corre un cron externo (`python -m app.cli alertas`). Es idempotente: cada par
alerta-tesis se registra una sola vez (restricción única) y solo se marca como enviado cuando
el correo salió; si el envío falla, se reintenta en la siguiente corrida sin duplicar.
"""

import logging
from collections import defaultdict
from datetime import UTC, datetime
from xml.sax.saxutils import escape

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import correo
from app.busqueda.embeddings import vectorizar
from app.busqueda.motor import puntuar
from app.busqueda.texto import normalizar
from app.config import get_settings
from app.models import AlertaTema, AvisoAlerta, Tesis, Usuario

log = logging.getLogger("alertas")
UMBRAL = 45


async def coincidencias(db: AsyncSession, alerta: AlertaTema, desde: datetime | None, limite: int = 20) -> list[tuple[Tesis, int]]:
    q = select(Tesis).where(Tesis.eliminado_en.is_(None))
    if desde:
        q = q.where(Tesis.creado_en > desde)
    if alerta.materia:
        q = q.where(Tesis.materias.any(alerta.materia))
    vec = (await vectorizar([alerta.tema], tipo="query"))[0]
    d = Tesis.embedding.cosine_distance(vec)
    filas = (await db.execute(q.add_columns(d.label("d")).order_by(d).limit(300))).all()
    salida = []
    for t, dist in filas:
        r = puntuar(alerta.tema, t.texto_busqueda, normalizar(t.rubro), 1 - float(dist) if dist is not None else 0.0)
        if r >= UMBRAL:
            salida.append((t, r))
    return sorted(salida, key=lambda x: -x[1])[:limite]


def _html(usuario: Usuario, grupos: list[tuple[AlertaTema, list[AvisoAlerta]]]) -> str:
    web = get_settings().frontend_url.rstrip("/")
    partes = [f"<p>Hola, {escape(usuario.nombre_completo.split()[0])}. Estas son las tesis nuevas de tus temas:</p>"]
    for alerta, avisos in grupos:
        partes.append(f"<h3 style='color:#1e3a5f;margin:20px 0 6px'>{escape(alerta.tema)}</h3>")
        for a in avisos:
            t = a.tesis
            partes.append(
                f"<p style='margin:0 0 12px'><a href='{web}/tesis/{t.id}' style='color:#1e3a5f;font-weight:600'>{escape(t.rubro)}</a><br>"
                f"<span style='color:#4b5563;font-size:13px'>{escape(t.clave)} · {escape(t.instancia)} · Registro digital {t.registro}</span><br>"
                f"{escape(t.resumen)}<br><a href='{escape(t.fuente_url)}' style='font-size:13px'>Ver en el Semanario Judicial</a></p>"
            )
    partes.append("<p style='color:#6b7280;font-size:12px'>Puedes pausar o borrar tus alertas en Buscador P17 → Alertas.</p>")
    return "".join(partes)


async def enviar_alertas(db: AsyncSession, ahora: datetime | None = None) -> dict[str, int]:
    ahora = ahora or datetime.now(UTC)
    cuenta = {"alertas": 0, "avisos_nuevos": 0, "correos": 0, "fallidos": 0}
    alertas = (await db.execute(
        select(AlertaTema).join(Usuario, Usuario.id == AlertaTema.usuario_id)
        .where(AlertaTema.activa.is_(True), Usuario.activo.is_(True))
    )).scalars().all()
    pendientes: dict = defaultdict(list)
    for alerta in alertas:
        cuenta["alertas"] += 1
        ya = set((await db.execute(select(AvisoAlerta.tesis_id).where(AvisoAlerta.alerta_id == alerta.id))).scalars())
        for t, r in await coincidencias(db, alerta, alerta.ultimo_envio or alerta.creado_en):
            if t.id not in ya:
                db.add(AvisoAlerta(alerta_id=alerta.id, tesis_id=t.id, relevancia=r, tesis=t))
                cuenta["avisos_nuevos"] += 1
        await db.flush()
        sin_enviar = (await db.execute(
            select(AvisoAlerta).where(AvisoAlerta.alerta_id == alerta.id, AvisoAlerta.enviado_en.is_(None)).order_by(AvisoAlerta.relevancia.desc())
        )).scalars().all()
        if sin_enviar:
            pendientes[alerta.usuario_id].append((alerta, list(sin_enviar)))
        else:
            alerta.ultimo_envio = ahora
    for usuario_id, grupos in pendientes.items():
        usuario = await db.get(Usuario, usuario_id)
        n = sum(len(a) for _, a in grupos)
        try:
            await correo.enviar(usuario.correo, f"Buscador P17: {n} tesis nueva{'s' if n != 1 else ''} de tus temas", _html(usuario, grupos))
        except Exception as e:  # el correo se reintenta en la siguiente corrida
            log.warning("alerta para %s falló: %s", usuario.correo, e)
            cuenta["fallidos"] += 1
            continue
        for alerta, avisos in grupos:
            for a in avisos:
                a.enviado_en = ahora
            alerta.ultimo_envio = ahora
        cuenta["correos"] += 1
    await db.commit()
    return cuenta
