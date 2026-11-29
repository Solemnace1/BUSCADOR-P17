"""Conectores con los otros sistemas P17 (Expedientes y Contratos).

El buscador entra a cada sistema con una cuenta de servicio (rol asistente, solo consulta) y
usa su propia búsqueda, así que se respetan los permisos y el aislamiento de ese sistema. Si
un sistema no responde a tiempo, la búsqueda sigue con las demás fuentes y lo indica.
"""

import asyncio
import logging
import time
from dataclasses import dataclass, field

import httpx

from app.config import get_settings

log = logging.getLogger("conectores")


@dataclass
class Hallazgo:
    fuente: str
    id: str
    titulo: str
    subtitulo: str
    fragmento: str
    relevancia: int
    url: str | None = None
    etiquetas: list[str] = field(default_factory=list)


class FuenteNoDisponible(Exception):
    pass


class Conector:
    fuente = ""

    def __init__(self, api: str, correo: str, contrasena: str, web: str = "", transporte: httpx.AsyncBaseTransport | None = None):
        self.api = api.rstrip("/")
        self.correo, self.contrasena, self.web = correo, contrasena, web.rstrip("/")
        self.transporte = transporte
        self._token: str | None = None
        self._expira = 0.0

    @property
    def activo(self) -> bool:
        return bool(self.api and self.correo and self.contrasena)

    def _cliente(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.api, timeout=get_settings().conectores_timeout_s, transport=self.transporte)

    async def _entrar(self, c: httpx.AsyncClient) -> str:
        if self._token and time.monotonic() < self._expira:
            return self._token
        r = await c.post("/auth/login", json={"correo": self.correo, "contrasena": self.contrasena})
        if r.status_code != 200:
            raise FuenteNoDisponible(f"{self.fuente}: no se pudo iniciar sesión ({r.status_code})")
        datos = r.json()
        self._token = datos["access_token"]
        self._expira = time.monotonic() + max(30, int(datos.get("expira_en_segundos", 900)) - 60)
        return self._token

    async def _get(self, ruta: str, params: dict) -> object:
        async with self._cliente() as c:
            for intento in (1, 2):
                token = await self._entrar(c)
                r = await c.get(ruta, params=params, headers={"Authorization": f"Bearer {token}"})
                if r.status_code == 401 and intento == 1:
                    self._token = None  # el token caducó o se revocó: entrar de nuevo una vez
                    continue
                if r.status_code != 200:
                    raise FuenteNoDisponible(f"{self.fuente}: respuesta {r.status_code}")
                return r.json()
        raise FuenteNoDisponible(self.fuente)

    async def buscar(self, q: str) -> list[Hallazgo]:
        raise NotImplementedError


class Expedientes(Conector):
    fuente = "expediente"

    async def buscar(self, q: str) -> list[Hallazgo]:
        datos = await self._get("/buscar", {"q": q[:100]})
        salida = []
        for i, e in enumerate(datos.get("expedientes", [])):  # type: ignore[union-attr]
            organo = (e.get("organo") or {}).get("nombre")
            salida.append(Hallazgo(
                fuente=self.fuente, id=e["id"], titulo=f"Causa {e['numero_causa']}",
                subtitulo=" · ".join(x for x in [", ".join(e.get("clientes") or []), organo] if x),
                fragmento=f"Etapa: {e.get('etapa', '').replace('_', ' ')} · Estado: {e.get('estado', '')}",
                relevancia=max(60, 92 - 4 * i), url=f"{self.web}/expedientes/{e['id']}" if self.web else None,
                etiquetas=[e.get("materia", "").capitalize()],
            ))
        return salida


class Contratos(Conector):
    fuente = "contrato"

    async def buscar(self, q: str) -> list[Hallazgo]:
        datos = await self._get("/buscar", {"q": q[:200], "limite": 10})
        return [
            Hallazgo(
                fuente=self.fuente, id=r["clausula_id"], titulo=f"{r['clausula_numero']}. {r['clausula_titulo']}",
                subtitulo=f"{r['contrato']} · {r['cliente']}", fragmento=r["fragmento"],
                relevancia=round(100 * min(1.0, float(r["puntaje"]) / 0.45)) if float(r["puntaje"]) < 1 else 95,
                url=f"{self.web}/contratos/{r['contrato_id']}?clausula={r['clausula_id']}" if self.web else None,
            )
            for r in datos  # type: ignore[union-attr]
        ]


_CONECTORES: dict[str, Conector] | None = None


def conectores() -> dict[str, Conector]:
    global _CONECTORES
    if _CONECTORES is None:
        s = get_settings()
        _CONECTORES = {
            "expediente": Expedientes(s.expedientes_api_url, s.expedientes_correo, s.expedientes_contrasena, s.expedientes_web_url),
            "contrato": Contratos(s.contratos_api_url, s.contratos_correo, s.contratos_contrasena, s.contratos_web_url),
        }
    return _CONECTORES


def reiniciar(nuevos: dict[str, Conector] | None = None) -> None:
    global _CONECTORES
    _CONECTORES = nuevos


async def buscar_externos(q: str, fuentes: set[str]) -> tuple[list[Hallazgo], list[str], list[str]]:
    """Devuelve (hallazgos, fuentes consultadas, fuentes que fallaron)."""
    activos = {k: c for k, c in conectores().items() if k in fuentes and c.activo}
    resultados = await asyncio.gather(*(c.buscar(q) for c in activos.values()), return_exceptions=True)
    hallazgos, fallas = [], []
    for (k, _), r in zip(activos.items(), resultados, strict=True):
        if isinstance(r, BaseException):
            log.warning("conector %s: %s", k, r)
            fallas.append(k)
        else:
            hallazgos.extend(r)
    return hallazgos, list(activos), fallas
