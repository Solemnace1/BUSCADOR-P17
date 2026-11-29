import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { Alerta, ColeccionDetalle, ColeccionResumen, RespuestaBusqueda, Resumen, Usuario } from "@/api/tipos";
import { t } from "@/lib/idioma";

export const useResumen = () => useQuery({ queryKey: ["resumen"], queryFn: () => api.get<Resumen>("/dashboard/resumen") });

export const useBusqueda = (q: string, filtros: Record<string, string | number | undefined>) =>
  useQuery({
    queryKey: ["buscar", q, filtros],
    queryFn: () => api.get<RespuestaBusqueda>("/buscar", { q, ...filtros }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

export const useColecciones = () => useQuery({ queryKey: ["colecciones"], queryFn: () => api.get<ColeccionResumen[]>("/colecciones") });
export const useColeccion = (id: string) => useQuery({ queryKey: ["coleccion", id], queryFn: () => api.get<ColeccionDetalle>(`/colecciones/${id}`) });
export const useAlertas = () => useQuery({ queryKey: ["alertas"], queryFn: () => api.get<Alerta[]>("/alertas") });
export const useUsuarios = (activo = true) => useQuery({ queryKey: ["usuarios"], queryFn: () => api.get<Usuario[]>("/usuarios"), enabled: activo });

export function useAccion<V, R = unknown>(fn: (v: V) => Promise<R>, ok?: string | ((r: R) => string)) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      for (const k of ["resumen", "colecciones", "coleccion", "alertas", "avisos", "usuarios", "tesis", "articulo", "historial"]) qc.invalidateQueries({ queryKey: [k] });
      if (ok) toast.success(t(typeof ok === "function" ? ok(r) : ok));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("Ocurrió un error inesperado.")),
  });
}
