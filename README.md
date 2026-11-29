<p align="center">
  <img src="frontend/public/favicon.svg" width="72" alt="Sello P17" />
</p>

<h1 align="center">Buscador</h1>
<p align="center"><b>One search box for Mexican case law, statutes, case files and contracts.</b><br/>Un producto de <b>P17</b> · Emiliano Rascón</p>

<p align="center">
  <a href="https://solemnace1.github.io/BUSCADOR-P17/"><b>▶ Live demo</b></a> ·
  <a href="#español">Español</a> ·
  <a href="docs/PRD.md">PRD</a> ·
  <a href="docs/arquitectura.md">Architecture</a>
</p>

<p align="center">
  <img src="docs/capturas/demo.gif" width="92%" alt="Demo: a natural-language question, filters, copying a citation, a thesis with its citation formats, saving to a collection, a statute article, a universal search that finds a case file, and the language switch" />
</p>

## Why I built it

I study law and have worked at the Judiciary of the State of Chihuahua, including the criminal courts. Finding the right *tesis* in the Semanario Judicial means guessing keywords, opening dozens of results and retyping citations by hand. And the answer is often split across the case law, the code and the office's own files. Buscador puts all of that behind one box, the way you'd ask a colleague.

## What it is

Type the problem in plain Spanish ("¿cuándo procede la prisión preventiva en delitos no graves?"), an article ("art. 167 CNPP") or a registry number. Buscador answers from four sources at once, each result marked with its source and a relevance bar:

