# Arquitectura — Buscador P17

## Vista general

```
                          ┌──────────────────────────────── Buscador P17 API (FastAPI) ───────────────────────────────┐
Caja de búsqueda ──q────▶ │ 1. ¿Referencia directa? "art. 19 constitucional", "registro 2022194" → resultado exacto   │
(sugerencias al escribir) │ 2. Corpus local (PostgreSQL + pgvector)                                                    │
                          │    candidatos = 60 más cercanos por vector (HNSW coseno) ∪ los que contienen la mitad       │
                          │                 o más de las palabras (trigramas, sin acentos)                              │
                          │    relevancia = 55 % cobertura de palabras + 40 % similitud semántica                       │
                          │                 + bono por frase exacta + bono si coincide el rubro o el epígrafe           │
                          │ 3. Conectores (en paralelo, timeout 4 s): Expedientes P17 y Contratos P17                   │
                          │    cuenta de servicio con rol asistente → usan su propia búsqueda y sus permisos            │
                          │ 4. Mezcla, ordena, pagina; si una fuente no responde, lo dice y sigue con las demás         │
                          └──────────────────────────────────────────────────────────────────────────────────────────┘
```

## Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Datos | Corpus real desde publicaciones oficiales (`herramientas/corpus_oficial.py`), cada registro con su liga. La importación rechaza ligas que no sean de dominios oficiales. | Un buscador jurídico no puede presentar como tesis algo que no lo es. |
| Resúmenes | Se generan **una vez al importar**. Con Claude (tool use) si hay clave; si el resumen menciona un número o sigla que no está en la tesis, se descarta. Sin IA: extracto del apartado *Criterio jurídico*. | Costo predecible, búsquedas rápidas y nada inventado. La interfaz distingue "Resumen generado por IA, verificar" de "Extracto del texto oficial". |
| Búsqueda | Híbrida (palabras + vectores) con referencias directas. Embeddings locales (hashing, sin costo) o Voyage. | Encuentra por idea sin perder la precisión de un número de artículo o de registro. |
| Universal | Conectores con los otros sistemas P17 en lugar de copiar sus datos. | Cada sistema sigue siendo la fuente de verdad y aplica sus permisos y su aislamiento por despacho. |
| Citas | Formato "para escrito" y "ficha" del Semanario, armados solo con datos de la fuente. Las mismas funciones en Python y TypeScript (pruebas de paridad). | La cita se copia con un clic y es igual en la demo y en producción. |
| Alertas | Cron semanal idempotente: cada par alerta–tesis se registra una vez; si el correo falla, se reintenta en la siguiente corrida. | Nunca se avisa dos veces ni se pierde un aviso. |
| Privacidad | Historial por usuario (cada quien ve el suyo); notas de colecciones cifradas (pueden mencionar clientes); auditoría de solo inserción (trigger). | Quién buscó qué, guardó qué y exportó qué queda registrado sin exponerlo. |

## Despliegue

- **API**: imagen Docker (`backend/Dockerfile`, contexto en la raíz para incluir `data/corpus.json`) en Railway.
- **Cron**: segundo servicio con la misma imagen, `python -m app.cli alertas`, lunes 7:00.
- **Base de datos**: PostgreSQL 16 con `vector`, `unaccent` y `pg_trgm`.
- **Web**: Vercel o cualquier hosting estático. **Demo**: GitHub Pages, con el mismo motor corriendo en el navegador.
- **Corpus**: Actions → *Actualizar corpus* lo regenera desde las fuentes oficiales.

## Seguridad

La misma base que Expedientes y Contratos: JWT de 15 minutos en memoria, *refresh* rotatorio en cookie httpOnly con detección
de reuso, 2FA TOTP obligatorio para el abogado, límite de 5 intentos por minuto por IP y bloqueo de cuenta, aislamiento por
despacho (IDs ajenos responden 404) y control de versión optimista (409). HTTPS obligatorio en producción.
