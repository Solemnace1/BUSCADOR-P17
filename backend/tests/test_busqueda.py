import httpx
import pytest

from app.busqueda import conectores, motor
from app.busqueda.citas import articulo, tesis_escrito, tesis_ficha
from app.busqueda.resumen import _fiel, extracto, resumir
from app.busqueda.texto import fragmento, limpiar, normalizar
from app.config import get_settings

API = "/api/v1"


async def test_busqueda_en_lenguaje_natural(abogado, corpus_prueba):
    r = await abogado.get(f"{API}/buscar", params={"q": "¿cuándo procede la prisión preventiva en delitos no graves?"})
    assert r.status_code == 200, r.text
    d = r.json()
    primero = d["resultados"][0]
    assert primero["fuente"] == "tesis" and "PRISIÓN PREVENTIVA" in primero["titulo"]
    assert 0 < primero["relevancia"] <= 100
    assert primero["cita"].startswith("Sirve de apoyo la jurisprudencia PRUEBA 1/2024")
    assert primero["url"].startswith("https://sjf2.scjn.gob.mx/")
    # La tesis de arrendamiento no tiene nada que ver
    assert all("ARRENDAMIENTO" not in x["titulo"] for x in d["resultados"])
    assert d["por_fuente"]["tesis"] >= 1 and d["busqueda_id"]


async def test_sin_acentos_ni_mayusculas(abogado, corpus_prueba):
    d = (await abogado.get(f"{API}/buscar", params={"q": "DEFENSA adecuada detencion"})).json()
    assert d["resultados"][0]["titulo"].startswith("DEFENSA ADECUADA")


async def test_filtros(abogado, corpus_prueba):
    q = {"q": "tesis de prueba"}
    civil = (await abogado.get(f"{API}/buscar", params=q | {"materia": "civil", "fuentes": "tesis"})).json()
    assert {x["titulo"][:13] for x in civil["resultados"]} == {"ARRENDAMIENTO"}
    salas = (await abogado.get(f"{API}/buscar", params=q | {"instancia": "salas", "fuentes": "tesis"})).json()
    assert len(salas["resultados"]) == 2
    tcc = (await abogado.get(f"{API}/buscar", params=q | {"instancia": "tribunales_colegiados"})).json()
    assert [x["titulo"][:7] for x in tcc["resultados"]] == ["DEFENSA"]
    aisladas = (await abogado.get(f"{API}/buscar", params=q | {"tipo": "aislada"})).json()
    assert len(aisladas["resultados"]) == 1
    anio = (await abogado.get(f"{API}/buscar", params=q | {"anio": 2019, "epoca": "Décima Época"})).json()
    assert len(anio["resultados"]) == 1
    # Con filtros de tesis no se mezclan artículos
    assert all(x["fuente"] == "tesis" for x in salas["resultados"])


async def test_referencia_directa_a_articulo_y_registro(abogado, corpus_prueba):
    d = (await abogado.get(f"{API}/buscar", params={"q": "artículo 19 constitucional"})).json()
    assert d["resultados"][0]["fuente"] == "articulo" and d["resultados"][0]["relevancia"] == 100
    assert "Artículo 19" in d["resultados"][0]["titulo"]
    d = (await abogado.get(f"{API}/buscar", params={"q": "art. 167 del CNPP"})).json()
    assert d["resultados"][0]["titulo"].startswith("Artículo 167")
    d = (await abogado.get(f"{API}/buscar", params={"q": "registro 9000002"})).json()
    assert d["resultados"][0]["relevancia"] == 100 and d["resultados"][0]["titulo"].startswith("DEFENSA")
    d = (await abogado.get(f"{API}/buscar", params={"q": "articulo 19 constitucional", "fuentes": "articulo"})).json()
    assert d["por_fuente"]["tesis"] == 0


async def test_paginacion_e_historial(abogado, asistente, corpus_prueba):
    r1 = (await abogado.get(f"{API}/buscar", params={"q": "prueba ficticia", "limite": 1})).json()
    assert len(r1["resultados"]) == 1 and r1["total"] >= 2
    r2 = (await abogado.get(f"{API}/buscar", params={"q": "prueba ficticia", "limite": 1, "pagina": 2})).json()
    assert r2["resultados"][0]["id"] != r1["resultados"][0]["id"] and r2["busqueda_id"] is None  # la página 2 no se registra
    h = (await abogado.get(f"{API}/historial")).json()
    assert [x["consulta"] for x in h["elementos"]] == ["prueba ficticia"]
    # Cada quien ve solo su historial
    assert (await asistente.get(f"{API}/historial")).json()["total"] == 0
    s = (await abogado.get(f"{API}/sugerencias", params={"q": "prue"})).json()
    assert s[0] == {"tipo": "historial", "texto": "prueba ficticia", "id": None}
    assert (await abogado.delete(f"{API}/historial")).status_code == 204
    assert (await abogado.get(f"{API}/historial")).json()["total"] == 0


