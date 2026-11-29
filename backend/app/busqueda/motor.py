"""Motor de búsqueda universal.

Una consulta en lenguaje natural se resuelve contra cuatro fuentes:
- tesis y artículos de ley (corpus local): búsqueda híbrida, literal + semántica;
- expedientes y contratos (sistemas P17 conectados): su propia búsqueda, vía conectores.

Relevancia (0-100) para el corpus local:
- cobertura: qué parte de las palabras de la consulta aparecen en el texto (raíces, sin acentos);
- semántica: similitud coseno entre los vectores de la consulta y del texto;
- bonos: la frase exacta aparece, o aparece en el rubro.
Una referencia directa ("artículo 19 constitucional", "art. 167 CNPP", "registro 2022194")
se resuelve primero y sale con relevancia 100.
"""

import re
from dataclasses import dataclass, field

from sqlalchemy import Select, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.busqueda import citas
from app.busqueda.conectores import Hallazgo, buscar_externos
from app.busqueda.embeddings import vectorizar
from app.busqueda.texto import fragmento, normalizar
from app.models import Articulo, Tesis, TipoTesis

FUENTES = ("tesis", "articulo", "expediente", "contrato")
MATERIAS = {"comun": "Común", "administrativa": "Administrativa", "constitucional": "Constitucional", "penal": "Penal", "civil": "Civil",
            "familiar": "Familiar", "laboral": "Laboral"}

LEYES_ALIAS = {
    "constitucion": "CPEUM", "constitucional": "CPEUM", "cpeum": "CPEUM",
    "cnpp": "CNPP", "codigo nacional de procedimientos penales": "CNPP", "codigo nacional": "CNPP",
    "cpf": "CPF", "codigo penal federal": "CPF",
    "cpchih": "CPCHIH", "codigo penal de chihuahua": "CPCHIH", "codigo penal del estado de chihuahua": "CPCHIH",
}

INSTANCIAS = {
    "pleno": lambda c: c == "Pleno",
    "salas": lambda c: c.in_(["Primera Sala", "Segunda Sala"]),
    "tribunales_colegiados": lambda c: c.ilike("Tribunales Colegiados%"),
    "plenos_regionales": lambda c: c.ilike("Plenos Regionales%") | c.ilike("Pleno Regional%"),
    "plenos_circuito": lambda c: c.ilike("Plenos de Circuito%") | c.ilike("Pleno del%Circuito%"),
}

_VACIAS = set(
    "el la los las un una unos unas de del al a en y o u que se por para con sin su sus lo le les este esta "
    "es son ser como cuando cual donde mas pero si no ni hay debe deben puede pueden procede tiene".split()
)


def palabras(q: str) -> list[str]:
    return [w[:6] for w in re.findall(r"[a-z0-9]+", normalizar(q)) if w not in _VACIAS and (len(w) > 2 or w.isdigit())]


def cobertura(consulta: list[str], texto_norm: str) -> float:
    if not consulta:
        return 0.0
    return sum(1 for w in consulta if w in texto_norm) / len(consulta)


def puntuar(q: str, texto_norm: str, rubro_norm: str, similitud: float) -> int:
    return min(99, round(puntaje(q, texto_norm, rubro_norm, similitud)))


def puntaje(q: str, texto_norm: str, rubro_norm: str, similitud: float) -> float:
    """Puntaje sin tope (para ordenar); la relevancia que se muestra se topa en 99."""
    ws = palabras(q)
    cov = cobertura(ws, texto_norm)
    sem = max(0.0, min(1.0, similitud / 0.5))
    frase = normalizar(q)
    bono = 0.15 if len(frase) > 6 and frase in texto_norm else 0.0
    bono += 0.2 * cobertura(ws, rubro_norm)
    return max(1.0, 100 * (0.55 * cov + 0.4 * sem + bono))


@dataclass
class Filtros:
    fuentes: set[str] = field(default_factory=lambda: set(FUENTES))
    materia: str | None = None
    instancia: str | None = None
    epoca: str | None = None
    anio: int | None = None
    tipo: str | None = None
    ley: str | None = None

    def como_dict(self) -> dict:
        d = {k: v for k, v in self.__dict__.items() if v and k != "fuentes"}
        if self.fuentes != set(FUENTES):
            d["fuentes"] = sorted(self.fuentes)
        return d


@dataclass
class Resultado:
    fuente: str
    id: str
    titulo: str
    subtitulo: str
    resumen: str | None
    fragmento: str
    relevancia: int
    etiquetas: list[str]
    url: str | None = None
    cita: str | None = None
    resumen_origen: str | None = None
    orden: float = 0.0  # puntaje sin tope, solo para ordenar


