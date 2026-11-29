# PRD — Buscador P17 (antes "P17 Jurisprudencia")
## Producto terminado, listo para producción

## 1. Visión del producto
P17 Jurisprudencia es el sistema que usa un abogado para encontrar la tesis o jurisprudencia que necesita sin buscar horas en el Semanario Judicial. Escribes tu tema en lenguaje natural, como le explicarías el caso a un colega, y el sistema te devuelve las tesis relevantes con resumen, cita y liga a la fuente.

## 2. Usuarios
- **Abogado (dueño):** acceso total. Crea usuarios, guarda colecciones, ve la auditoría, exporta reportes.
- **Asistente:** busca, guarda tesis en colecciones, arma carpetas por caso. NO puede eliminar tesis del corpus ni crear usuarios.
- **Cliente (futuro):** solo lectura de una colección compartida, con enlace temporal. No se implementa en la versión 1, pero la arquitectura debe permitirlo.

## 3. Historias de usuario (con criterios de aceptación)

### HU-01: Buscar en lenguaje natural
Como abogado, quiero escribir "¿cuándo procede la prisión preventiva en delitos no graves?" y que me salgan tesis relevantes, para no adivinar palabras clave.
Aceptación: búsqueda semántica además de por palabras; resultados en menos de 2 segundos; cada resultado muestra título, resumen, materia y relevancia.

### HU-02: Ver el resumen y la cita
Como abogado, quiero ver el resumen de cada tesis y su cita completa, para copiarla a mi escrito.
Aceptación: cada tesis muestra resumen en lenguaje claro, rubro, texto, época, instancia, número de registro y liga al Semanario; botón de copiar cita en formato correcto.

### HU-03: Filtrar por materia e instancia
Como abogado, quiero filtrar por materia penal y por Suprema Corte, para no ver tesis que no me sirven.
Aceptación: filtros por materia (penal, civil, familiar, laboral, administrativo, constitucional), instancia (Pleno, Salas, Tribunales Colegiados, Plenos Regionales), época y año.

### HU-04: Guardar tesis en colecciones por caso
Como abogado, quiero guardar las tesis que me sirven en una carpeta por expediente, para tenerlas listas cuando escriba.
Aceptación: colecciones con nombre y expediente asociado; agregar o quitar tesis con un clic; cada colección muestra cuántas tesis tiene y cuándo se actualizó.

### HU-05: Recibir tesis nuevas de mi tema
Como abogado, quiero que el sistema me avise cuando salga una tesis nueva de mis temas, para no quedarme desactualizado.
Aceptación: alertas por tema guardado; correo semanal con las tesis nuevas; cada alerta muestra título, resumen y liga.

### HU-06: Exportar mi carpeta de tesis
Como abogado, quiero exportar las tesis de un caso en PDF, para llevarlas a la audiencia.
Aceptación: exportación a PDF con portada, índice, resumen y cita completa de cada tesis; se genera en menos de 5 segundos.

## 4. Modelo de datos

### Usuario
- id (UUID), nombre_completo, correo (único), contraseña_hash, rol (abogado, asistente), activo, creado_en

### Tesis
- id (UUID), numero_registro (único), rubro, texto, resumen, materia, instancia, epoca, anio, fuente_url, tipo (tesis aislada, jurisprudencia, tesis de jurisprudencia), embedding (vector), creado_en, actualizado_en

### Coleccion
- id (UUID), nombre, descripcion, expediente_id (nullable, FK a expedientes), creado_por, creado_en, actualizado_en

### ColeccionTesis
- id (UUID), coleccion_id (FK), tesis_id (FK), nota, agregado_por, creado_en

### AlertaTema
- id (UUID), usuario_id (FK), tema, materia (nullable), activa, creado_en

### Busqueda
- id (UUID), usuario_id (FK), consulta, filtros (JSON), resultados_count, creado_en

### Auditoria
- id (UUID), usuario_id (FK), accion, entidad, entidad_id, detalle (JSON), creado_en

## 5. Stack obligatorio
- Backend: Python 3.12, FastAPI, SQLAlchemy 2.0 (async), Alembic, Pydantic v2, PostgreSQL 16 con pgvector (HNSW)
- IA: embeddings para búsqueda semántica (local o Voyage), Claude API o OpenAI para resúmenes; los resúmenes se generan una vez al cargar la tesis, no en cada búsqueda
- Datos: carga inicial desde fuentes públicas del Semanario Judicial de la Federación, con script de importación que respeta la fuente y guarda la liga original
- Frontend: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Query, React Router
- Auth: JWT con access token de 15 minutos y refresh token de 7 días, bcrypt
- Testing: pytest con 80% de cobertura mínima en backend
- Despliegue: backend en Railway, frontend en Vercel