async def test_sugerencias_de_rubros_y_articulos(abogado, corpus_prueba):
    s = (await abogado.get(f"{API}/sugerencias", params={"q": "prision preventiva"})).json()
    assert any(x["tipo"] == "tesis" and x["texto"].startswith("PRISIÓN PREVENTIVA") for x in s)
    s = (await abogado.get(f"{API}/sugerencias", params={"q": "articulo 20 constitucional"})).json()
    assert s[0]["tipo"] == "articulo"


async def test_detalle_tesis_relacionadas_y_articulo(abogado, corpus_prueba):
    d = (await abogado.get(f"{API}/buscar", params={"q": "registro 9000001"})).json()
    tid = d["resultados"][0]["id"]
    t = (await abogado.get(f"{API}/tesis/{tid}")).json()
    assert t["registro"] == 9000001 and t["resumen_origen"] == "extracto"
    assert "Registro digital: 9000001" in t["cita_ficha"] and "Tipo: Jurisprudencia" in t["cita_ficha"]
    rel = (await abogado.get(f"{API}/tesis/{tid}/relacionadas")).json()
    assert len(rel) == 2 and all(x["tesis"]["id"] != tid for x in rel)
    leyes = (await abogado.get(f"{API}/leyes")).json()
    assert {x["ley"]: x["articulos"] for x in leyes} == {"CNPP": 1, "CPEUM": 2}
    arts = (await abogado.get(f"{API}/leyes/cpeum")).json()
    a = (await abogado.get(f"{API}/articulos/{arts[0]['id']}")).json()
    assert a["siguiente"] == arts[1]["id"] and a["anterior"] is None
    assert "última reforma publicada en el Diario Oficial de la Federación el 31 de diciembre de 2024" in a["cita"]
    assert (await abogado.get(f"{API}/leyes/XYZ")).status_code == 404
    assert (await abogado.get(f"{API}/articulos/{tid}")).status_code == 404


async def test_eliminar_tesis_solo_abogado(abogado, asistente, corpus_prueba):
    tid = (await abogado.get(f"{API}/buscar", params={"q": "registro 9000003"})).json()["resultados"][0]["id"]
    assert (await asistente.delete(f"{API}/tesis/{tid}")).status_code == 403
    assert (await abogado.delete(f"{API}/tesis/{tid}")).status_code == 204
    assert (await abogado.get(f"{API}/tesis/{tid}")).status_code == 404
    d = (await abogado.get(f"{API}/buscar", params={"q": "arrendamiento moneda extranjera"})).json()
    assert all(x["id"] != tid for x in d["resultados"])


class _Falso(httpx.AsyncBaseTransport):
    """Simula Expedientes o Contratos: login + /buscar."""

    def __init__(self, respuesta, caido=False):
        self.respuesta, self.caido, self.logins = respuesta, caido, 0

    async def handle_async_request(self, request):
        if self.caido:
            raise httpx.ConnectError("sin red")
        if request.url.path.endswith("/auth/login"):
            self.logins += 1
            return httpx.Response(200, json={"access_token": f"t{self.logins}", "expira_en_segundos": 900})
        if request.headers.get("authorization") == "Bearer t1" and self.logins == 1 and getattr(self, "expira_una_vez", False):
            self.expira_una_vez = False
            return httpx.Response(401, json={})
        return httpx.Response(200, json=self.respuesta)


async def test_busqueda_universal_con_expedientes_y_contratos(abogado, corpus_prueba):
    exp = _Falso({"expedientes": [{"id": "e1", "numero_causa": "412/2026", "materia": "penal", "etapa": "control", "estado": "activo",
                                   "clientes": ["Ramón Ochoa"], "organo": {"nombre": "Juzgado de Control"}}], "personas": [], "documentos": []})
    exp.expira_una_vez = True
    con = _Falso([{"contrato_id": "c1", "contrato": "Arrendamiento.pdf", "cliente": "Café", "clausula_id": "k1", "clausula_numero": 7,
                   "clausula_titulo": "Pena convencional", "fragmento": "pagará como pena…", "puntaje": 0.3}])
    conectores.reiniciar({
        "expediente": conectores.Expedientes("https://exp/api/v1", "s@x.mx", "x", "https://exp", transporte=exp),
        "contrato": conectores.Contratos("https://con/api/v1", "s@x.mx", "x", "", transporte=con),
    })
    d = (await abogado.get(f"{API}/buscar", params={"q": "prisión preventiva"})).json()
    fuentes = {x["fuente"] for x in d["resultados"]}
    assert {"tesis", "expediente", "contrato"} <= fuentes and d["fuentes_no_disponibles"] == []
    e = next(x for x in d["resultados"] if x["fuente"] == "expediente")
    assert e["titulo"] == "Causa 412/2026" and e["url"] == "https://exp/expedientes/e1" and "Ramón Ochoa" in e["subtitulo"]
    assert exp.logins == 2  # el token caducó una vez y el conector volvió a entrar
    c = next(x for x in d["resultados"] if x["fuente"] == "contrato")
    assert c["relevancia"] == 67 and c["url"] is None
    # Con filtros jurídicos, los sistemas externos no se consultan
    d = (await abogado.get(f"{API}/buscar", params={"q": "prisión preventiva", "materia": "penal"})).json()
    assert d["por_fuente"]["expediente"] == 0
    # Solo una fuente
    d = (await abogado.get(f"{API}/buscar", params={"q": "pena", "fuentes": "contrato"})).json()
    assert {x["fuente"] for x in d["resultados"]} == {"contrato"}
    resumen = (await abogado.get(f"{API}/dashboard/resumen")).json()
    assert resumen["fuentes"] == {"tesis": True, "articulo": True, "expediente": True, "contrato": True}


