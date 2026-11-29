"""Comandos de operación.

    python -m app.cli seed                  despacho y usuarios de demostración + corpus de data/corpus.json
    python -m app.cli importar ARCHIVO      carga tesis y artículos desde JSON
    python -m app.cli alertas               envía el correo semanal de alertas (lo llama el cron)
"""

import asyncio
import json
import sys
from pathlib import Path


async def _importar(ruta: str) -> None:
    from app.busqueda import corpus
    from app.db import SessionLocal

    lote = corpus.leer(json.loads(Path(ruta).read_text(encoding="utf-8")))
    async with SessionLocal() as db:
        cuenta = await corpus.importar(db, lote)
        await db.commit()
    print(json.dumps(cuenta, ensure_ascii=False))


async def _alertas() -> None:
    from app.alertas import enviar_alertas
    from app.db import SessionLocal

    async with SessionLocal() as db:
        print(json.dumps(await enviar_alertas(db), ensure_ascii=False))


def main() -> None:
    orden = sys.argv[1] if len(sys.argv) > 1 else ""
    if orden == "seed":
        from seed import main as seed

        asyncio.run(seed())
    elif orden == "importar" and len(sys.argv) > 2:
        asyncio.run(_importar(sys.argv[2]))
    elif orden == "alertas":
        asyncio.run(_alertas())
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == "__main__":
    main()