def referencia_directa(q: str) -> tuple[str, str] | tuple[str, int] | None:
    n = normalizar(q)
    m = re.search(r"\bregistro(?: digital)?\s*(\d{6,8})\b", n) or re.fullmatch(r"\s*(\d{7})\s*", n)
    if m:
        return ("registro", int(m.group(1)))
    m = re.search(r"\b(?:articulo|art\.?)\s*(\d{1,4}(?:\s*(?:bis|ter|quater))?)\b(?:\s*(?:de la|del|de)?\s*)(.*)$", n)
    if m:
        numero = re.sub(r"\s+", " ", m.group(1)).replace("bis", "Bis").replace("ter", "Ter").replace("quater", "Quater")
        resto = m.group(2).strip()
        for alias, ley in sorted(LEYES_ALIAS.items(), key=lambda x: -len(x[0])):
            if alias in resto:
                return (ley, numero)
    m = re.search(r"\b(\d{1,4})\s*(constitucional|cnpp|cpf)\b", n)
    if m:
        return (LEYES_ALIAS[m.group(2)], m.group(1))
    return None


def _tesis_resultado(t: Tesis, q: str, puntos: float) -> Resultado:
    relevancia = 100 if puntos == 1000 else min(99, round(puntos))
    return Resultado(orden=puntos,
        fuente="tesis", id=str(t.id), titulo=t.rubro, subtitulo=f"{t.clave} · {t.instancia} · {t.epoca}",
        resumen=t.resumen, resumen_origen=t.resumen_origen, fragmento=fragmento(t.texto, q), relevancia=relevancia,
        etiquetas=[("Jurisprudencia" if t.tipo == TipoTesis.jurisprudencia else "Aislada"), *[MATERIAS.get(m, m.capitalize()) for m in t.materias]],
        url=t.fuente_url, cita=citas.tesis_escrito(t),
    )


def _articulo_resultado(a: Articulo, q: str, puntos: float) -> Resultado:
    relevancia = 100 if puntos == 1000 else min(99, round(puntos))
    return Resultado(orden=puntos,
        fuente="articulo", id=str(a.id), titulo=f"Artículo {a.numero} · {a.ley_nombre}", subtitulo=a.ubicacion or a.ley,
        resumen=None, fragmento=fragmento(a.texto, q), relevancia=relevancia,
        etiquetas=[a.ley, "Chihuahua" if a.ambito == "chihuahua" else "Federal"], url=a.fuente_url, cita=citas.articulo(a),
    )


def _filtrar_tesis(q: Select, f: Filtros) -> Select:
    q = q.where(Tesis.eliminado_en.is_(None))
    if f.materia:
        q = q.where(Tesis.materias.any(f.materia))
    if f.instancia in INSTANCIAS:
        q = q.where(INSTANCIAS[f.instancia](Tesis.instancia))
    if f.epoca:
        q = q.where(Tesis.epoca == f.epoca)
    if f.anio:
        q = q.where(Tesis.anio == f.anio)
    if f.tipo in ("jurisprudencia", "aislada"):
        q = q.where(Tesis.tipo == TipoTesis(f.tipo))
    return q


def _filtrar_articulos(q: Select, f: Filtros) -> Select:
    if f.ley:
        q = q.where(Articulo.ley == f.ley)
    if f.materia:
        q = q.where(Articulo.materia.in_([f.materia, "constitucional"]) if f.materia != "constitucional" else Articulo.materia == f.materia)
    return q