## 6. Endpoints del backend (prefijo /api/v1)
- POST /auth/login, POST /auth/refresh, GET /auth/me
- GET /buscar?q=&materia=&instancia=&epoca=&anio=&pagina=&limite= (búsqueda híbrida: literal + semántica, con relevancia)
- GET /tesis/{id} (detalle completo con cita y liga)
- GET /tesis/{id}/relacionadas (tesis parecidas por embedding)
- GET /colecciones, POST /colecciones, PUT /colecciones/{id}, DELETE /colecciones/{id}
- POST /colecciones/{id}/tesis (agregar tesis), DELETE /colecciones/{id}/tesis/{tesis_id}
- GET /colecciones/{id}/exportar.pdf
- GET /alertas, POST /alertas, PUT /alertas/{id}, DELETE /alertas/{id}
- GET /dashboard/resumen (búsquedas recientes, colecciones, tesis nuevas esta semana)
- POST /admin/importar (solo abogado, carga de tesis desde archivo)

## 7. Frontend: pantallas
1. **Login** — correo y contraseña.
2. **Buscador** — la pantalla principal: caja grande de búsqueda, filtros a un lado, resultados con resumen y relevancia.
3. **Detalle de tesis** — rubro, resumen, texto completo, cita lista para copiar, tesis relacionadas, botón de guardar en colección.
4. **Colecciones** — carpetas por caso, con conteo de tesis y última actualización.
5. **Detalle de colección** — lista de tesis guardadas, notas, exportar a PDF.
6. **Alertas** — temas guardados, activar o desactivar, historial de avisos.
7. **Historial** — búsquedas recientes, para volver a una sin escribirla de nuevo.
8. **Configuración** — perfil, cambio de contraseña, gestión de usuarios.

## 8. Diseño y experiencia
- Paleta: fondo blanco, texto gris oscuro, acento azul marino (#1e3a5f), relevancia en barra de color.
- El buscador es la pantalla más importante: caja grande al centro, como Google, con sugerencias mientras escribes.
- Cada resultado se entiende en menos de 10 segundos: título, resumen de 2 líneas y materia.
- La cita se copia con un clic, en formato correcto para escritos.
- Los resúmenes son en lenguaje claro, pero siempre con liga al texto original: la IA resume, nunca inventa.
- Responsive y usable en celular.

## 9. Seguridad y cumplimiento
- Las tesis son información pública del Semanario Judicial: siempre se muestra la fuente y la liga original, nunca se presenta como contenido propio.
- Los resúmenes de IA llevan la leyenda "resumen generado por IA, verificar con el texto original".
- Auditoría completa: quién buscó qué, guardó qué y exportó qué.
- Rate limiting en login: máximo 5 intentos por minuto por IP.
- HTTPS obligatorio en producción.

## 10. Calidad y entrega
- README con descripción, stack, cómo correr en local con 3 comandos, variables de entorno, y enlace a la demo.
- Archivo .env.example con todas las variables, incluyendo la llave de la API de IA.
- Migraciones de Alembic para todas las tablas.
- Seed con 50 tesis de ejemplo realistas de materia penal (con rubro, texto, resumen, instancia, época y liga), para que la búsqueda funcione desde el primer día.
- Video demo de 3 minutos: buscar en lenguaje natural, filtrar, ver detalle, copiar cita, guardar en colección, exportar a PDF y crear una alerta.
- Criterio de lanzamiento: el flujo completo funciona en producción y un abogado lo usa una semana con casos reales sin errores bloqueantes.

## 11. Roadmap (después de la versión 1)
- V2: importación automática de tesis nuevas del Semanario cada semana.
- V2: comparación de tesis contradictorias.
- V3: conexión con P17 Expedientes: desde un expediente, buscar tesis de su materia.
- V3: app móvil con notificaciones push.

## Cambios respecto a este PRD

- **Nombre y alcance**: se llama *Buscador P17* y es un buscador universal. Además de tesis, busca artículos de leyes
  (Constitución, CNPP, Código Penal Federal y Código Penal de Chihuahua) y, conectado a los otros sistemas P17, los
  expedientes y las cláusulas de contratos del despacho.
- **Corpus real** en lugar de 50 tesis de ejemplo: 346 tesis tomadas de las publicaciones oficiales de la SCJN y 1,546
  artículos de cuatro leyes, cada uno con su liga oficial. Ninguna tesis se inventó.
- Colecciones guardan tesis **y artículos**; las alertas tienen vista previa ("qué coincide hoy") e historial de avisos.
- El video demo se sustituyó por un GIF en el README y por la demo en vivo.
