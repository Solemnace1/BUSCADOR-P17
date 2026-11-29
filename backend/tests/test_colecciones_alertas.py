
import json
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text

from app import correo
from app.alertas import enviar_alertas
from app.db import SessionLocal
from app.models import AlertaTema, Tesis

API = "/api/v1"


async def _ids(c, q):
    return [x["id"] for x in (await c.get(f"{API}/buscar", params={"q": q})).json()["resultados"]]


async def test_coleccion_completa_y_pdf(abogado, asistente, ajeno, corpus_prueba):
    r = await asistente.post(f"{API}/colecciones", json={"nombre": "Causa 412/2026", "expediente": "412/2026", "descripcion": "Para la audiencia"})
    assert r.status_code == 201, r.text
    col = r.json()
    tesis_id = (await _ids(abogado, "registro 9000001"))[0]
    art_id = (await _ids(abogado, "artículo 19 constitucional"))[0]
    e = await asistente.post(f"{API}/colecciones/{col['id']}/tesis", json={"tesis_id": tesis_id, "nota": "Clave para la defensa"})
    assert e.status_code == 201 and e.json()["nota"] == "Clave para la defensa"
    assert (await asistente.post(f"{API}/colecciones/{col['id']}/tesis", json={"tesis_id": tesis_id})).status_code == 409
    assert (await asistente.post(f"{API}/colecciones/{col['id']}/tesis", json={"articulo_id": art_id})).status_code == 201
    assert (await asistente.post(f"{API}/colecciones/{col['id']}/tesis", json={})).status_code == 422
    assert (await asistente.post(f"{API}/colecciones/{col['id']}/tesis", json={"tesis_id": col["id"]})).status_code == 404

    lista = (await abogado.get(f"{API}/colecciones")).json()
    assert lista[0]["elementos_count"] == 2
    d = (await abogado.get(f"{API}/colecciones/{col['id']}")).json()
    assert [x["tipo"] for x in d["elementos"]] == ["tesis", "articulo"]
    # La tesis sabe en qué colecciones está
    assert (await abogado.get(f"{API}/tesis/{tesis_id}")).json()["colecciones"] == [col["id"]]

    # Nota editable, buscando por el id de la tesis
    r = await abogado.put(f"{API}/colecciones/{col['id']}/tesis/{tesis_id}", json={"nota": "Leer en audiencia"})
    assert r.json()["nota"] == "Leer en audiencia"

    # Exportar: solo el abogado
    assert (await asistente.get(f"{API}/colecciones/{col['id']}/exportar.pdf")).status_code == 403
    pdf = await abogado.get(f"{API}/colecciones/{col['id']}/exportar.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF") and len(pdf.content) > 3000

    # Aislamiento entre despachos
    assert (await ajeno.get(f"{API}/colecciones/{col['id']}")).status_code == 404
    assert (await ajeno.get(f"{API}/colecciones")).json() == []

    # Versión: editar con versión vieja = 409
    r = await abogado.put(f"{API}/colecciones/{col['id']}", json={"nombre": "Causa 412/2026 · revisión", "version": col["version"]})
    assert r.status_code == 200
    assert (await asistente.put(f"{API}/colecciones/{col['id']}", json={"nombre": "x", "version": col["version"]})).status_code == 409

    assert (await asistente.delete(f"{API}/colecciones/{col['id']}/tesis/{tesis_id}")).status_code == 204
    assert (await abogado.get(f"{API}/colecciones/{col['id']}")).json()["elementos_count"] == 1
    assert (await asistente.delete(f"{API}/colecciones/{col['id']}")).status_code == 403
    assert (await abogado.delete(f"{API}/colecciones/{col['id']}")).status_code == 204
    assert (await abogado.get(f"{API}/colecciones")).json() == []

    aud = (await abogado.get(f"{API}/auditoria", params={"limite": 100})).json()["elementos"]
    acciones = {a["accion"] for a in aud}
    assert {"buscar", "crear", "agregar", "exportar", "quitar", "eliminar", "ver"} <= acciones
    assert (await asistente.get(f"{API}/auditoria")).status_code == 403


async def test_pdf_de_coleccion_vacia(abogado):
    col = (await abogado.post(f"{API}/colecciones", json={"nombre": "Vacía"})).json()
    assert (await abogado.get(f"{API}/colecciones/{col['id']}/exportar.pdf")).content.startswith(b"%PDF")


