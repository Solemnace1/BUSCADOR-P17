# Formato del corpus

`POST /api/v1/admin/importar` (solo el abogado) y `python -m app.cli importar archivo.json` aceptan un JSON con dos listas.
Importar dos veces el mismo archivo actualiza en lugar de duplicar: las tesis se identifican por su registro digital y los
artículos por ley + número. El resumen y el vector se calculan una sola vez al importar.

```json
{
  "tesis": [
    {
      "registro": 2032865,
      "clave": "P./J. 219/2026 (12a.)",
      "rubro": "ABORTO. LOS CONGRESOS LOCALES CARECEN DE FACULTADES…",
      "texto": "Hechos: …\nCriterio jurídico: …\nJustificación: …",
      "precedentes": "Amparo en revisión 426/2025. …",
      "materias": ["constitucional", "penal"],
      "instancia": "Pleno",
      "epoca": "Duodécima Época",
      "anio": 2026,
      "fecha_publicacion": "2026-11-06",
      "fuente": "Semanario Judicial de la Federación.",
      "fuente_url": "https://sjf2.scjn.gob.mx/detalle/tesis/2032865",
      "tipo": "jurisprudencia"
    }
  ],
  "articulos": [
    {
      "ley": "CNPP",
      "ley_nombre": "Código Nacional de Procedimientos Penales",
      "ambito": "federal",
      "materia": "penal",
      "numero": "167",
      "orden": 170,
      "ubicacion": "Libro primero · … · Capítulo IV · Medidas cautelares",
      "texto": "Causas de procedencia\nEl Ministerio Público sólo podrá solicitar…",
      "ultima_reforma": "2025-11-28",
      "fuente_url": "https://www.diputados.gob.mx/LeyesBiblio/pdf/CNPP.pdf"
    }
  ]
}
```

Reglas de validación:

- `fuente_url` es obligatoria, HTTPS y de un dominio oficial (scjn.gob.mx, diputados.gob.mx, dof.gob.mx,
  congresochihuahua.gob.mx, chihuahua.gob.mx, ordenjuridico.gob.mx). El contenido nunca se presenta como propio.
- `materias`: penal, civil, familiar, laboral, administrativa, constitucional o comun.
- `tipo`: jurisprudencia o aislada. `ambito`: federal o chihuahua.

## De dónde sale `data/corpus.json`

`herramientas/corpus_oficial.py` lo arma a partir de publicaciones oficiales, sin cambiar el texto:

- **Tesis**: las publicaciones semanales en PDF que la Suprema Corte difunde en scjn.gob.mx (346 tesis de 2024 a 2026, de
  todas las materias). Cada una liga a su ficha en el Semanario Judicial de la Federación.
- **Leyes**: Constitución, CNPP y Código Penal Federal (Cámara de Diputados) y Código Penal del Estado de Chihuahua (Congreso
  del Estado), artículo por artículo. Se quitan encabezados de página y notas de reforma.

Para regenerarlo con las publicaciones más recientes: Actions → *Actualizar corpus* → *Run workflow*.
