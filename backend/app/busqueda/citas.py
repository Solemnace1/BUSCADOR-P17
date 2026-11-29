"""Citas listas para copiar a un escrito.

Dos formatos para tesis:
- "escrito": la forma en que se invoca en una promoción ("Sirve de apoyo la jurisprudencia…").
- "ficha": los datos de identificación tal como los muestra el Semanario.
Las citas se arman solo con datos guardados de la fuente oficial; nada se completa a mano.
"""

from datetime import date

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
         "noviembre", "diciembre"]


def fecha_larga(f: date | None) -> str | None:
    return f"{f.day} de {MESES[f.month - 1]} de {f.year}" if f else None


def _organo(instancia: str) -> str:
    i = instancia.strip()
    if i in ("Pleno", "Primera Sala", "Segunda Sala"):
        return f"la {i} de la Suprema Corte de Justicia de la Nación" if "Sala" in i else "el Pleno de la Suprema Corte de Justicia de la Nación"
    if i.lower().startswith("tribunales colegiados"):
        return "Tribunales Colegiados de Circuito"
    if i.lower().startswith(("pleno", "plenos")):
        return f"el {i}"
    return i


def tesis_escrito(t) -> str:
    tipo = "la jurisprudencia" if t.tipo == "jurisprudencia" else "la tesis aislada"
    fuente = t.fuente.rstrip(".")
    articulo = "el " if fuente.lower().startswith("semanario") else "la " if fuente.lower().startswith("gaceta") else ""
    return (f"Sirve de apoyo {tipo} {t.clave}, emitida por {_organo(t.instancia)}, publicada en {articulo}{fuente}, "
            f"{t.epoca}, registro digital {t.registro}, de rubro: \"{t.rubro.rstrip('.')}.\"")


def tesis_ficha(t) -> str:
    lineas = [
        f"Registro digital: {t.registro}",
        f"Instancia: {t.instancia}",
        t.epoca,
        f"Materia(s): {', '.join({'comun': 'Común'}.get(m, m.capitalize()) for m in t.materias) or '-'}",
        f"Tesis: {t.clave}",
        f"Fuente: {t.fuente}",
        f"Tipo: {'Jurisprudencia' if t.tipo == 'jurisprudencia' else 'Aislada'}",
        "",
        t.rubro,
    ]
    return "\n".join(lineas)


def articulo(a) -> str:
    reforma = fecha_larga(a.ultima_reforma)
    medio = "el Periódico Oficial del Estado" if a.ambito == "chihuahua" else "el Diario Oficial de la Federación"
    nota = f" (texto vigente; última reforma publicada en {medio} el {reforma})" if reforma else ""
    de = "de la" if a.ley_nombre.split()[0].lower() in ("constitución", "ley") else "del"
    return f"Artículo {a.numero} {de} {a.ley_nombre}{nota}."
