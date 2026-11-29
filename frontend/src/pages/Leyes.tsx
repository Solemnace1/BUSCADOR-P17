import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "@/api";
import type { Articulo, Ley } from "@/api/tipos";
import { EnlaceFuente } from "@/components/busqueda";
import { Cargando, Encabezado, Entrada, Hoja, Vacio } from "@/components/ui/basicos";
import { fecha } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { normalizar } from "@/demo/analizador";

export function Leyes() {
  const { data, isLoading } = useQuery({ queryKey: ["leyes"], queryFn: () => api.get<Ley[]>("/leyes") });
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={t("Leyes")} detalle={t("Texto vigente, artículo por artículo, tomado de la publicación oficial.")} />
      {isLoading ? <Cargando /> : !data?.length ? <Vacio titulo={t("Aún no hay leyes cargadas")} /> : (
        <Hoja className="divide-y divide-linea">
          {data.map((l) => (
            <div key={l.ley} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <Link to={`/leyes/${l.ley}`} className="min-w-0 flex-1 hover:text-sello">
                <span className="block font-semibold">{l.ley_nombre}</span>
                <span className="block text-sm text-mudo">
                  {t(l.ambito === "chihuahua" ? "Chihuahua" : "Federal")} · {t("{n} artículos", { n: l.articulos })}
                  {l.ultima_reforma && <> · {t("última reforma {f}", { f: fecha(l.ultima_reforma) })}</>}
                </span>
              </Link>
              <EnlaceFuente url={l.fuente_url} />
            </div>
          ))}
        </Hoja>
      )}
    </div>
  );
}

export function Ley() {
  const { ley = "" } = useParams();
  const [filtro, setFiltro] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["ley", ley], queryFn: () => api.get<Articulo[]>(`/leyes/${ley}`) });
  const lista = useMemo(() => {
    const f = normalizar(filtro);
    if (!f) return data ?? [];
    return (data ?? []).filter((a) => a.numero.toLowerCase() === f || normalizar(`${a.ubicacion ?? ""} ${a.texto}`).includes(f));
  }, [data, filtro]);
  if (isLoading) return <Cargando />;
  if (!data?.length) return <Vacio titulo={t("No encontramos esa ley")} accion={<Link to="/leyes" className="font-semibold text-sello hover:underline">{t("Ver leyes")}</Link>} />;
  let ubicacionPrevia: string | null = null;
  return (
    <div className="max-w-3xl">
      <Link to="/leyes" className="text-sm font-semibold text-mudo hover:text-tinta">← {t("Leyes")}</Link>
      <Encabezado titulo={data[0].ley_nombre} detalle={t("{n} artículos", { n: data.length })}>
        <EnlaceFuente url={data[0].fuente_url} />
      </Encabezado>
      <Entrada className="mb-4" placeholder={t("Número de artículo o palabra")} value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label={t("Filtrar artículos")} />
      <ol className="space-y-1">
        {lista.slice(0, 300).map((a) => {
          const encabezado = a.ubicacion && a.ubicacion !== ubicacionPrevia && !filtro ? a.ubicacion : null;
          ubicacionPrevia = a.ubicacion;
          return (
            <li key={a.id}>
              {encabezado && <p className="mb-1 mt-5 text-xs font-semibold text-mudo">{encabezado}</p>}
              <Link to={`/articulos/${a.id}`} className="flex gap-3 rounded px-2 py-2 hover:bg-papel">
                <span className="w-16 shrink-0 font-semibold tabular-nums text-sello">{t("Art. {n}", { n: a.numero })}</span>
                <span className="line-clamp-2 text-[15px] text-tinta-suave">{a.texto.replace(/\n/g, " ")}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      {lista.length > 300 && <p className="mt-3 text-sm text-mudo">{t("Mostrando 300 de {n}. Escribe para filtrar.", { n: lista.length })}</p>}
    </div>
  );
}
