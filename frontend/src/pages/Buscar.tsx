import { AlertTriangle, ArrowRight, FolderOpen, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Fuente, Resultado } from "@/api/tipos";
import { AvisoResumen, BotonCopiar, CajaBusqueda, ChipFuente, EnlaceFuente, GuardarEnColeccion, Relevancia } from "@/components/busqueda";
import { Boton, Cargando, Selector, Vacio } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { useBusqueda, useResumen } from "@/lib/consultas";
import { relativo } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { EPOCAS, FUENTES, INSTANCIAS, MATERIAS } from "@/lib/textos";
import { cn } from "@/lib/utils";

const EJEMPLOS = [
  "¿cuándo procede la prisión preventiva en delitos no graves?",
  "suspensión provisional con efectos restitutorios",
  "defensa adecuada en su vertiente material",
  "artículo 19 constitucional",
  "reparación del daño a la víctima",
];
const FILTROS = ["fuentes", "materia", "instancia", "epoca", "anio", "tipo", "ley"] as const;
const LIMITE = 15;

export function Buscar() {
  const [p, setP] = useSearchParams();
  const q = p.get("q") ?? "";
  const ir = (consulta: string) => setP({ q: consulta });
  return q.trim().length >= 2 ? <Resultados q={q} p={p} setP={setP} /> : <Portada alBuscar={ir} />;
}

