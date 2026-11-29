import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://p17:p17@localhost:5432/buscador_test")
os.environ["CORREO_BACKEND"] = "consola"
os.environ["ENTORNO"] = "test"
os.environ["IA_PROVEEDOR"] = "extracto"

from dataclasses import dataclass  # noqa: E402

import httpx  # noqa: E402
import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import text  # noqa: E402

from alembic import command  # noqa: E402
from app import correo  # noqa: E402
from app.busqueda import conectores, corpus  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Despacho, Rol, Usuario  # noqa: E402
from app.routers.auth import limitador_login  # noqa: E402
from app.security import hashear  # noqa: E402

CONTRASENA = "Prueba-Segura-2026"
_HASH = hashear(CONTRASENA)
TABLAS = ["aviso_alerta", "alerta_tema", "coleccion_elemento", "coleccion", "busqueda", "tesis", "articulo", "auditoria", "sesion",
          "acceso_recurso", "usuario", "despacho"]

# Corpus de PRUEBA para las pruebas automáticas: textos y registros inventados, que nunca se
# muestran como tesis reales (el corpus real vive en data/corpus.json con sus ligas oficiales).
SJF = "https://sjf2.scjn.gob.mx/detalle/tesis/"
TESIS_PRUEBA = [
    {"registro": 9000001, "clave": "PRUEBA 1/2024 (11a.)", "tipo": "jurisprudencia", "materias": ["Penal"], "instancia": "Primera Sala",
     "epoca": "Undécima Época", "anio": 2024, "fecha_publicacion": "2024-03-08", "fuente": "Gaceta del Semanario Judicial de la Federación (prueba)",
     "fuente_url": SJF + "9000001",
     "rubro": "PRISIÓN PREVENTIVA. SU IMPOSICIÓN EXIGE JUSTIFICAR LA NECESIDAD DE CAUTELA EN DELITOS QUE NO LA AMERITAN DE OFICIO.",
     "texto": "Texto de prueba. Cuando el delito no está en el catálogo de prisión preventiva oficiosa, el Ministerio Público debe "
              "justificar ante el juez de control que otras medidas cautelares no bastan. El juez valorará el riesgo de fuga y la "
              "protección de la víctima. Esta tesis es ficticia y existe solo para las pruebas automáticas."},
    {"registro": 9000002, "clave": "PRUEBA 2/2023 (11a.)", "tipo": "aislada", "materias": ["Penal", "Constitucional"],
     "instancia": "Tribunales Colegiados de Circuito", "epoca": "Undécima Época", "anio": 2023, "fuente_url": SJF + "9000002",
     "rubro": "DEFENSA ADECUADA. EL IMPUTADO DEBE CONTAR CON ABOGADO DESDE SU DETENCIÓN.",
     "texto": "Texto de prueba. El derecho a una defensa adecuada exige que la persona detenida tenga asistencia de un licenciado en "
              "derecho desde el momento de la detención, y que pueda comunicarse con él en privado. Esta tesis es ficticia."},
    {"registro": 9000003, "clave": "PRUEBA 3/2019 (10a.)", "tipo": "jurisprudencia", "materias": ["Civil"], "instancia": "Segunda Sala",
     "epoca": "Décima Época", "anio": 2019, "fuente_url": SJF + "9000003",
     "rubro": "ARRENDAMIENTO. LA RENTA PACTADA EN MONEDA EXTRANJERA PUEDE PAGARSE EN PESOS.",
     "texto": "Texto de prueba. Las obligaciones de pago en moneda extranjera dentro del país se solventan entregando el equivalente "
              "en moneda nacional al tipo de cambio del día del pago. Esta tesis es ficticia."},
]
ARTICULOS_PRUEBA = [
    {"ley": "CPEUM", "ley_nombre": "Constitución Política de los Estados Unidos Mexicanos", "numero": "19", "orden": 19,
     "ubicacion": "Título Primero · Capítulo I", "fuente_url": "https://www.diputados.gob.mx/LeyesBiblio/pdf/CPEUM.pdf",
     "ultima_reforma": "2024-12-31", "materia": "constitucional",
     "texto": "Texto de prueba del artículo 19 sobre la prisión preventiva oficiosa y el auto de vinculación a proceso."},
    {"ley": "CPEUM", "ley_nombre": "Constitución Política de los Estados Unidos Mexicanos", "numero": "20", "orden": 20,
     "fuente_url": "https://www.diputados.gob.mx/LeyesBiblio/pdf/CPEUM.pdf", "materia": "constitucional",
     "texto": "Texto de prueba del artículo 20 sobre los derechos de la persona imputada y de la víctima."},
    {"ley": "CNPP", "ley_nombre": "Código Nacional de Procedimientos Penales", "numero": "167", "orden": 167,
     "fuente_url": "https://www.diputados.gob.mx/LeyesBiblio/pdf/CNPP.pdf",
     "texto": "Texto de prueba del artículo 167 sobre las causas de procedencia de la prisión preventiva."},
]


