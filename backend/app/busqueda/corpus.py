"""Carga del corpus: tesis del Semanario y artículos de leyes.

El archivo de importación es JSON con dos listas, `tesis` y `articulos` (ver
`docs/formato-corpus.md`). Cada entrada se valida, se actualiza si ya existe (por registro
digital o por ley + artículo) y se le calculan el resumen, el texto de búsqueda y el vector.
Toda entrada debe traer la liga a su fuente oficial: el contenido nunca se presenta como propio.
"""

from datetime import date
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.busqueda.embeddings import vectorizar
from app.busqueda.resumen import resumir
from app.busqueda.texto import limpiar, normalizar
from app.models import Articulo, Tesis, TipoTesis

DOMINIOS_OFICIALES = ("scjn.gob.mx", "diputados.gob.mx", "dof.gob.mx", "congresochihuahua.gob.mx",
                      "congresochihuahua2.gob.mx", "chihuahua.gob.mx", "ordenjuridico.gob.mx")
MATERIAS = ("penal", "civil", "familiar", "laboral", "administrativa", "constitucional", "comun")


def _oficial(url: str) -> str:
    p = urlparse(url)
    host = (p.hostname or "").lower()
    if p.scheme != "https" or not any(host == d or host.endswith("." + d) for d in DOMINIOS_OFICIALES):
        raise ValueError("La liga debe ser HTTPS y apuntar a la fuente oficial (SCJN, DOF, Cámara de Diputados o Congreso del Estado).")
    return url


class TesisEntrada(BaseModel):
    registro: int = Field(gt=0)
    clave: str = Field(min_length=1, max_length=80)
    rubro: str = Field(min_length=10)
    texto: str = Field(min_length=20)
    precedentes: str | None = None
    materias: list[str] = Field(min_length=1)
    instancia: str = Field(min_length=3, max_length=120)
    epoca: str = Field(min_length=3, max_length=40)
    anio: int | None = Field(None, ge=1917, le=2100)
    fecha_publicacion: date | None = None
    fuente: str = Field("Semanario Judicial de la Federación", max_length=300)
    fuente_url: str
    tipo: Literal["jurisprudencia", "aislada"]

    @field_validator("fuente_url")
    @classmethod
    def _url(cls, v: str) -> str:
        return _oficial(v)

    @field_validator("materias")
    @classmethod
    def _materias(cls, v: list[str]) -> list[str]:
        salida = []
        for m in v:
            n = normalizar(m).replace("administrativo", "administrativa")
            if n not in MATERIAS:
                raise ValueError(f"Materia desconocida: {m}")
            salida.append(n)
        return sorted(set(salida))


class ArticuloEntrada(BaseModel):
    ley: str = Field(pattern=r"^[A-Z0-9]{2,30}$")
    ley_nombre: str = Field(min_length=5, max_length=200)
    ambito: Literal["federal", "chihuahua"] = "federal"
    materia: str = "penal"
    numero: str = Field(min_length=1, max_length=20)
    orden: int = 0
    ubicacion: str | None = Field(None, max_length=300)
    texto: str = Field(min_length=3)
    ultima_reforma: date | None = None
    fuente_url: str

    @field_validator("fuente_url")
    @classmethod
    def _url(cls, v: str) -> str:
        return _oficial(v)


class ArchivoCorpus(BaseModel):
    tesis: list[TesisEntrada] = []
    articulos: list[ArticuloEntrada] = []


class ErrorCorpus(ValueError):
    pass


def leer(datos: dict | list) -> ArchivoCorpus:
    if isinstance(datos, list):
        datos = {"tesis": [d for d in datos if "registro" in d], "articulos": [d for d in datos if "ley" in d]}
    try:
        return ArchivoCorpus.model_validate(datos)
    except ValidationError as e:
        primero = e.errors()[0]
        donde = ".".join(str(x) for x in primero["loc"])
        raise ErrorCorpus(f"{donde}: {primero['msg'].removeprefix('Value error, ')}") from None


def busqueda_tesis(t) -> str:
    return normalizar(f"{t.clave} {t.rubro} {t.texto}")


def busqueda_articulo(a) -> str:
    return normalizar(f"articulo {a.numero} {a.ley} {a.ley_nombre} {a.ubicacion or ''} {a.texto}")


async def importar(db: AsyncSession, archivo: ArchivoCorpus, lote: int = 64) -> dict[str, int]:
    """Inserta o actualiza. Devuelve cuántas tesis y artículos se crearon y actualizaron."""
    cuenta = {"tesis_nuevas": 0, "tesis_actualizadas": 0, "articulos_nuevos": 0, "articulos_actualizados": 0}

    existentes = {t.registro: t for t in (await db.execute(
        select(Tesis).where(Tesis.registro.in_([x.registro for x in archivo.tesis] or [-1]))
    )).scalars()}
    for i in range(0, len(archivo.tesis), lote):
        parte = archivo.tesis[i : i + lote]
        vectores = await vectorizar([f"{x.rubro}. {x.texto}" for x in parte])
        for x, v in zip(parte, vectores, strict=True):
            texto = limpiar(x.texto)
            t = existentes.get(x.registro)
            # El resumen se genera una sola vez: solo si la tesis es nueva o su texto cambió.
            if t is None or limpiar(t.texto) != texto or t.rubro != x.rubro.strip():
                resumen, origen = resumir(x.rubro, texto)
            else:
                resumen, origen = t.resumen, t.resumen_origen
            datos = x.model_dump(exclude={"tipo"}) | {
                "texto": texto, "rubro": x.rubro.strip(), "tipo": TipoTesis(x.tipo), "resumen": resumen,
                "resumen_origen": origen, "embedding": v, "eliminado_en": None,
            }
            if t is None:
                t = Tesis(**datos)
                db.add(t)
                cuenta["tesis_nuevas"] += 1
            else:
                for k, val in datos.items():
                    setattr(t, k, val)
                cuenta["tesis_actualizadas"] += 1
            t.texto_busqueda = busqueda_tesis(t)

    claves = {(x.ley, x.numero) for x in archivo.articulos}
    actuales = {(a.ley, a.numero): a for a in (await db.execute(
        select(Articulo).where(Articulo.ley.in_({k[0] for k in claves} or {"-"}))
    )).scalars() if (a.ley, a.numero) in claves}
    for i in range(0, len(archivo.articulos), lote):
        parte = archivo.articulos[i : i + lote]
        vectores = await vectorizar([f"Artículo {x.numero} {x.ley_nombre}. {x.ubicacion or ''} {x.texto}" for x in parte])
        for x, v in zip(parte, vectores, strict=True):
            datos = x.model_dump() | {"texto": limpiar(x.texto), "embedding": v}
            a = actuales.get((x.ley, x.numero))
            if a is None:
                a = Articulo(**datos)
                db.add(a)
                cuenta["articulos_nuevos"] += 1
            else:
                for k, val in datos.items():
                    setattr(a, k, val)
                cuenta["articulos_actualizados"] += 1
            a.texto_busqueda = busqueda_articulo(a)
    await db.flush()
    return cuenta
