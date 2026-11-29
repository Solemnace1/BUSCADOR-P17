"""Carpeta de una colección en PDF, para llevar a la audiencia: portada, índice con número de
página, y por cada tesis o artículo su resumen, la cita lista para el escrito, el texto
completo, la nota del despacho y la liga a la fuente oficial."""

import io
from datetime import UTC, datetime
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, Spacer, Table, TableStyle
from reportlab.platypus.doctemplate import BaseDocTemplate, PageTemplate
from reportlab.platypus.flowables import PageBreak
from reportlab.platypus.frames import Frame
from reportlab.platypus.tableofcontents import TableOfContents

from app.busqueda import citas
from app.models import Coleccion

MARINO = colors.HexColor("#1e3a5f")
GRIS = colors.HexColor("#4b5563")
LINEA = colors.HexColor("#e5e7eb")


def _e(x) -> str:
    return escape(str(x)) if x not in (None, "") else "—"


def _parrafos(texto: str, estilo) -> list:
    return [Paragraph(_e(p), estilo) for p in texto.split("\n") if p.strip()]


class _Documento(BaseDocTemplate):
    def __init__(self, buf, pie, **kw):
        super().__init__(buf, pagesize=letter, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=2 * cm, bottomMargin=2 * cm, **kw)
        marco = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="m")
        self.addPageTemplates([PageTemplate(id="p", frames=[marco], onPage=pie)])

    def afterFlowable(self, f):  # noqa: N802  (API de ReportLab)
        if isinstance(f, Paragraph) and f.style.name == "h2":
            self.notify("TOCEntry", (0, f.getPlainText(), self.page))


def generar(c: Coleccion, despacho: str, autor: str) -> bytes:
    buf = io.BytesIO()
    base = getSampleStyleSheet()
    st = {
        "titulo": ParagraphStyle("t", parent=base["Title"], textColor=MARINO, fontSize=24, leading=28, alignment=TA_LEFT, spaceAfter=6),
        "sub": ParagraphStyle("s", parent=base["Normal"], textColor=GRIS, fontSize=11, leading=15),
        "h1": ParagraphStyle("h1", parent=base["Heading1"], textColor=MARINO, fontSize=16, spaceAfter=10),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], textColor=MARINO, fontSize=12.5, leading=16, spaceBefore=4, spaceAfter=6),
        "etiqueta": ParagraphStyle("e", parent=base["Normal"], fontSize=8.5, textColor=GRIS, spaceBefore=8, spaceAfter=2),
        "n": ParagraphStyle("n", parent=base["Normal"], fontSize=10, leading=14),
        "texto": ParagraphStyle("x", parent=base["Normal"], fontName="Times-Roman", fontSize=10.5, leading=15, spaceAfter=5),
        "cita": ParagraphStyle("c", parent=base["Normal"], fontSize=9.5, leading=13.5, backColor=colors.HexColor("#f3f6fa"),
                               borderPadding=6, spaceBefore=2, spaceAfter=6),
        "aviso": ParagraphStyle("a", parent=base["Normal"], fontSize=8, textColor=GRIS, leading=11),
    }
    hoy = datetime.now(UTC).strftime("%d/%m/%Y")

    def pie(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(GRIS)
        canvas.drawString(2 * cm, 1.2 * cm, f"{despacho} · {c.nombre}")
        canvas.drawRightString(letter[0] - 2 * cm, 1.2 * cm, f"Página {doc.page}")
        canvas.restoreState()

    tesis = [x for x in c.elementos if x.tesis is not None]
    articulos = [x for x in c.elementos if x.articulo is not None]
    hecho: list = [Spacer(1, 3 * cm), Paragraph(_e(c.nombre), st["titulo"])]
    if c.descripcion:
        hecho.append(Paragraph(_e(c.descripcion), st["sub"]))
    datos = [["Expediente", c.expediente or "—"], ["Tesis y jurisprudencias", str(len(tesis))], ["Artículos", str(len(articulos))],
             ["Preparado por", f"{autor} · {despacho}"], ["Fecha", hoy]]
    t = Table([[Paragraph(f"<b>{_e(a)}</b>", st["n"]), Paragraph(_e(b), st["n"])] for a, b in datos], colWidths=[5 * cm, 11 * cm])
    t.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -1), 0.4, LINEA), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    hecho += [Spacer(1, 1.2 * cm), t, Spacer(1, 1.5 * cm), Paragraph(
        "Las tesis y los artículos son información pública: el texto proviene del Semanario Judicial de la Federación y de "
        "las publicaciones oficiales, con su liga. Los resúmenes de IA deben verificarse con el texto original.", st["aviso"]),
        PageBreak()]

    indice = TableOfContents()
    indice.levelStyles = [ParagraphStyle("i", fontSize=9.5, leading=14, leftIndent=0, firstLineIndent=0)]
    hecho += [Paragraph("Índice", st["h1"]), indice, PageBreak()]

    for i, x in enumerate(tesis, 1):
        t = x.tesis
        hecho += [
            Paragraph(f"{i}. {_e(t.rubro)}", st["h2"]),
            Paragraph(f"{_e(t.clave)} · {_e(t.instancia)} · {_e(t.epoca)} · Registro digital {t.registro} · "
                      f"{'Jurisprudencia' if t.tipo == 'jurisprudencia' else 'Tesis aislada'}", st["aviso"]),
            Paragraph("RESUMEN" + (" · generado por IA, verificar con el texto original" if t.resumen_origen == "ia" else " · extracto del texto oficial"),
                      st["etiqueta"]),
            Paragraph(_e(t.resumen), st["n"]),
            Paragraph("CITA PARA EL ESCRITO", st["etiqueta"]),
            Paragraph(_e(citas.tesis_escrito(t)), st["cita"]),
        ]
        if x.nota:
            hecho += [Paragraph("NOTA DEL DESPACHO", st["etiqueta"]), Paragraph(_e(x.nota), st["n"])]
        hecho += [Paragraph("TEXTO", st["etiqueta"]), *_parrafos(t.texto, st["texto"])]
        if t.precedentes:
            hecho += [Paragraph("PRECEDENTES", st["etiqueta"]), *_parrafos(t.precedentes, st["aviso"])]
        hecho += [Paragraph(f'Fuente: <link href="{_e(t.fuente_url)}" color="#1e3a5f">{_e(t.fuente_url)}</link>', st["aviso"]), PageBreak()]

    for j, x in enumerate(articulos, len(tesis) + 1):
        a = x.articulo
        hecho += [
            Paragraph(f"{j}. Artículo {_e(a.numero)} · {_e(a.ley_nombre)}", st["h2"]),
            Paragraph(_e(a.ubicacion), st["aviso"]),
            Paragraph("CITA PARA EL ESCRITO", st["etiqueta"]),
            Paragraph(_e(citas.articulo(a)), st["cita"]),
        ]
        if x.nota:
            hecho += [Paragraph("NOTA DEL DESPACHO", st["etiqueta"]), Paragraph(_e(x.nota), st["n"])]
        hecho += [Paragraph("TEXTO", st["etiqueta"]), *_parrafos(a.texto, st["texto"]),
                  Paragraph(f'Fuente: <link href="{_e(a.fuente_url)}" color="#1e3a5f">{_e(a.fuente_url)}</link>', st["aviso"]),
                  PageBreak()]

    if not c.elementos:
        hecho.append(Paragraph("La colección está vacía.", st["n"]))
    doc = _Documento(buf, pie, title=c.nombre, author=despacho)
    doc.multiBuild(hecho)
    return buf.getvalue()
