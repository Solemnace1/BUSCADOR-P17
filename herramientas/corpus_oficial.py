"""Arma data/corpus.json a partir de publicaciones oficiales.

Fuentes (información pública, sin modificar el texto):
- Tesis: las publicaciones semanales en PDF que la Suprema Corte difunde en scjn.gob.mx
  ("Tesis publicación semanal"). De cada tesis se toman el registro digital, rubro, texto,
  precedentes, instancia, época, materias, clave, fuente y tipo, y se liga a su ficha en el
  Semanario Judicial de la Federación (sjf2.scjn.gob.mx/detalle/tesis/<registro>).
- Leyes: los PDF oficiales de la Cámara de Diputados (Constitución, CNPP y Código Penal
  Federal) y del Congreso del Estado de Chihuahua (Código Penal del Estado), artículo por
  artículo. Se quitan los encabezados de página y las notas de reforma ("Párrafo reformado
  DOF …"); el texto de cada artículo queda tal cual.

Uso:
    python herramientas/corpus_oficial.py DIRECTORIO_CON_PDF_O_TXT data/corpus.json
"""

import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

MESES = {m: i for i, m in enumerate(["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
                                      "octubre", "noviembre", "diciembre"], 1)}
SEMANAS = {  # archivo -> URL oficial del PDF
    "Tesis_publicacion_semanal_6_11_2026": "2026-11/Tesis_publicacion_semanal_6_11_2026.pdf",
    "Tesis_publicacion_semanal_9_10_2026": "2026-10/Tesis_publicacion_semanal_9_10_2026.pdf",
    "Tesis_publicacion_semanal_29_05_2026": "2026-05/Tesis_publicacion_semanal_29_05_2026.pdf",
    "Tesis_publicacion_semanal_21_11_2025": "2025-11/Tesis_publicacion_semanal_21_11_2025.pdf",
    "Tesis_publicacion_semanal_22_08_2025": "2025-08/Tesis_publicacion_semanal_22_08_2025.pdf",
    "Tesis_publicacion_semanal_20_06_2025": "2025-06/Tesis_publicacion_semanal_20_06_2025.pdf",
    "Tesis_publicacion_semanal_06_06_2025": "2025-06/Tesis_publicacion_semanal_06_06_2025.pdf",
    "Tesis_publicacion_semanal_23_8_2024_0": "2024-08/Tesis_publicacion_semanal_23_8_2024_0.pdf",
}
SCJN = "https://www.scjn.gob.mx/sites/default/files/comunicacion_digital/"
LEYES = {
    "CPEUM": ("Constitución Política de los Estados Unidos Mexicanos", "federal", "constitucional",
              "https://www.diputados.gob.mx/LeyesBiblio/pdf/CPEUM.pdf"),
    "CNPP": ("Código Nacional de Procedimientos Penales", "federal", "penal", "https://www.diputados.gob.mx/LeyesBiblio/pdf/CNPP.pdf"),
    "CPF": ("Código Penal Federal", "federal", "penal", "https://www.diputados.gob.mx/LeyesBiblio/pdf/CPF.pdf"),
    "CPCHIH": ("Código Penal del Estado de Chihuahua", "chihuahua", "penal",
               "https://www.congresochihuahua2.gob.mx/biblioteca/codigos/archivosCodigos/64.pdf"),
}


def texto_de(ruta: Path) -> str:
    if ruta.suffix == ".txt":
        return ruta.read_text(encoding="utf-8")
    import fitz  # PyMuPDF: solo hace falta para leer los PDF

    return "\n\f\n".join(p.get_text() for p in fitz.open(ruta))