- **Case law**: **346 real theses** (173 binding) taken from the Supreme Court's official weekly publications, 2024–2026, each linked to its record in the Semanario Judicial de la Federación.
- **Statutes**: **1,546 articles** of the Constitution, the National Code of Criminal Procedure, the Federal Criminal Code and the Chihuahua Criminal Code, from the official texts.
- **Case files** and **contract clauses** from the other two P17 systems ([Expedientes](https://github.com/Solemnace1/EXPEDIENTES-P17), [Contratos](https://github.com/Solemnace1/CONTRATOS-P17)), through connectors that respect each system's permissions. If one doesn't respond, the search says so and carries on.

Nothing in the corpus is made up: the importer rejects any record without an official-source link, and `herramientas/corpus_oficial.py` rebuilds it from the official PDFs with one click (Actions → *Actualizar corpus*).

Also:

- **Hybrid search** (word coverage + pgvector semantic similarity) with **direct references** (`artículo 19 constitucional`, `registro 2022194`) and **suggestions as you type**.
- **One-click citations** in two formats: ready for a brief, or the Semanario's record.
- **Summaries generated once, on import**: with Claude (structured output; a summary that mentions a number or acronym not present in the thesis is thrown away) or, without AI, the thesis's *Criterio jurídico*. The UI always says which one you're reading.
- **Collections** per case (theses and articles, with notes) exported to a **PDF** with cover, table of contents, summaries, citations and full text.
- **Weekly topic alerts** by email: idempotent job, preview of what matches today, and alert history.
- **Search history** per user, **audit log** of who searched, saved and exported what (append-only, enforced by a PostgreSQL trigger), and the same security core as the other P17 systems.

The interface is in **Spanish and English**. Legal text stays in Spanish, as published.

## Stack

| Layer | Tech |
|---|---|
| API | Python 3.12 · FastAPI · SQLAlchemy 2 (async) · Alembic · Pydantic v2 |
| Search | PostgreSQL 16 · pgvector (HNSW) · `pg_trgm` · `unaccent` · local or Voyage embeddings |
| AI | Anthropic Claude for one-time summaries (tool use, validated against the source) · extractive fallback |
| Web | React 18 · TypeScript · i18n (es/en) · Vite · Tailwind · Radix · React Query |
| Data | Importer for SCJN weekly publications and official statute PDFs (PyMuPDF) |
| Tests | pytest — **37 tests, 96 % coverage** (search, connectors with a fake Expedientes/Contratos, alerts, PDF, permissions) · Vitest — Python/TypeScript parity for ranking and citations · Playwright |
| Deploy | API + weekly cron on Railway · web on Vercel · demo on GitHub Pages |

## Run it locally

```bash
docker compose up -d --build
docker compose exec api python -m app.cli seed      # loads data/corpus.json
open http://localhost:5173                          # abogado@ejemplo.mx / Demo-Buscador-2026
```

To connect Expedientes and Contratos, set `EXPEDIENTES_API_URL` / `CONTRATOS_API_URL` and a service account (assistant role). Every variable is documented in [`backend/.env.example`](backend/.env.example); the corpus format in [`docs/formato-corpus.md`](docs/formato-corpus.md).

## The demo

The [live demo](https://solemnace1.github.io/BUSCADOR-P17/) runs **entirely in your browser** with the **real corpus** and the same ranking and citation code as the server (ported to TypeScript, tested for parity). The case files and contracts are the fictitious ones from the other two demos, standing in for the connected systems. On *Alertas*, "Enviar el correo semanal" shows the email you'd get.

---

## Español

**Buscador** es la caja donde un abogado escribe su caso como se lo contaría a un colega y encuentra, de una vez, las tesis y jurisprudencias aplicables, los artículos de ley, y lo que ya tiene en sus expedientes y contratos. Cada resultado trae la cita lista para copiar y la liga a la fuente oficial.

**[Probar la demo](https://solemnace1.github.io/BUSCADOR-P17/)**: 346 tesis reales y 1,546 artículos de ley; funciona sin servidor. Interfaz en español e inglés.

### Por qué lo construí

Estudio Derecho y he trabajado en el Poder Judicial del Estado de Chihuahua, incluidas las salas penales. Encontrar la tesis correcta en el Semanario implica adivinar palabras clave, abrir decenas de resultados y copiar la cita a mano. Y la respuesta casi nunca está en un solo lugar: está en la jurisprudencia, en el código y en los propios expedientes del despacho. Buscador junta todo eso detrás de una sola caja.

### Qué resuelve

| Necesidad | Cómo lo resuelve |
|---|---|
| No saber qué palabras usar | Búsqueda por idea (semántica) además de por palabras, con sugerencias mientras escribes. |
| Ir directo a un artículo o registro | "art. 167 CNPP", "19 constitucional" o "registro 2022194" salen primero, con relevancia 100. |
| Filtrar lo que no sirve | Fuente, materia, instancia (Pleno, Salas, Plenos Regionales, Colegiados), época, tipo, año y ley. |
| Citar sin errores | Cita en formato para escrito o ficha del Semanario, con un clic. |
| Tener todo listo para la audiencia | Colecciones por caso con notas y exportación a PDF. |
| No quedarse desactualizado | Alertas por tema con correo semanal e historial de avisos. |
| Confianza en la fuente | Solo publicaciones oficiales, siempre con liga; los resúmenes de IA llevan aviso y nunca sustituyen al texto. |

### Roles

| Acción | Abogado | Asistente |
|---|---|---|
| Buscar, ver tesis y leyes, copiar citas | ✓ | ✓ |
| Crear colecciones, guardar y quitar tesis, notas | ✓ | ✓ |
| Alertas e historial propios | ✓ | ✓ |
| Exportar y eliminar colecciones | ✓ | — |
| Importar corpus y retirar tesis | ✓ | — |
| Usuarios y auditoría | ✓ | — |

La matriz vive en [`backend/app/permisos.py`](backend/app/permisos.py). El rol **Cliente** (lectura temporal de una colección compartida) ya tiene su tabla `acceso_recurso`.

### Documentación

- [PRD](docs/PRD.md), con los cambios respecto al original.
- [Arquitectura](docs/arquitectura.md): cómo se calcula la relevancia, conectores, alertas, despliegue y seguridad.
- [Formato del corpus](docs/formato-corpus.md) y de dónde sale.

### Capturas

| Resultados | Tesis | Búsqueda universal |
|---|---|---|
| ![Resultados](docs/capturas/resultados.png) | ![Tesis](docs/capturas/tesis.png) | ![Universal](docs/capturas/universal.png) |

| Colección | Alerta semanal | Celular |
|---|---|---|
| ![Colección](docs/capturas/coleccion.png) | ![Correo](docs/capturas/alerta-correo.png) | <img src="docs/capturas/resultados-movil.png" width="220" alt="Resultados en celular" /> |

---

<p align="center"><b>P17</b> · Emiliano Rascón · Chihuahua, México<br/>Todos los derechos reservados — ver <a href="LICENSE">LICENSE</a>.<br/>
<sub>Las tesis y los textos legales son información pública de la SCJN, la Cámara de Diputados y el Congreso del Estado de Chihuahua.</sub></p>
