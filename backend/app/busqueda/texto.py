"""Utilidades de texto compartidas por la búsqueda, los resúmenes y las citas."""

import re
import unicodedata


def sin_acentos(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def normalizar(s: str) -> str:
    return re.sub(r"\s+", " ", sin_acentos(s).lower()).strip()


def limpiar(s: str) -> str:
    """Quita espacios repetidos y saltos de línea partidos, conservando párrafos."""
    s = s.replace("\r", "")
    s = re.sub(r"[ \t ]+", " ", s)
    s = re.sub(r" *\n *", "\n", s)
    s = re.sub(r"(?<![.:;\n])\n(?!\n)", " ", s)  # renglón partido a la mitad de una frase
    return re.sub(r"\n{3,}", "\n\n", s).strip()


_ORACION = re.compile(r"(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ¿])")


def oraciones(s: str) -> list[str]:
    return [o.strip() for o in _ORACION.split(limpiar(s)) if o.strip()]


def fragmento(texto: str, consulta: str, ancho: int = 140) -> str:
    """Trozo del texto alrededor de la primera coincidencia de la consulta (o de su palabra más
    larga), para mostrar por qué salió el resultado."""
    plano = re.sub(r"\s+", " ", texto).strip()
    n = sin_acentos(plano.lower())
    q = normalizar(consulta)
    i = n.find(q)
    if i < 0:
        palabras = sorted((w for w in re.findall(r"[a-z0-9]+", q) if len(w) > 3), key=len, reverse=True)
        i = next((n.find(w[:7]) for w in palabras if n.find(w[:7]) >= 0), 0)
    ini = max(0, i - ancho // 2)
    fin = min(len(plano), ini + ancho * 2)
    ini = plano.rfind(" ", 0, ini) + 1 if ini else 0
    return ("…" if ini else "") + plano[ini:fin].strip() + ("…" if fin < len(plano) else "")