function Portada({ alBuscar }: { alBuscar: (q: string) => void }) {
  const { data: r } = useResumen();
  const ir = useNavigate();
  return (
    <div className="mx-auto max-w-3xl">
      <section className="pb-10 pt-6 sm:pt-14">
        <h1 className="font-titulo text-[30px] font-bold leading-[1.1] tracking-[-0.02em] sm:text-[44px]">
          {t("Busca como se lo explicarías a un colega.")}
        </h1>
        <p className="mb-6 mt-3 max-w-xl text-[17px] text-tinta-suave">
          {t("Una sola caja para tesis y jurisprudencia, leyes, tus expedientes y tus contratos.")}
        </p>
        <CajaBusqueda grande autoFocus alBuscar={alBuscar} />
        <div className="mt-4 flex flex-wrap gap-2">
          {EJEMPLOS.map((e) => (
            <button key={e} onClick={() => alBuscar(e)} className="rounded-full border border-linea px-3 py-1 text-sm text-tinta-suave hover:border-sello hover:text-sello">{e}</button>
          ))}
        </div>
        {r && (
          <p className="mt-6 text-sm text-mudo">
            {t("{t} tesis ({j} jurisprudencias) del Semanario Judicial y {a} artículos de {l} leyes, con liga a la fuente oficial.", { t: r.tesis, j: r.jurisprudencias, a: r.articulos.toLocaleString(), l: r.leyes })}
          </p>
        )}
      </section>

      {r && (
        <div className="grid gap-10 border-t border-linea pt-8 md:grid-cols-2">
          <section>
            <h2 className="mb-2 font-titulo text-lg font-bold">{t("Tus búsquedas recientes")}</h2>
            {r.busquedas_recientes.length ? (
              <ul className="space-y-1">
                {r.busquedas_recientes.map((b) => (
                  <li key={b.id}>
                    <button onClick={() => alBuscar(b.consulta)} className="group flex w-full items-baseline justify-between gap-3 rounded px-2 py-1.5 text-left hover:bg-papel">
                      <span className="truncate">{b.consulta}</span>
                      <span className="shrink-0 text-sm text-mudo">{relativo(b.creado_en)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-mudo">{t("Aquí aparecerán para repetirlas con un toque.")}</p>}
          </section>
          <section>
            <h2 className="mb-2 font-titulo text-lg font-bold">{t("Colecciones")}</h2>
            {r.colecciones_recientes.length ? (
              <ul className="space-y-1">
                {r.colecciones_recientes.map((c) => (
                  <li key={c.id}>
                    <Link to={`/colecciones/${c.id}`} className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-papel">
                      <FolderOpen className="size-4 shrink-0 text-sello" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{c.nombre}</span>
                      <span className="shrink-0 text-sm text-mudo">{c.elementos_count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-mudo">{t("Guarda tesis por caso para tenerlas listas al escribir.")}</p>}
          </section>
          <section className="md:col-span-2">
            <h2 className="mb-2 font-titulo text-lg font-bold">{t("Publicadas recientemente")}</h2>
            <ul className="divide-y divide-linea border-y border-linea">
              {r.tesis_recientes.map((x) => (
                <li key={x.id}>
                  <button onClick={() => ir(`/tesis/${x.id}`)} className="block w-full py-3 text-left hover:bg-papel sm:px-2">
                    <span className="line-clamp-2 text-[15px] font-semibold uppercase leading-snug tracking-[0.01em]">{x.rubro}</span>
                    <span className="mt-0.5 block text-sm text-mudo">{x.clave} · {x.instancia}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

function Resultados({ q, p, setP }: { q: string; p: URLSearchParams; setP: ReturnType<typeof useSearchParams>[1] }) {
  const pagina = Number(p.get("pagina") ?? 1);
  const filtros = Object.fromEntries(FILTROS.map((k) => [k, p.get(k) ?? undefined]).filter(([, v]) => v)) as Record<string, string>;
  const { data, isLoading, isFetching, error } = useBusqueda(q, { ...filtros, pagina, limite: LIMITE });
  const [hojaFiltros, setHojaFiltros] = useState(false);
  const poner = (k: string, v: string | null) => {
    const n = new URLSearchParams(p);
    if (v) n.set(k, v);
    else n.delete(k);
    n.delete("pagina");
    setP(n);
  };
  const activos = FILTROS.filter((k) => p.get(k)).length;
  const paginas = data ? Math.max(1, Math.ceil(data.total / LIMITE)) : 1;
  const panel = <Filtros p={p} poner={poner} conteo={data?.por_fuente} />;

  return (
    <div>
      <div className="mb-5 max-w-3xl"><CajaBusqueda inicial={q} alBuscar={(x) => setP({ q: x, ...Object.fromEntries(FILTROS.flatMap((k) => (p.get(k) ? [[k, p.get(k)!]] : []))) })} /></div>
      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <aside className="hidden lg:block" aria-label={t("Filtros")}>{panel}</aside>
        <section aria-live="polite" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-mudo">
              {data ? t(data.total === 1 ? "1 resultado" : "{n} resultados", { n: data.total }) : " "}
              {isFetching && !isLoading && <span className="ml-2">{t("Actualizando…")}</span>}
            </p>
            <Boton tamano="sm" variante="secundario" className="lg:hidden" onClick={() => setHojaFiltros(true)}>
              <SlidersHorizontal /> {t("Filtros")}{activos ? ` (${activos})` : ""}
            </Boton>
          </div>
          {data?.fuentes_no_disponibles.length ? (
            <p className="mb-3 flex items-center gap-2 rounded bg-aviso-claro px-3 py-2 text-sm text-aviso">
              <AlertTriangle className="size-4" /> {t("No se pudo consultar: {f}. Mostramos el resto.", { f: data.fuentes_no_disponibles.map((x) => t(FUENTES[x as Fuente] ?? x)).join(", ") })}
            </p>
          ) : null}
          {isLoading ? <Cargando /> : error ? <Vacio titulo={t("No se pudo buscar")}>{t("Intenta de nuevo en un momento.")}</Vacio> : !data?.resultados.length ? (
            <Vacio titulo={t("Nada coincide con “{q}”", { q })}>{activos ? t("Quita algún filtro o describe el caso con otras palabras.") : t("Describe el caso con otras palabras o con un concepto más general.")}</Vacio>
          ) : (
            <>
              <ol className={cn("space-y-3", isFetching && "opacity-70")}>
                {data.resultados.map((r) => <Tarjeta key={`${r.fuente}-${r.id}`} r={r} />)}
              </ol>
              {paginas > 1 && (
                <nav className="mt-5 flex items-center justify-between" aria-label={t("Paginación")}>
                  <Boton variante="secundario" tamano="sm" disabled={pagina <= 1} onClick={() => { const n = new URLSearchParams(p); n.set("pagina", String(pagina - 1)); setP(n); window.scrollTo(0, 0); }}>{t("Anterior")}</Boton>
                  <span className="text-sm text-mudo">{t("Página {a} de {b}", { a: pagina, b: paginas })}</span>
                  <Boton variante="secundario" tamano="sm" disabled={pagina >= paginas} onClick={() => { const n = new URLSearchParams(p); n.set("pagina", String(pagina + 1)); setP(n); window.scrollTo(0, 0); }}>{t("Siguiente")}</Boton>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
      <Dialogo abierto={hojaFiltros} alCambiar={setHojaFiltros} titulo={t("Filtros")}>
        {panel}
        <Boton className="mt-5 w-full" onClick={() => setHojaFiltros(false)}>{t("Ver resultados")}</Boton>
      </Dialogo>
    </div>
  );
}

function Tarjeta({ r }: { r: Resultado }) {
  const interno = r.fuente === "tesis" ? `/tesis/${r.id}` : r.fuente === "articulo" ? `/articulos/${r.id}` : null;
  const claseTitulo = cn("block font-semibold leading-snug text-tinta", r.fuente === "tesis" ? "text-[15px] uppercase tracking-[0.01em]" : "text-[17px]");
  return (
    <li className="rounded-md border border-linea bg-papel p-4 sm:p-5">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ChipFuente f={r.fuente} />
        {r.etiquetas.slice(0, 3).map((e) => <span key={e} className="text-xs text-mudo">{e}</span>)}
        <span className="ml-auto"><Relevancia valor={r.relevancia} /></span>
      </div>
      {interno ? <Link to={interno} className={cn(claseTitulo, "hover:text-sello hover:underline")}>{r.titulo}</Link> : <span className={claseTitulo}>{r.titulo}</span>}
      <p className="mt-0.5 text-sm text-mudo">{r.subtitulo}</p>
      {r.resumen ? (
        <>
          <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-tinta-suave">{r.resumen}</p>
          <AvisoResumen origen={r.resumen_origen} />
        </>
      ) : (
        <p className="texto-legal mt-2 line-clamp-3 text-[15px] text-tinta-suave">{r.fragmento}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.cita && <BotonCopiar texto={r.cita} />}
        {r.fuente === "tesis" && <GuardarEnColeccion tesisId={r.id} />}
        {r.fuente === "articulo" && <GuardarEnColeccion articuloId={r.id} />}
        {interno && <Link to={interno} className="inline-flex h-8 items-center gap-1 px-2 text-sm font-semibold text-sello hover:underline">{t("Ver completo")} <ArrowRight className="size-3.5" /></Link>}
        {!interno && r.url && <a href={r.url} className="inline-flex h-8 items-center gap-1 px-2 text-sm font-semibold text-sello hover:underline">{t("Abrir en {s}", { s: t(r.fuente === "expediente" ? "Expedientes" : "Contratos") })} <ArrowRight className="size-3.5" /></a>}
        {!interno && !r.url && <span className="text-sm text-mudo">{t("Demo: en producción abre el sistema {s}.", { s: t(r.fuente === "expediente" ? "Expedientes" : "Contratos") })}</span>}
        {r.url && interno && <EnlaceFuente url={r.url} className="ml-auto" />}
      </div>
    </li>
  );
}

function Filtros({ p, poner, conteo }: { p: URLSearchParams; poner: (k: string, v: string | null) => void; conteo?: Record<Fuente, number> }) {
  const elegidas = (p.get("fuentes") ?? "").split(",").filter(Boolean) as Fuente[];
  const todas = Object.keys(FUENTES) as Fuente[];
  const marcadas = elegidas.length ? elegidas : todas;
  const alternar = (f: Fuente) => {
    const n = marcadas.includes(f) ? marcadas.filter((x) => x !== f) : [...marcadas, f];
    poner("fuentes", n.length === todas.length || !n.length ? null : n.join(","));
  };
  const soloLeyes = marcadas.length === 1 && marcadas[0] === "articulo";
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-tinta-suave">{t("Fuentes")}</legend>
        <div className="space-y-1.5">
          {todas.map((f) => (
            <label key={f} className="flex cursor-pointer items-center gap-2.5 text-[15px]">
              <input type="checkbox" className="size-4 accent-sello" checked={marcadas.includes(f)} onChange={() => alternar(f)} />
              <span className="flex-1">{t(FUENTES[f])}</span>
              {conteo && <span className="text-sm tabular-nums text-mudo">{conteo[f] ?? 0}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <Filtro etiqueta={t("Materia")} valor={p.get("materia")} alCambiar={(v) => poner("materia", v)} opciones={MATERIAS} />
      {!soloLeyes && (
        <>
          <Filtro etiqueta={t("Instancia")} valor={p.get("instancia")} alCambiar={(v) => poner("instancia", v)} opciones={INSTANCIAS} />
          <Filtro etiqueta={t("Época")} valor={p.get("epoca")} alCambiar={(v) => poner("epoca", v)} opciones={Object.fromEntries(EPOCAS.map((e) => [e, e]))} />
          <Filtro etiqueta={t("Tipo")} valor={p.get("tipo")} alCambiar={(v) => poner("tipo", v)} opciones={{ jurisprudencia: "Jurisprudencia", aislada: "Tesis aislada" }} />
          <Filtro etiqueta={t("Año")} valor={p.get("anio")} alCambiar={(v) => poner("anio", v)} opciones={Object.fromEntries(["2026", "2025", "2024", "2023", "2022", "2021"].map((a) => [a, a]))} />
        </>
      )}
      <Filtro etiqueta={t("Ley")} valor={p.get("ley")} alCambiar={(v) => poner("ley", v)}
        opciones={{ CPEUM: "Constitución", CNPP: "Código Nacional de Procedimientos Penales", CPF: "Código Penal Federal", CPCHIH: "Código Penal de Chihuahua" }} />
      <p className="text-xs text-mudo">{t("Con filtros jurídicos se buscan solo tesis y leyes.")}</p>
    </div>
  );
}

function Filtro({ etiqueta, valor, alCambiar, opciones }: { etiqueta: string; valor: string | null; alCambiar: (v: string | null) => void; opciones: Record<string, string> }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-tinta-suave">{etiqueta}</span>
      <Selector value={valor ?? ""} onChange={(e) => alCambiar(e.target.value || null)}>
        <option value="">{t("Todas")}</option>
        {Object.entries(opciones).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
      </Selector>
    </label>
  );
}
