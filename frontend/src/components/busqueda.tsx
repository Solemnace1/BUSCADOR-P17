import { useQuery } from "@tanstack/react-query";
import { BookmarkPlus, Check, Copy, ExternalLink, FileText, Gavel, History, Loader2, Plus, Scale, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { ColeccionResumen, Fuente, Sugerencia } from "@/api/tipos";
import { Boton, Campo, Entrada } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { useAccion, useColecciones } from "@/lib/consultas";
import { t } from "@/lib/idioma";
import { FUENTE_CORTA } from "@/lib/textos";
import { cn } from "@/lib/utils";

export const ICONO_FUENTE: Record<Fuente, typeof Gavel> = { tesis: Gavel, articulo: Scale, expediente: FileText, contrato: FileText };
export const COLOR_FUENTE: Record<Fuente, string> = {
  tesis: "bg-sello-claro text-sello-hondo",
  articulo: "bg-hecho-claro text-hecho",
  expediente: "bg-aviso-claro text-aviso",
  contrato: "bg-[#F1ECFA] text-[#5B3E96]",
};

export function ChipFuente({ f, className }: { f: Fuente; className?: string }) {
  const I = ICONO_FUENTE[f];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold", COLOR_FUENTE[f], className)}>
      <I className="size-3" aria-hidden /> {t(FUENTE_CORTA[f])}
    </span>
  );
}

/** Barra de relevancia: el ancho y el color dicen cuánto coincide con lo que buscaste. */
export function Relevancia({ valor }: { valor: number }) {
  const color = valor >= 75 ? "bg-sello" : valor >= 50 ? "bg-sello/60" : "bg-sello/30";
  return (
    <span className="inline-flex items-center gap-2 text-xs text-mudo" title={t("Relevancia")}>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-linea" aria-hidden>
        <span className={cn("block h-full rounded-full", color)} style={{ width: `${valor}%` }} />
      </span>
      <span className="tabular-nums">{valor}%</span>
      <span className="sr-only">{t("de relevancia")}</span>
    </span>
  );
}

export function BotonCopiar({ texto, etiqueta = "Copiar cita", className, tamano = "sm", variante = "secundario" }: {
  texto: string;
  etiqueta?: string;
  className?: string;
  tamano?: "sm" | "md";
  variante?: "secundario" | "fantasma" | "primario";
}) {
  const [hecho, setHecho] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const area = document.createElement("textarea");
      area.value = texto;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setHecho(true);
    toast.success(t("Cita copiada. Pégala en tu escrito."));
    setTimeout(() => setHecho(false), 1800);
  }
  return (
    <Boton tamano={tamano} variante={variante} className={className} onClick={copiar}>
      {hecho ? <Check /> : <Copy />} {t(hecho ? "Copiada" : etiqueta)}
    </Boton>
  );
}

export function EnlaceFuente({ url, className }: { url: string; className?: string }) {
  const sjf = url.includes("scjn.gob.mx");
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1 text-sm font-semibold text-sello hover:underline", className)}>
      <ExternalLink className="size-3.5" aria-hidden /> {t(sjf ? "Ver en el Semanario Judicial" : "Ver texto oficial")}
    </a>
  );
}

