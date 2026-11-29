"""Datos de demostración.

    python -m app.cli seed

Crea un despacho con dos usuarios ficticios y carga el corpus de `../data/corpus.json`:
tesis reales del Semanario Judicial de la Federación y artículos de leyes vigentes, cada uno
con la liga a su fuente oficial. Después arma una colección y una alerta de ejemplo.
"""

import json
import os
from pathlib import Path

from sqlalchemy import select, text

from app.busqueda import corpus
from app.db import SessionLocal
from app.models import AlertaTema, Articulo, Coleccion, ColeccionElemento, Despacho, Rol, Tesis, TipoElemento, Usuario
from app.security import hashear

CONTRASENA_DEMO = "Demo-Buscador-2026"
CORPUS = Path(os.environ.get("CORPUS_JSON") or Path(__file__).resolve().parent.parent / "data" / "corpus.json")
TABLAS = ["aviso_alerta", "alerta_tema", "coleccion_elemento", "coleccion", "busqueda", "auditoria", "sesion",
          "acceso_recurso", "usuario", "despacho"]


async def main() -> None:
    async with SessionLocal() as db:
        await db.execute(text("ALTER TABLE auditoria DISABLE TRIGGER USER"))
        for t in TABLAS:
            await db.execute(text(f"DELETE FROM {t}"))
        await db.execute(text("ALTER TABLE auditoria ENABLE TRIGGER USER"))

        desp = Despacho(nombre="Despacho Demo · Chihuahua")
        db.add(desp)
        await db.flush()
        h = hashear(CONTRASENA_DEMO)
        ab = Usuario(despacho_id=desp.id, nombre_completo="Lic. Andrea Villalobos Terrazas", correo="abogado@ejemplo.mx",
                     contrasena_hash=h, rol=Rol.abogado)
        asis = Usuario(despacho_id=desp.id, nombre_completo="Jorge Luis Ochoa Prieto", correo="asistente@ejemplo.mx",
                       contrasena_hash=h, rol=Rol.asistente)
        db.add_all([ab, asis])
        await db.flush()

        if CORPUS.exists():
            cuenta = await corpus.importar(db, corpus.leer(json.loads(CORPUS.read_text(encoding="utf-8"))))
            print("corpus:", cuenta)
        else:
            print(f"Sin corpus: no existe {CORPUS}. Importa uno con `python -m app.cli importar archivo.json`.")

        # Una colección de ejemplo con lo primero que trate de prisión preventiva.
        tesis = (await db.execute(select(Tesis).where(Tesis.texto_busqueda.contains("prision preventiva")).limit(3))).scalars().all()
        art = await db.scalar(select(Articulo).where(Articulo.ley == "CPEUM", Articulo.numero == "19"))
        col = Coleccion(despacho_id=desp.id, nombre="Prisión preventiva oficiosa", expediente="Causa penal 412/2026",
                        descripcion="Criterios para la audiencia de revisión de medida cautelar.", creado_por=ab.id, elementos=[])
        for t in tesis:
            col.elementos.append(ColeccionElemento(tipo=TipoElemento.tesis, tesis_id=t.id, agregado_por=ab.id))
        if art:
            col.elementos.append(ColeccionElemento(tipo=TipoElemento.articulo, articulo_id=art.id, agregado_por=asis.id,
                                                   nota="Texto vigente del catálogo de delitos con prisión preventiva oficiosa."))
        db.add(col)
        db.add(AlertaTema(despacho_id=desp.id, usuario_id=ab.id, tema="prisión preventiva y medidas cautelares", materia="penal"))
        await db.commit()
    print(f"Listo. Entra con abogado@ejemplo.mx / {CONTRASENA_DEMO}")