async def test_importar_corpus(abogado, asistente):
    archivo = {"tesis": [{"registro": 9100001, "clave": "PRUEBA 9/2025 (11a.)", "tipo": "aislada", "materias": ["laboral"],
                          "instancia": "Segunda Sala", "epoca": "Undécima Época", "fuente_url": "https://sjf2.scjn.gob.mx/detalle/tesis/9100001",
                          "rubro": "RUBRO DE PRUEBA PARA IMPORTAR.", "texto": "Texto de prueba que se importa desde un archivo JSON."}]}
    datos = json.dumps(archivo).encode()
    assert (await asistente.post(f"{API}/admin/importar", files={"archivo": ("c.json", datos)})).status_code == 403
    r = await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", datos)})
    assert r.json() == {"tesis_nuevas": 1, "tesis_actualizadas": 0, "articulos_nuevos": 0, "articulos_actualizados": 0}
    # Volver a importar actualiza en lugar de duplicar
    r = await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", datos)})
    assert r.json()["tesis_actualizadas"] == 1
    # La liga tiene que ser de una fuente oficial
    malo = json.loads(datos)
    malo["tesis"][0]["fuente_url"] = "https://blog.ejemplo.com/tesis"
    r = await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", json.dumps(malo).encode())})
    assert r.status_code == 422 and "fuente oficial" in r.json()["mensaje"]
    malo["tesis"][0]["fuente_url"] = "https://sjf2.scjn.gob.mx/x"
    malo["tesis"][0]["materias"] = ["astrología"]
    assert "Materia desconocida" in (await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", json.dumps(malo).encode())})).json()["mensaje"]
    assert (await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", b"{no es json")})).status_code == 422
    assert (await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", b"{}")})).status_code == 422
    # Lista simple también se acepta
    lista = [archivo["tesis"][0] | {"registro": 9100002}]
    assert (await abogado.post(f"{API}/admin/importar", files={"archivo": ("c.json", json.dumps(lista).encode())})).json()["tesis_nuevas"] == 1


async def test_alertas_semanales(abogado, asistente, mundo, corpus_prueba):
    r = await abogado.post(f"{API}/alertas", json={"tema": "prisión preventiva y medidas cautelares", "materia": "penal"})
    assert r.status_code == 201
    alerta = r.json()
    prev = (await abogado.get(f"{API}/alertas/{alerta['id']}/vista-previa")).json()
    assert prev and prev[0]["tesis"]["rubro"].startswith("PRISIÓN PREVENTIVA")
    # Ajena: no se ve
    assert (await asistente.get(f"{API}/alertas/{alerta['id']}/avisos")).status_code == 404

    # Las tesis del corpus son "anteriores" a la alerta: simulamos que llega una tesis nueva
    async with SessionLocal() as db:
        a = await db.get(AlertaTema, __import__("uuid").UUID(alerta["id"]))
        a.creado_en = datetime.now(UTC) - timedelta(days=8)
        for t in (await db.execute(select(Tesis))).scalars():
            t.creado_en = datetime.now(UTC) - timedelta(days=30)
        nueva = await db.scalar(select(Tesis).where(Tesis.registro == 9000001))
        nueva.creado_en = datetime.now(UTC) - timedelta(days=1)
        await db.commit()
        cuenta = await enviar_alertas(db)
    assert cuenta["correos"] == 1 and cuenta["avisos_nuevos"] == 1
    assert correo.BANDEJA[-1]["para"] == "ab@x.mx" and "PRISIÓN PREVENTIVA" in correo.BANDEJA[-1]["html"]
    avisos = (await abogado.get(f"{API}/alertas/{alerta['id']}/avisos")).json()
    assert len(avisos) == 1 and avisos[0]["enviado_en"]
    # Idempotente: otra corrida no repite
    async with SessionLocal() as db:
        assert (await enviar_alertas(db))["correos"] == 0
    lista = (await abogado.get(f"{API}/alertas")).json()
    assert lista[0]["avisos"] == 1 and lista[0]["ultimo_envio"]

    r = await abogado.put(f"{API}/alertas/{alerta['id']}", json={"tema": "prisión preventiva", "activa": False, "version": lista[0]["version"]})
    assert r.json()["activa"] is False
    assert (await abogado.delete(f"{API}/alertas/{alerta['id']}")).status_code == 204
    assert (await abogado.get(f"{API}/alertas")).json() == []


async def test_alerta_con_correo_fallido_se_reintenta(abogado, corpus_prueba, monkeypatch):
    alerta = (await abogado.post(f"{API}/alertas", json={"tema": "defensa adecuada"})).json()
    async with SessionLocal() as db:
        await db.execute(text("UPDATE alerta_tema SET creado_en = now() - interval '10 days'"))
        await db.commit()

    async def falla(*_):
        raise correo.ErrorCorreo("sin servidor")

    monkeypatch.setattr(correo, "enviar", falla)
    async with SessionLocal() as db:
        assert (await enviar_alertas(db))["fallidos"] == 1
    assert (await abogado.get(f"{API}/alertas/{alerta['id']}/avisos")).json()[0]["enviado_en"] is None
    monkeypatch.undo()
    async with SessionLocal() as db:
        assert (await enviar_alertas(db))["correos"] == 1


async def test_dashboard(abogado, corpus_prueba):
    await abogado.get(f"{API}/buscar", params={"q": "defensa adecuada"})
    await abogado.post(f"{API}/colecciones", json={"nombre": "Una"})
    d = (await abogado.get(f"{API}/dashboard/resumen")).json()
    assert d["tesis"] == 3 and d["jurisprudencias"] == 2 and d["articulos"] == 3 and d["leyes"] == 2
    assert d["tesis_nuevas_semana"] == 3 and d["colecciones"] == 1
    assert d["busquedas_recientes"][0]["consulta"] == "defensa adecuada"
    assert d["tesis_recientes"][0]["registro"] == 9000001  # la publicada más recientemente
    assert d["fuentes"] == {"tesis": True, "articulo": True}


async def test_cli_importar(tmp_path, capsys, corpus_prueba):
    from app.cli import _importar

    f = tmp_path / "c.json"
    f.write_text(json.dumps({"articulos": [{"ley": "CPF", "ley_nombre": "Código Penal Federal", "numero": "1", "texto": "Texto de prueba.",
                                            "fuente_url": "https://www.diputados.gob.mx/LeyesBiblio/pdf/CPF.pdf"}]}))
    await _importar(str(f))
    assert '"articulos_nuevos": 1' in capsys.readouterr().out