@pytest.fixture
async def corpus_prueba():
    async with SessionLocal() as db:
        await corpus.importar(db, corpus.leer({"tesis": TESIS_PRUEBA, "articulos": ARTICULOS_PRUEBA}))
        await db.commit()


@pytest.fixture(scope="session", autouse=True)
def esquema():
    base = os.path.join(os.path.dirname(__file__), "..")
    cfg = Config(os.path.join(base, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(base, "alembic"))
    cfg.attributes["url"] = os.environ["DATABASE_URL"]
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
async def limpiar(monkeypatch):
    async with engine.begin() as c:
        await c.execute(text("ALTER TABLE auditoria DISABLE TRIGGER USER"))
        await c.execute(text(f"TRUNCATE {', '.join(TABLAS)} CASCADE"))
        await c.execute(text("ALTER TABLE auditoria ENABLE TRIGGER USER"))
    limitador_login.reiniciar()
    correo.BANDEJA.clear()
    monkeypatch.setattr(get_settings(), "ia_proveedor", "extracto")
    conectores.reiniciar({})
    yield
    conectores.reiniciar(None)


@dataclass
class Mundo:
    despacho: Despacho
    abogado: Usuario
    asistente: Usuario
    ajeno: Usuario


@pytest.fixture
async def mundo() -> Mundo:
    async with SessionLocal() as db:
        d1, d2 = Despacho(nombre="Despacho 1"), Despacho(nombre="Despacho ajeno")
        db.add_all([d1, d2])
        await db.flush()
        ab = Usuario(despacho_id=d1.id, nombre_completo="Abogada", correo="ab@x.mx", contrasena_hash=_HASH, rol=Rol.abogado)
        asi = Usuario(despacho_id=d1.id, nombre_completo="Asistente", correo="asi@x.mx", contrasena_hash=_HASH, rol=Rol.asistente)
        aj = Usuario(despacho_id=d2.id, nombre_completo="Ajeno", correo="aj@x.mx", contrasena_hash=_HASH, rol=Rol.abogado)
        db.add_all([ab, asi, aj])
        await db.flush()
        await db.commit()
        return Mundo(d1, ab, asi, aj)


async def _cliente_para(correo_: str) -> httpx.AsyncClient:
    c = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test", timeout=60)
    r = await c.post("/api/v1/auth/login", json={"correo": correo_, "contrasena": CONTRASENA})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c


@pytest.fixture
async def anonimo():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test") as c:
        yield c


@pytest.fixture
async def abogado(mundo):
    c = await _cliente_para("ab@x.mx")
    yield c
    await c.aclose()


@pytest.fixture
async def asistente(mundo):
    c = await _cliente_para("asi@x.mx")
    yield c
    await c.aclose()


@pytest.fixture
async def ajeno(mundo):
    c = await _cliente_para("aj@x.mx")
    yield c
    await c.aclose()
