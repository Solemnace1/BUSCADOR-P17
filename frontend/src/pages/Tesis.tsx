import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "@/api";
import type { ArticuloDetalle, Relacionada, TesisDetalle } from "@/api/tipos";
import { AvisoResumen, BotonCopiar, ChipFuente, EnlaceFuente, GuardarEnColeccion, Relevancia } from "@/components/busqueda";
import { Boton, Cargando, Etiqueta, Hoja, Vacio } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { useAccion } from "@/lib/consultas";
import { fecha } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { useSesion } from "@/lib/sesion";
import { MATERIAS } from "@/lib/textos";
import { cn } from "@/lib/utils";

const Atras = () => {
  const ir = useNavigate();
  return (
    <button onClick={() => (window.history.length > 1 ? ir(-1) : ir("/"))} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-mudo hover:text-tinta">
      <ChevronLeft className="size-4" /> {t("Volver")}
    </button>
  );
};

export function Tesis() {
  const { id = "" } = useParams();
  const { puede } = useSesion();
  const ir = useNavigate();
  const [formato, setFormato] = useState<"escrito" | "ficha">("escrito");
  const [retirar, setRetirar] = useState(false);
  const { data: x, isLoading, error } = useQuery({ queryKey: ["tesis", id], queryFn: () => api.get<TesisDetalle>(`/tesis/${id}`) });
  const rel = useQuery({ queryKey: ["relacionadas", id], queryFn: () => api.get<Relacionada[]>(`/tesis/${id}/relacionadas`), enabled: !!x });
  const eliminar = useAccion(() => api.delete(`/tesis/${id}`), "Tesis retirada del corpus.");
  if (isLoading) return <Cargando />;
  if (error || !x) return <Vacio titulo={t("No encontramos esa tesis")} accion={<Link to="/" className="font-semibold text-sello hover:underline">{t("Ir al buscador")}</Link>}>{t("Puede que la hayan retirado del corpus.")}</Vacio>;
  const cita = formato === "escrito" ? x.cita_escrito : x.cita_ficha;

  return (
    <div className="grid gap-10 xl:grid-cols-[1fr_300px]">
      <article className="min-w-0 max-w-3xl">
        <Atras />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ChipFuente f="tesis" />
          <Etiqueta tono={x.tipo === "jurisprudencia" ? "sello" : "neutro"}>{t(x.tipo === "jurisprudencia" ? "Jurisprudencia" : "Tesis aislada")}</Etiqueta>
          {x.materias.map((m) => <Etiqueta key={m}>{t(MATERIAS[m] ?? m)}</Etiqueta>)}
        </div>
        <h1 className="font-titulo text-[21px] font-bold uppercase leading-snug tracking-[0.005em] sm:text-[25px]">{x.rubro}</h1>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <Dato e={t("Registro digital")} v={String(x.registro)} />
          <Dato e={t("Tesis")} v={x.clave} />
          <Dato e={t("Instancia")} v={x.instancia} />
          <Dato e={t("Época")} v={x.epoca} />
          {x.fecha_publicacion && <Dato e={t("Publicada")} v={fecha(x.fecha_publicacion)} />}
          <Dato e={t("Fuente")} v={x.fuente} className="col-span-2 sm:col-span-3" />
        </dl>

        <section className="mt-6 rounded-md border-l-4 border-sello bg-sello-claro/50 px-4 py-3">
          <h2 className="mb-1 text-sm font-semibold text-sello-hondo">{t("Resumen")}</h2>
          <p className="text-[16px] leading-relaxed">{x.resumen}</p>
          <AvisoResumen origen={x.resumen_origen} />
        </section>

        <section className="mt-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-titulo text-lg font-bold">{t("Cita")}</h2>
            <div className="inline-flex rounded border border-linea p-0.5 text-sm" role="tablist">
              {(["escrito", "ficha"] as const).map((f) => (
                <button key={f} role="tab" aria-selected={formato === f} onClick={() => setFormato(f)}
                  className={cn("rounded px-3 py-1 font-semibold", formato === f ? "bg-sello text-white" : "text-tinta-suave hover:bg-papel")}>
                  {t(f === "escrito" ? "Para escrito" : "Ficha")}
                </button>
              ))}
            </div>
          </div>
          <pre className="whitespace-pre-wrap rounded-md border border-linea bg-papel p-4 font-sans text-[15px] leading-relaxed">{cita}</pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <BotonCopiar texto={cita} tamano="md" variante="primario" />
            <GuardarEnColeccion tesisId={x.id} en={x.colecciones} tamano="md" />
            <span className="ml-auto self-center"><EnlaceFuente url={x.fuente_url} /></span>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="mb-2 font-titulo text-lg font-bold">{t("Texto")}</h2>
          <div className="texto-legal space-y-3 text-[17px] leading-[1.7]">
            {x.texto.split("\n").map((p, i) => <p key={i}>{resaltarApartado(p)}</p>)}
          </div>
        </section>
        {x.precedentes && (
          <section className="mt-8">
            <h2 className="mb-2 font-titulo text-lg font-bold">{t("Precedentes")}</h2>
            <div className="space-y-2 text-[15px] text-tinta-suave">{x.precedentes.split("\n").map((p, i) => <p key={i}>{p}</p>)}</div>
          </section>
        )}
        <p className="mt-8 border-t border-linea pt-4 text-sm text-mudo">
          {t("Información pública del Semanario Judicial de la Federación. Verifica siempre con la fuente oficial antes de citar.")}
        </p>
        {puede("tesis:eliminar") && (
          <Boton variante="fantasma" tamano="sm" className="mt-2" onClick={() => setRetirar(true)}><Trash2 /> {t("Retirar del corpus")}</Boton>
        )}
        <Dialogo abierto={retirar} alCambiar={setRetirar} titulo={t("¿Retirar esta tesis del corpus?")} descripcion={t("Deja de salir en búsquedas y alertas. La bitácora conserva el registro.")}>
          <div className="flex justify-end gap-2">
            <Boton variante="secundario" onClick={() => setRetirar(false)}>{t("Cancelar")}</Boton>
            <Boton variante="peligro" cargando={eliminar.isPending} onClick={() => eliminar.mutateAsync(undefined).then(() => ir("/"))}>{t("Retirar")}</Boton>
          </div>
        </Dialogo>
      </article>

      <aside className="xl:border-l xl:border-linea xl:pl-8">
        <h2 className="mb-2 font-titulo text-lg font-bold">{t("Tesis relacionadas")}</h2>
        {rel.isLoading ? <Cargando /> : (
          <ul className="space-y-4">
            {rel.data?.map((r) => (
              <li key={r.tesis.id}>
                <Link to={`/tesis/${r.tesis.id}`} className="block hover:text-sello">
                  <span className="line-clamp-3 text-[14px] font-semibold uppercase leading-snug">{r.tesis.rubro}</span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs text-mudo">{r.tesis.clave} <Relevancia valor={r.relevancia} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

/** "Hechos:", "Criterio jurídico:" y "Justificación:" en negritas, como en el Semanario. */
function resaltarApartado(p: string) {
  const m = /^(Hechos|Criterio jurídico|Justificación):\s*/.exec(p);
  if (!m) return p;
  return (<><strong className="font-semibold">{m[1]}:</strong> {p.slice(m[0].length)}</>);
}

const Dato = ({ e, v, className }: { e: string; v: string; className?: string }) => (
  <div className={className}>
    <dt className="text-mudo">{e}</dt>
    <dd className="font-semibold">{v}</dd>
  </div>
);

export function ArticuloPagina() {
  const { id = "" } = useParams();
  const { data: a, isLoading, error } = useQuery({ queryKey: ["articulo", id], queryFn: () => api.get<ArticuloDetalle>(`/articulos/${id}`) });
  if (isLoading) return <Cargando />;
  if (error || !a) return <Vacio titulo={t("No encontramos ese artículo")} accion={<Link to="/leyes" className="font-semibold text-sello hover:underline">{t("Ver leyes")}</Link>} />;
  const [epigrafe, ...resto] = a.texto.split("\n");
  const conEpigrafe = epigrafe.length < 140 && !/[.:;]$/.test(epigrafe) && resto.length > 0;
  return (
    <article className="max-w-3xl">
      <Atras />
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ChipFuente f="articulo" />
        <Etiqueta>{a.ley}</Etiqueta>
        <Etiqueta>{t(a.ambito === "chihuahua" ? "Chihuahua" : "Federal")}</Etiqueta>
      </div>
      <h1 className="font-titulo text-[26px] font-bold leading-tight sm:text-[32px]">{t("Artículo {n}", { n: a.numero })}{conEpigrafe && <span className="font-normal text-tinta-suave"> · {epigrafe}</span>}</h1>
      <p className="mt-1 text-tinta-suave"><Link to={`/leyes/${a.ley}`} className="hover:text-sello hover:underline">{a.ley_nombre}</Link></p>
      {a.ubicacion && <p className="mt-1 text-sm text-mudo">{a.ubicacion}</p>}
      <Hoja className="mt-6 p-5 sm:p-6">
        <div className="texto-legal space-y-3 text-[17px] leading-[1.7]">
          {(conEpigrafe ? resto : a.texto.split("\n")).map((p, i) => <p key={i} className={/^([IVXL]+\.|[a-z]\)|[A-Z]\.)\s/.test(p) ? "pl-5" : ""}>{p}</p>)}
        </div>
      </Hoja>
      <section className="mt-6">
        <h2 className="mb-2 font-titulo text-lg font-bold">{t("Cita")}</h2>
        <p className="rounded-md border border-linea bg-papel p-4 text-[15px]">{a.cita}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <BotonCopiar texto={a.cita} tamano="md" variante="primario" />
          <BotonCopiar texto={`${a.cita}\n\n${a.texto}`} etiqueta="Copiar con texto" tamano="md" />
          <GuardarEnColeccion articuloId={a.id} en={a.colecciones} tamano="md" />
          <span className="ml-auto"><EnlaceFuente url={a.fuente_url} /></span>
        </div>
        {a.ultima_reforma && <p className="mt-3 text-sm text-mudo">{t("Texto vigente a la última reforma del {f}. Las notas de reforma del texto oficial se omiten.", { f: fecha(a.ultima_reforma) })}</p>}
      </section>
      <nav className="mt-8 flex justify-between border-t border-linea pt-4" aria-label={t("Artículos de la misma ley")}>
        {a.anterior ? <Link to={`/articulos/${a.anterior}`} className="inline-flex items-center gap-1 font-semibold text-sello hover:underline"><ChevronLeft className="size-4" /> {t("Anterior")}</Link> : <span />}
        {a.siguiente ? <Link to={`/articulos/${a.siguiente}`} className="inline-flex items-center gap-1 font-semibold text-sello hover:underline">{t("Siguiente")} <ChevronRight className="size-4" /></Link> : <span />}
      </nav>
    </article>
  );
}