def _plano(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


def unir_lineas(bloque: str) -> str:
    """Une los renglones partidos del PDF en párrafos. Hay cambio de párrafo cuando el renglón
    termina en punto, dos puntos o punto y coma y el siguiente empieza con mayúscula, numeral o
    inciso; un renglón vacío (salto de página) no corta una frase que sigue en minúscula."""
    lineas = [x.strip() for x in bloque.split("\n")]
    parrafos, actual = [], ""
    for i, ln in enumerate(lineas):
        if not ln:
            siguiente = next((x for x in lineas[i + 1:] if x), "")
            if actual and (re.search(r"[.:;]$", actual) or not re.match(r"^[a-záéíóúñ,]", siguiente)):
                parrafos.append(actual)
                actual = ""
            continue
        if re.fullmatch(r"[IVXL]+\.-?|[a-zA-Z]\)|\d+\.", actual):
            actual = f"{actual} {ln}"
        elif actual and re.search(r"[.:;]$", actual) and re.match(r"^([A-ZÁÉÍÓÚÑ¿\"“(]|[IVXL]+\.|[a-z]\))", ln):
            parrafos.append(actual)
            actual = ln
        elif actual.endswith("-") and not actual.endswith(" -") and re.match(r"^[a-záéíóúñ]", ln):
            actual = actual[:-1] + ln  # palabra cortada con guion
        else:
            actual = f"{actual} {ln}".strip()
    if actual:
        parrafos.append(actual)
    return "\n".join(parrafos)


# ------------------------------------------------------------------ tesis

PIE = re.compile(r"\n?Semanario Judicial de la Federación\nPág\. \d+ de \d+\nFecha de impresión \d{2}/\d{2}/\d{4}\n?")
META = re.compile(
    r"Instancia: (?P<instancia>.+?)\n(?P<epoca>(?:Décima|Undécima|Duodécima|Novena) Época)\n"
    r"Materia\(s\): (?P<materias>.+?)\nTesis: (?P<clave>.+?)\s+Fuente: (?P<fuente>.+?)\nTipo: (?P<tipo>Jurisprudencia|Aislada)\n",
    re.S,
)
ORGANO = re.compile(
    r"^(PLENO|PRIMERA SALA|SEGUNDA SALA|PLENO REGIONAL .+|[A-ZÁÉÍÓÚÑ ]*TRIBUNAL COLEGIADO .+|[A-ZÁÉÍÓÚÑ ]*TRIBUNAL COLEGIADO DE APELACIÓN.*)\.?\s*$",
    re.M,
)
PUBLICADA = re.compile(r"Esta tesis se publicó el \w+ (\d{1,2}) de (\w+) de (\d{4})")


def tesis_de(texto: str, archivo: str) -> list[dict]:
    texto = texto.replace("\f", "").replace(" ", " ")
    texto = PIE.sub("\n", texto)
    texto = re.sub(r"[ \t]+\n", "\n", texto)
    salida = []
    piezas = re.split(r"(?:^|\n)Tesis\s*\n\s*\n?\s*Registro digital: (\d+)\s*\n", texto)
    for registro, cuerpo in zip(piezas[1::2], piezas[2::2], strict=True):
        m = META.search(cuerpo)
        if not m:
            print("sin metadatos:", archivo, registro, file=sys.stderr)
            continue
        meta = {k: re.sub(r"\s*\n\s*", " ", v).strip() for k, v in m.groupdict().items()}
        cuerpo = (cuerpo[: m.start()] + "\n" + cuerpo[m.end():]).strip("\n ")
        partes = re.split(r"\n\s*\n", cuerpo, maxsplit=1)
        rubro = re.sub(r"\s*\n\s*", " ", partes[0]).strip()
        resto = partes[1] if len(partes) > 1 else ""
        o = ORGANO.search(resto)
        if o:
            cuerpo_tesis, precedentes = resto[: o.start()], resto[o.start():]
        else:
            cuerpo_tesis, precedentes = resto, ""
        fecha = None
        p = PUBLICADA.search(re.sub(r"\s+", " ", precedentes))
        if p and p.group(2).lower() in MESES:
            fecha = date(int(p.group(3)), MESES[p.group(2).lower()], int(p.group(1))).isoformat()
        materias = [x.strip().lower().replace("común", "comun").replace("administrativa", "administrativa")
                    for x in meta["materias"].split(",") if x.strip()]
        materias = [_plano(x) for x in materias if _plano(x) != "jurisprudencia"]
        anio = re.search(r"/(\d{4}) ", meta["clave"] + " ")
        salida.append({
            "registro": int(registro),
            "clave": meta["clave"],
            "rubro": rubro,
            "texto": unir_lineas(cuerpo_tesis).strip(),
            "precedentes": unir_lineas(precedentes).strip() or None,
            "materias": materias,
            "instancia": meta["instancia"],
            "epoca": meta["epoca"],
            "anio": int(anio.group(1)) if anio else (int(fecha[:4]) if fecha else None),
            "fecha_publicacion": fecha,
            "fuente": meta["fuente"],
            "fuente_url": f"https://sjf2.scjn.gob.mx/detalle/tesis/{registro}",
            "tipo": "jurisprudencia" if meta["tipo"] == "Jurisprudencia" else "aislada",
            "publicacion": SCJN + SEMANAS.get(archivo, ""),
        })
    return salida


# ------------------------------------------------------------------ leyes

ENCABEZADO_PAGINA = re.compile(
    r"\n[^\n]*\n\s*\nCÁMARA DE DIPUTADOS DEL H\. CONGRESO DE LA UNIÓN\s*\nSecretaría General\s*\nSecretaría de Servicios Parlamentarios\s*\n"
    r"Última Reforma DOF [\d-]+\s*\n(?:\s*\n)*\s*\d+ de \d+\s*\n"
)
NOTA = re.compile(  # "Párrafo reformado DOF 10-02-2014, 06-06-2019", "Fe de erratas al artículo DOF 14-03-2014", etc.
    r"^[^\n]{0,160}?(?:reformad|adicionad|derogad|recorrid|[Ff]e de erratas|[Ee]rrata|[Aa]clarad|[Mm]odificad)[^\n]{0,80}?"
    r"(?:DOF|P\.O\.E?\.?)[^\n]{0,20}\d{2}[-/]\d{2}[-/]\d{4}(?:[,y ]+(?:DOF )?\d{2}[-/]\d{2}[-/]\d{4})*[ .]*$",
    re.M,
)
ESTRUCTURA = re.compile(r"^(LIBRO|T[ÍI]TULO|CAP[ÍI]TULO|SECCI[ÓO]N)\b[^\n.]{0,70}$", re.M | re.I)
ROMANO = re.compile(r"\b([IVXLC]+)\b", re.I)


def _etiqueta(s: str) -> str:
    s = re.sub(r"\s+", " ", s.strip()).capitalize()
    return ROMANO.sub(lambda m: m.group(1).upper() if len(m.group(1)) < 6 else m.group(1), s)
ARTICULO = re.compile(r"^Art[íi]culo (\d+)(?:o\.?|º\.?)?(?:\s*(Bis|Ter|Quáter|Quater|Quintus|Quinquies)(?: \d+)?)?\s*[.\-–]+[ \t]*", re.M)
REFORMA = re.compile(r"[ÚU]ltima reforma publicada (?:DOF|en el P\.O\.E?\.?|P\.O\.)\s*(?:N[oº°]\.?\s*\d+\s*del\s*)?(\d{1,2})[-/ ](\d{1,2}|[a-z]+)[-/ ](\d{4})", re.I)


def articulos_de(texto: str, ley: str) -> list[dict]:
    nombre, ambito, materia, url = LEYES[ley]
    original = texto
    texto = texto.replace("\f", "").replace(" ", " ")
    texto = re.sub(r"[ \t]+\n", "\n", texto)
    texto = ENCABEZADO_PAGINA.sub("\n", "\n" + texto)
    if ley == "CPCHIH":  # encabezado de página del Congreso del Estado y notas de reforma entre corchetes
        texto = re.sub(r"H\. Congreso del Estado\s*\nSecretaría de Asuntos Legislativos y Jurídicos\s*\nBiblioteca Legislativa[^\n]*\n"
                       r"\s*Código Penal del Estado de Chihuahua\s*\n\s*Última Reforma[^\n]*\n(?:\s*\n)*(?:\s*\d+ de \d+\s*\n)?", "\n", texto)
        texto = re.sub(r"\n\[[^\]]{0,600}\]", "\n", texto)
    reforma = None
    r = REFORMA.search(texto[:5000])
    poe = re.search(r"Última Reforma\s+POE\s+(\d{4})\.(\d{2})\.(\d{2})", original[:3000])
    if poe:
        reforma = date(int(poe.group(1)), int(poe.group(2)), int(poe.group(3))).isoformat()
    elif r:
        mes = r.group(2)
        mes = MESES.get(mes.lower(), None) if not mes.isdigit() else int(mes)
        if mes:
            reforma = date(int(r.group(3)), mes, int(r.group(1))).isoformat()
    # Lo que va después de los transitorios del texto original son decretos de reforma: no se incluye.
    fin = re.search(r"^\s*(TRANSITORIOS|ARTÍCULOS TRANSITORIOS|T R A N S I T O R I O S)\s*$", texto, re.M)
    inicio = 0
    if ley in ("CNPP", "CPCHIH"):
        inicio = texto.find("LIBRO PRIMERO")
    cuerpo = texto[inicio: fin.start() if fin else len(texto)]
    cuerpo = NOTA.sub("", cuerpo)
    marcas = list(ARTICULO.finditer(cuerpo))
    ubic: dict[str, str] = {}
    salida, vistos = [], set()
    pos_estructura = list(ESTRUCTURA.finditer(cuerpo))
    for i, m in enumerate(marcas):
        fin_art = marcas[i + 1].start() if i + 1 < len(marcas) else len(cuerpo)
        bloque = cuerpo[m.end(): fin_art]
        epigrafe = ""
        if ley in ("CNPP", "CPCHIH"):  # epígrafe en el renglón del número: "Artículo 19. Derecho al respeto…"
            primera, _, resto = bloque.partition("\n")
            if len(primera.strip()) < 140 and not primera.strip().endswith("."):
                epigrafe, bloque = primera.strip(), resto
        # Cortar antes del siguiente encabezado de estructura que aparezca dentro del bloque
        e = ESTRUCTURA.search(bloque)
        if e:
            bloque = bloque[: e.start()]
        for est in pos_estructura:
            if est.start() < m.start():
                nivel = _plano(est.group(1))[:3]
                titulo_linea = cuerpo[est.end(): cuerpo.find("\n", est.end() + 1)].strip()
                if len(titulo_linea) > 120 or ARTICULO.match(titulo_linea):
                    titulo_linea = ""
                etiqueta = _etiqueta(est.group(0)) + (f" · {_etiqueta(titulo_linea)}" if titulo_linea and not titulo_linea.endswith(".") else "")
                ubic[nivel] = etiqueta
                for menor in {"lib": ["tit", "cap", "sec"], "tit": ["cap", "sec"], "cap": ["sec"], "sec": []}[nivel]:
                    ubic.pop(menor, None)
        pos_estructura = [x for x in pos_estructura if x.start() >= m.start()]
        numero = m.group(1) + (f" {m.group(2).replace('Quater', 'Quáter')}" if m.group(2) else "")
        texto_art = unir_lineas(bloque).strip()
        if epigrafe:
            texto_art = f"{epigrafe}\n{texto_art}"
        if not texto_art or numero in vistos:
            continue
        vistos.add(numero)
        salida.append({
            "ley": ley, "ley_nombre": nombre, "ambito": ambito, "materia": materia, "numero": numero, "orden": len(salida) + 1,
            "ubicacion": " · ".join(ubic[k] for k in ("lib", "tit", "cap") if k in ubic)[:300] or None,
            "texto": texto_art, "ultima_reforma": reforma, "fuente_url": url,
        })
    return salida


def main(origen: str, destino: str) -> None:
    d = Path(origen)
    tesis: dict[int, dict] = {}
    for archivo in sorted(d.glob("Tesis_publicacion_semanal_*")):
        for t in tesis_de(texto_de(archivo), archivo.stem):
            tesis.setdefault(t["registro"], t)
    articulos = []
    for ley in LEYES:
        archivo = next((p for p in (d / f"{ley}.pdf", d / f"{ley}.txt") if p.exists()), None)
        if archivo:
            articulos += articulos_de(texto_de(archivo), ley)
        else:
            print("falta", ley, file=sys.stderr)
    salida = {
        "generado": date.today().isoformat(),
        "fuentes": "Suprema Corte de Justicia de la Nación (publicación semanal de tesis), Cámara de Diputados y Congreso del Estado de Chihuahua",
        "tesis": sorted(tesis.values(), key=lambda t: (t["fecha_publicacion"] or "", t["registro"]), reverse=True),
        "articulos": articulos,
    }
    Path(destino).parent.mkdir(parents=True, exist_ok=True)
    Path(destino).write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    por_ley: dict[str, int] = {}
    for a in articulos:
        por_ley[a["ley"]] = por_ley.get(a["ley"], 0) + 1
    print(f"{len(tesis)} tesis · artículos: {por_ley}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