/** Caja de búsqueda grande con sugerencias mientras escribes (tus búsquedas, artículos y rubros). */
export function CajaBusqueda({ inicial = "", grande = false, alBuscar, autoFocus }: {
  inicial?: string;
  grande?: boolean;
  alBuscar: (q: string) => void;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState(inicial);
  const [abierta, setAbierta] = useState(false);
  const [activa, setActiva] = useState(-1);
  const [debounced, setDebounced] = useState("");
  const ir = useNavigate();
  const lista = useId();
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => setQ(inicial), [inicial]);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 160);
    return () => clearTimeout(id);
  }, [q]);
  const sug = useQuery({
    queryKey: ["sugerencias", debounced],
    queryFn: () => api.get<Sugerencia[]>("/sugerencias", { q: debounced }),
    enabled: abierta && debounced.length >= 2,
    staleTime: 30_000,
  });
  const opciones = abierta && debounced.length >= 2 ? (sug.data ?? []) : [];
  useEffect(() => setActiva(-1), [debounced]);
  useEffect(() => {
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierta(false);
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  function elegir(s: Sugerencia) {
    setAbierta(false);
    if (s.tipo === "tesis" && s.id) ir(`/tesis/${s.id}`);
    else if (s.tipo === "articulo" && s.id) ir(`/articulos/${s.id}`);
    else {
      setQ(s.texto);
      alBuscar(s.texto);
    }
  }
  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (activa >= 0 && opciones[activa]) return elegir(opciones[activa]);
    if (q.trim().length >= 2) {
      setAbierta(false);
      alBuscar(q.trim());
    }
  }
  const Icono = { historial: History, tesis: Gavel, articulo: Scale };
  return (
    <div ref={caja} className="relative">
      <form role="search" onSubmit={enviar}>
        <label className="relative block">
          <span className="sr-only">{t("Buscar")}</span>
          <Search className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-mudo", grande ? "left-5 size-6" : "left-4 size-5")} aria-hidden />
          <input
            value={q}
            autoFocus={autoFocus}
            onChange={(e) => { setQ(e.target.value); setAbierta(true); }}
            onFocus={() => setAbierta(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActiva((a) => Math.min(opciones.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActiva((a) => Math.max(-1, a - 1)); }
              if (e.key === "Escape") setAbierta(false);
            }}
            role="combobox"
            aria-expanded={opciones.length > 0}
            aria-controls={lista}
            aria-activedescendant={activa >= 0 ? `${lista}-${activa}` : undefined}
            aria-autocomplete="list"
            enterKeyHint="search"
            placeholder={t("Describe tu caso o escribe un artículo, un rubro o un número de registro")}
            className={cn(
              "w-full rounded-lg border border-linea bg-superficie text-tinta shadow-[0_1px_0_rgba(30,58,95,0.06)] placeholder:text-mudo/80 focus-visible:border-sello focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sello/15",
              grande ? "h-16 pl-14 pr-14 text-[18px]" : "h-12 pl-12 pr-12 text-[16px]",
            )}
          />
          {q && (
            <button type="button" onClick={() => { setQ(""); setAbierta(false); }} className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1.5 text-mudo hover:bg-papel hover:text-tinta" aria-label={t("Borrar")}>
              <X className="size-4" />
            </button>
          )}
        </label>
      </form>
      {opciones.length > 0 && (
        <ul id={lista} role="listbox" className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-lg border border-linea bg-superficie py-1 shadow-lg">
          {opciones.map((s, i) => {
            const I = Icono[s.tipo];
            return (
              <li key={`${s.tipo}-${s.texto}`} id={`${lista}-${i}`} role="option" aria-selected={activa === i}
                onMouseDown={(e) => { e.preventDefault(); elegir(s); }}
                onMouseEnter={() => setActiva(i)}
                className={cn("flex cursor-pointer items-start gap-3 px-4 py-2.5 text-[15px]", activa === i && "bg-papel")}>
                <I className="mt-0.5 size-4 shrink-0 text-mudo" aria-hidden />
                <span className={cn("line-clamp-2", s.tipo === "tesis" && "text-[14px] uppercase tracking-[0.01em]")}>{s.texto}</span>
              </li>
            );
          })}
        </ul>
      )}
      {sug.isFetching && abierta && <Loader2 className="absolute right-12 top-1/2 size-4 -translate-y-1/2 animate-spin text-mudo" aria-hidden />}
    </div>
  );
}

/** Guardar una tesis o artículo en una colección (o crear una en el momento). */
export function GuardarEnColeccion({ tesisId, articuloId, en = [], tamano = "sm", variante = "secundario" }: {
  tesisId?: string;
  articuloId?: string;
  en?: string[];
  tamano?: "sm" | "md";
  variante?: "secundario" | "fantasma" | "primario";
}) {
  const [abierto, setAbierto] = useState(false);
  const [nueva, setNueva] = useState("");
  const [expediente, setExpediente] = useState("");
  const { data: cols } = useColecciones();
  const agregar = useAccion(
    (c: ColeccionResumen) => api.post(`/colecciones/${c.id}/tesis`, tesisId ? { tesis_id: tesisId } : { articulo_id: articuloId }),
    "Guardado en la colección.",
  );
  const crear = useAccion(async () => {
    const c = await api.post<ColeccionResumen>("/colecciones", { nombre: nueva.trim(), expediente: expediente.trim() || null });
    await api.post(`/colecciones/${c.id}/tesis`, tesisId ? { tesis_id: tesisId } : { articulo_id: articuloId });
    return c;
  }, "Colección creada y guardado.");
  const guardadas = new Set(en);
  return (
    <>
      <Boton tamano={tamano} variante={variante} onClick={() => setAbierto(true)}>
        {guardadas.size ? <Check /> : <BookmarkPlus />} {t(guardadas.size ? "Guardada" : "Guardar")}
      </Boton>
      <Dialogo abierto={abierto} alCambiar={setAbierto} titulo={t("Guardar en una colección")} descripcion={t("Arma una carpeta por caso para tenerla lista al escribir.")}>
        <ul className="-mx-2 max-h-72 space-y-0.5 overflow-y-auto">
          {cols?.map((c) => {
            const ya = guardadas.has(c.id);
            return (
              <li key={c.id}>
                <button disabled={ya || agregar.isPending} onClick={() => agregar.mutateAsync(c).then(() => setAbierto(false)).catch(() => {})}
                  className="flex w-full items-center justify-between gap-3 rounded px-3 py-2.5 text-left hover:bg-papel disabled:cursor-default disabled:hover:bg-transparent">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.nombre}</span>
                    <span className="block text-sm text-mudo">{c.expediente ? `${c.expediente} · ` : ""}{t(c.elementos_count === 1 ? "1 elemento" : "{n} elementos", { n: c.elementos_count })}</span>
                  </span>
                  {ya ? <span className="flex items-center gap-1 text-sm font-semibold text-hecho"><Check className="size-4" /> {t("Ya está")}</span> : <Plus className="size-4 text-mudo" />}
                </button>
              </li>
            );
          })}
        </ul>
        <form className="mt-4 space-y-3 border-t border-linea pt-4" onSubmit={(e) => { e.preventDefault(); crear.mutateAsync(undefined).then(() => { setNueva(""); setExpediente(""); setAbierto(false); }).catch(() => {}); }}>
          <p className="font-semibold">{t("Nueva colección")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta={t("Nombre")} htmlFor="cn"><Entrada id="cn" required value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder={t("Amparo contra la prisión preventiva")} /></Campo>
            <Campo etiqueta={t("Expediente")} htmlFor="ce" opcional><Entrada id="ce" value={expediente} onChange={(e) => setExpediente(e.target.value)} placeholder="CP-1284/2026" /></Campo>
          </div>
          <Boton type="submit" disabled={!nueva.trim()} cargando={crear.isPending}>{t("Crear y guardar")}</Boton>
        </form>
      </Dialogo>
    </>
  );
}

export const AvisoResumen = ({ origen }: { origen: string | null }) => (
  <span className="inline-flex items-center gap-1 text-xs text-mudo">
    {t(origen === "ia" ? "Resumen generado por IA, verificar con el texto original" : "Extracto del texto oficial")}
  </span>
);

export function errorTexto(e: unknown) {
  return e instanceof ApiError ? e.message : t("Ocurrió un error inesperado.");
}
