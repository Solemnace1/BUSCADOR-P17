"""Resúmenes en lenguaje claro. Se generan UNA vez al importar, nunca en cada búsqueda.

- "claude": la API de Anthropic resume con herramienta estructurada. Si el resumen menciona
  artículos o números que no están en el texto oficial, se descarta y se usa el extracto.
- "extracto" (o si la IA falla): las primeras frases del texto oficial, sin reescribirlas.

En la interfaz, el resumen de IA lleva siempre la leyenda "Resumen generado por IA, verificar
con el texto original"; el extracto se marca como "Extracto del texto oficial".
"""

import logging
import re

from app.busqueda.texto import normalizar, oraciones
from app.config import get_settings

log = logging.getLogger("resumen")
MAX = 420


def extracto(texto: str, maximo: int = MAX) -> str:
    # En las tesis de la Undécima y Duodécima Épocas el criterio va en su propio apartado:
    # es lo que más le sirve a quien busca, así que el extracto empieza ahí.
    m = re.search(r"Criterio jurídico:\s*(.+?)(?:\n\s*Justificación:|$)", texto, re.S)
    if m:
        texto = m.group(1)
    salida = ""
    for o in oraciones(texto):
        if salida and len(salida) + len(o) + 1 > maximo:
            break
        salida = f"{salida} {o}".strip()
    if not salida:
        salida = texto.strip()
    if len(salida) > maximo:
        corte = salida.rfind(" ", 0, maximo - 1)
        salida = salida[: corte if corte > 0 else maximo - 1].rstrip(",;: ") + "…"
    return salida


_HERRAMIENTA = {
    "name": "registrar_resumen",
    "description": "Registra el resumen en lenguaje claro de una tesis judicial mexicana.",
    "input_schema": {
        "type": "object",
        "properties": {
            "resumen": {
                "type": "string",
                "description": "Dos o tres frases en español claro, para un abogado con prisa: qué problema "
                "resuelve la tesis y cuál es el criterio. Sin datos que no estén en el texto.",
            }
        },
        "required": ["resumen"],
    },
}


def _fiel(resumen: str, fuente: str) -> bool:
    """Un resumen no puede traer artículos, cifras o leyes que la tesis no menciona."""
    base = normalizar(fuente)
    for n in re.findall(r"\d+", resumen):
        if n not in base:
            return False
    for sigla in re.findall(r"\b[A-Z]{3,}\b", resumen):
        if sigla.lower() not in base:
            return False
    return 40 <= len(resumen) <= 700


def resumir_con_ia(rubro: str, texto: str) -> str | None:
    s = get_settings()
    if s.ia_proveedor != "claude" or not s.anthropic_api_key:
        return None
    try:
        import anthropic

        cliente = anthropic.Anthropic(api_key=s.anthropic_api_key, timeout=s.ia_timeout_s)
        r = cliente.messages.create(
            model=s.ia_modelo,
            max_tokens=400,
            tools=[_HERRAMIENTA],
            tool_choice={"type": "tool", "name": "registrar_resumen"},
            messages=[{"role": "user", "content": f"Rubro: {rubro}\n\nTexto oficial:\n{texto}"}],
        )
        bloque = next(b for b in r.content if b.type == "tool_use")
        resumen = str(bloque.input["resumen"]).strip()
    except Exception as e:  # red, cuota, formato: el extracto siempre está disponible
        log.warning("resumen IA falló: %s", e)
        return None
    return resumen if _fiel(resumen, f"{rubro} {texto}") else None


def resumir(rubro: str, texto: str) -> tuple[str, str]:
    """Devuelve (resumen, origen) con origen "ia" o "extracto"."""
    ia = resumir_con_ia(rubro, texto)
    return (ia, "ia") if ia else (extracto(texto), "extracto")