async def _candidatos(db: AsyncSession, modelo, base: Select, q: str, vec: list[float], n: int = 60):
    """Une los más cercanos por vector con los que contienen las palabras de la consulta."""
    distancia = modelo.embedding.cosine_distance(vec)
    sem = (await db.execute(base.add_columns(distancia.label("d")).where(modelo.embedding.is_not(None)).order_by(distancia).limit(n))).all()
    ws = palabras(q)
    vistos = {fila[0].id: (fila[0], 1 - float(fila[1])) for fila in sem}
    if ws:
        condiciones = [modelo.texto_busqueda.contains(w) for w in ws]
        # Basta con que aparezca la mitad de las palabras para ser candidato literal.
        minimo = max(1, len(ws) // 2)
        literales = (await db.execute(
            base.add_columns(distancia.label("d")).where(or_(*condiciones)).limit(400)
        )).all()
        for obj, d in literales:
            if obj.id not in vistos and cobertura(ws, obj.texto_busqueda) * len(ws) >= minimo:
                vistos[obj.id] = (obj, 1 - float(d) if d is not None else 0.0)
    return list(vistos.values())


async def buscar_corpus(db: AsyncSession, q: str, f: Filtros) -> list[Resultado]:
    salida: list[Resultado] = []
    ref = referencia_directa(q)
    directos: set = set()
    if ref and ref[0] == "registro" and "tesis" in f.fuentes:
        t = await db.scalar(select(Tesis).where(Tesis.registro == ref[1], Tesis.eliminado_en.is_(None)))
        if t:
            salida.append(_tesis_resultado(t, q, 1000))
            directos.add(t.id)
    elif ref and "articulo" in f.fuentes:
        a = await db.scalar(select(Articulo).where(Articulo.ley == ref[0], func.lower(Articulo.numero) == str(ref[1]).lower()))
        if a:
            salida.append(_articulo_resultado(a, q, 1000))
            directos.add(a.id)

    vec = (await vectorizar([q], tipo="query"))[0]
    if "tesis" in f.fuentes:
        for t, sim in await _candidatos(db, Tesis, _filtrar_tesis(select(Tesis), f), q, vec):
            if t.id not in directos:
                salida.append(_tesis_resultado(t, q, puntaje(q, t.texto_busqueda, normalizar(t.rubro), sim)))
    if "articulo" in f.fuentes and not any(getattr(f, k) for k in ("instancia", "epoca", "anio", "tipo")):
        for a, sim in await _candidatos(db, Articulo, _filtrar_articulos(select(Articulo), f), q, vec):
            if a.id not in directos:
                epigrafe = a.texto.split("\n", 1)[0] if len(a.texto.split("\n", 1)[0]) < 140 else ""
                salida.append(_articulo_resultado(a, q, puntaje(q, a.texto_busqueda, normalizar(f"{a.ubicacion or ''} {epigrafe}"), sim)))
    return salida


@dataclass
class Respuesta:
    resultados: list[Resultado]
    total: int
    por_fuente: dict[str, int]
    fuentes_no_disponibles: list[str]
    pagina: int
    limite: int


UMBRAL = 35


async def buscar(db: AsyncSession, q: str, f: Filtros, pagina: int = 1, limite: int = 20) -> Respuesta:
    locales = await buscar_corpus(db, q, f)
    externos: list[Hallazgo] = []
    fallas: list[str] = []
    solo_corpus = any(getattr(f, k) for k in ("materia", "instancia", "epoca", "anio", "tipo", "ley"))
    if not solo_corpus and f.fuentes & {"expediente", "contrato"}:
        externos, _, fallas = await buscar_externos(q, f.fuentes)
    todos = [r for r in locales if r.relevancia >= UMBRAL] + [
        Resultado(fuente=h.fuente, id=h.id, titulo=h.titulo, subtitulo=h.subtitulo, resumen=None, fragmento=h.fragmento,
                  relevancia=h.relevancia, etiquetas=[e for e in h.etiquetas if e], url=h.url, orden=float(h.relevancia))
        for h in externos
    ]
    todos.sort(key=lambda r: (-r.orden, r.fuente, r.titulo))
    por_fuente = {k: sum(1 for r in todos if r.fuente == k) for k in FUENTES}
    ini = (pagina - 1) * limite
    return Respuesta(todos[ini : ini + limite], len(todos), por_fuente, fallas, pagina, limite)


async def relacionadas(db: AsyncSession, t: Tesis, n: int = 5) -> list[tuple[Tesis, int]]:
    if t.embedding is None:
        return []
    d = Tesis.embedding.cosine_distance(t.embedding)
    filas = (await db.execute(
        select(Tesis, d.label("d")).where(Tesis.id != t.id, Tesis.eliminado_en.is_(None), Tesis.embedding.is_not(None)).order_by(d).limit(n)
    )).all()
    return [(x, max(1, min(99, round(100 * (1 - float(dist)) / 0.6)))) for x, dist in filas]


async def sugerencias(db: AsyncSession, q: str, historial: list[str], n: int = 8) -> list[dict]:
    """Sugerencias mientras escribes: tus búsquedas anteriores, referencias a artículos y rubros."""
    nq = normalizar(q)
    salida: list[dict] = []
    for h in historial:
        if normalizar(h).startswith(nq) and normalizar(h) != nq and len(salida) < 3:
            salida.append({"tipo": "historial", "texto": h})
    ref = referencia_directa(q)
    if ref and ref[0] != "registro":
        a = await db.scalar(select(Articulo).where(Articulo.ley == ref[0], func.lower(Articulo.numero) == str(ref[1]).lower()))
        if a:
            salida.append({"tipo": "articulo", "texto": f"Artículo {a.numero} · {a.ley_nombre}", "id": str(a.id)})
    if len(nq) >= 3:
        await db.execute(text("SET LOCAL pg_trgm.word_similarity_threshold = 0.45"))
        rubro = func.f_unaccent(func.lower(Tesis.rubro))
        filas = (await db.execute(
            select(Tesis.id, Tesis.rubro).where(Tesis.eliminado_en.is_(None), text(":q <% f_unaccent(lower(tesis.rubro))").bindparams(q=nq))
            .order_by(func.word_similarity(nq, rubro).desc()).limit(n)
        )).all()
        for id_, r in filas:
            if len(salida) >= n:
                break
            corto = r if len(r) <= 110 else r[: r.rfind(" ", 0, 108)] + "…"
            salida.append({"tipo": "tesis", "texto": corto, "id": str(id_)})
    return salida[:n]