async def test_fuente_caida_no_rompe_la_busqueda(abogado, corpus_prueba):
    conectores.reiniciar({"expediente": conectores.Expedientes("https://exp", "s@x.mx", "x", transporte=_Falso({}, caido=True)),
                          "contrato": conectores.Contratos("", "", "")})
    d = (await abogado.get(f"{API}/buscar", params={"q": "prisión preventiva"})).json()
    assert d["fuentes_no_disponibles"] == ["expediente"] and d["resultados"]


async def test_conector_login_rechazado():
    class Rechazo(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            return httpx.Response(401, json={})

    c = conectores.Contratos("https://con", "s@x.mx", "mal", transporte=Rechazo())
    with pytest.raises(conectores.FuenteNoDisponible):
        await c.buscar("x")


def test_referencias_y_puntaje():
    assert motor.referencia_directa("artículo 19 constitucional") == ("CPEUM", "19")
    assert motor.referencia_directa("Art. 167 bis del Código Nacional de Procedimientos Penales") == ("CNPP", "167 Bis")
    assert motor.referencia_directa("articulo 123 del codigo penal federal") == ("CPF", "123")
    assert motor.referencia_directa("19 constitucional") == ("CPEUM", "19")
    assert motor.referencia_directa("2022194") == ("registro", 2022194)
    assert motor.referencia_directa("prisión preventiva") is None
    alto = motor.puntuar("defensa adecuada", normalizar("la defensa adecuada exige"), "defensa adecuada", 0.4)
    bajo = motor.puntuar("defensa adecuada", normalizar("arrendamiento en pesos"), "", 0.05)
    assert alto > 80 > 20 > bajo


def test_texto_citas_y_resumen():
    assert limpiar("uno\ndos.\n\n\n\ntres") == "uno dos.\n\ntres"
    f = fragmento("A " * 200 + "la prisión preventiva oficiosa " + "B " * 200, "prision preventiva")
    assert "prisión preventiva" in f and f.startswith("…") and f.endswith("…")
    largo = "Primera oración del criterio. " * 30
    assert len(extracto(largo)) <= 420
    assert extracto("Una sola frase sin punto final") == "Una sola frase sin punto final"
    assert resumir("RUBRO", "Texto. Segunda.") == ("Texto. Segunda.", "extracto")
    # Si la tesis tiene "Criterio jurídico", el extracto empieza ahí
    assert extracto("Hechos: Pasó algo.\nCriterio jurídico: El juez debe hacer X.\nJustificación: Larga.") == "El juez debe hacer X."
    # La IA no puede inventar artículos ni cifras que no están en el texto
    assert not _fiel("Aplica el artículo 167 del CNPP y la tesis dice algo más largo que esto.", "texto sin números")
    assert _fiel("El juez debe justificar por qué otras medidas cautelares no bastan para el caso.", "medidas cautelares")

    class T:
        clave, instancia, epoca, registro, rubro, tipo = "1a./J. 1/2024 (11a.)", "Pleno", "Undécima Época", 1, "RUBRO.", "aislada"
        fuente, materias = "Semanario Judicial de la Federación.", ["penal"]

    assert "la tesis aislada 1a./J. 1/2024 (11a.), emitida por el Pleno de la Suprema Corte" in tesis_escrito(T)
    assert 'de rubro: "RUBRO."' in tesis_escrito(T) and "Materia(s): Penal" in tesis_ficha(T)

    class A:
        numero, ley_nombre, ambito, ultima_reforma = "5", "Código Penal del Estado de Chihuahua", "chihuahua", None

    assert articulo(A) == "Artículo 5 del Código Penal del Estado de Chihuahua."


async def test_resumen_con_ia_simulada(monkeypatch):
    from app.busqueda import resumen as mod

    class Bloque:
        type = "tool_use"
        input = {"resumen": "El juez debe justificar por qué otras medidas cautelares no bastan antes de imponer la prisión preventiva."}

    class Cliente:
        def __init__(self, **_):
            self.messages = self

        def create(self, **_):
            return type("R", (), {"content": [Bloque()]})

    import anthropic

    monkeypatch.setattr(anthropic, "Anthropic", Cliente)
    monkeypatch.setattr(get_settings(), "ia_proveedor", "claude")
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "sk-prueba")
    texto = "Cuando proceda, el juez debe justificar que otras medidas cautelares no bastan antes de imponer la prisión preventiva."
    assert mod.resumir("RUBRO", texto)[1] == "ia"
    Bloque.input = {"resumen": "Según el artículo 999, siempre procede la prisión preventiva en cualquier delito del país."}
    assert mod.resumir("RUBRO", texto)[1] == "extracto"  # inventó un artículo: se descarta
