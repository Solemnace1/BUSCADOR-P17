import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api";
import type { BusquedaGuardada, Pagina } from "@/api/tipos";
import { Boton, Cargando, Encabezado, Vacio } from "@/components/ui/basicos";
import { useAccion } from "@/lib/consultas";
import { fechaHora } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { FUENTES, INSTANCIAS, MATERIAS } from "@/lib/textos";

export function Historial() {
  const ir = useNavigate();
  const { data, isLoading, refetch } = useQuery({ queryKey: ["historial"], queryFn: () => api.get<Pagina<BusquedaGuardada>>("/historial", { limite: 100 }) });
  const borrar = useAccion((id: string | undefined) => api.delete(`/historial${id ? `?busqueda_id=${id}` : ""}`));
  const repetir = (b: BusquedaGuardada) => ir(`/?${new URLSearchParams({ q: b.consulta, ...Object.fromEntries(Object.entries(b.filtros).map(([k, v]) => [k, String(v)])) })}`);
  const etiquetas = (f: Record<string, unknown>) =>
    Object.entries(f).map(([k, v]) => {
      const s = String(v);
      if (k === "materia") return t(MATERIAS[s] ?? s);
      if (k === "instancia") return t(INSTANCIAS[s] ?? s);
      if (k === "fuentes") return s.split(",").map((x) => t(FUENTES[x as keyof typeof FUENTES] ?? x)).join(", ");
      return s;
    });
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={t("Historial")} detalle={t("Tus búsquedas, para repetir una sin escribirla. Solo tú las ves.")}>
        {!!data?.total && <Boton variante="secundario" onClick={() => borrar.mutateAsync(undefined).then(() => refetch())}>{t("Borrar todo")}</Boton>}
      </Encabezado>
      {isLoading ? <Cargando /> : !data?.elementos.length ? <Vacio titulo={t("Sin búsquedas todavía")} /> : (
        <ul className="divide-y divide-linea border-y border-linea">
          {data.elementos.map((b) => (
            <li key={b.id} className="flex items-center gap-2">
              <button onClick={() => repetir(b)} className="min-w-0 flex-1 py-3 text-left hover:text-sello sm:px-2">
                <span className="block truncate font-semibold">{b.consulta}</span>
                <span className="block text-sm text-mudo">
                  {fechaHora(b.creado_en)} · {t(b.resultados_count === 1 ? "1 resultado" : "{n} resultados", { n: b.resultados_count })}
                  {etiquetas(b.filtros).map((e) => <span key={e}> · {e}</span>)}
                </span>
              </button>
              <button onClick={() => borrar.mutateAsync(b.id).then(() => refetch())} className="rounded p-2 text-mudo hover:bg-papel hover:text-tinta" aria-label={t("Quitar del historial")}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
