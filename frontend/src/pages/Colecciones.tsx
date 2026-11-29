import { FileDown, FolderOpen, Gavel, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { ColeccionResumen, Elemento } from "@/api/tipos";
import { BotonCopiar, EnlaceFuente } from "@/components/busqueda";
import { AreaTexto, Boton, Campo, Cargando, Encabezado, Entrada, Vacio } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { citaArticulo } from "@/demo/motor";
import { useAccion, useColeccion, useColecciones } from "@/lib/consultas";
import { relativo } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { useSesion } from "@/lib/sesion";

export function Colecciones() {
  const { data, isLoading } = useColecciones();
  const [nueva, setNueva] = useState(false);
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={t("Colecciones")} detalle={t("Carpetas por caso con las tesis y artículos que vas a citar.")}>
        <Boton onClick={() => setNueva(true)}><Plus /> {t("Nueva colección")}</Boton>
      </Encabezado>
      {isLoading ? <Cargando /> : !data?.length ? (
        <Vacio titulo={t("Aún no tienes colecciones")} accion={<Boton variante="secundario" onClick={() => setNueva(true)}>{t("Crear la primera")}</Boton>}>
          {t("Desde cualquier resultado, toca “Guardar” para empezar una.")}
        </Vacio>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.map((c) => (
            <li key={c.id}>
              <Link to={`/colecciones/${c.id}`} className="block h-full rounded-md border border-linea bg-papel p-4 hover:border-sello/40">
                <span className="flex items-start gap-3">
                  <FolderOpen className="mt-0.5 size-5 shrink-0 text-sello" aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-semibold">{c.nombre}</span>
                    {c.expediente && <span className="block text-sm text-tinta-suave">{t("Expediente {e}", { e: c.expediente })}</span>}
                    <span className="mt-1 block text-sm text-mudo">
                      {t(c.elementos_count === 1 ? "1 elemento" : "{n} elementos", { n: c.elementos_count })} · {t("actualizada {f}", { f: relativo(c.actualizado_en) })}
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nueva && <EditarColeccion cerrar={() => setNueva(false)} />}
    </div>
  );
}

function EditarColeccion({ c, cerrar }: { c?: ColeccionResumen; cerrar: () => void }) {
  const ir = useNavigate();
  const [v, setV] = useState({ nombre: c?.nombre ?? "", expediente: c?.expediente ?? "", descripcion: c?.descripcion ?? "" });
  const guardar = useAccion(
    () => (c ? api.put<ColeccionResumen>(`/colecciones/${c.id}`, { ...v, version: c.version }) : api.post<ColeccionResumen>("/colecciones", v)),
    c ? "Colección guardada." : "Colección creada.",
  );
  return (
    <Dialogo abierto alCambiar={(x) => !x && cerrar()} titulo={t(c ? "Editar colección" : "Nueva colección")}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); guardar.mutateAsync(undefined).then((r) => { cerrar(); if (!c) ir(`/colecciones/${r.id}`); }).catch(() => {}); }}>
        <Campo etiqueta={t("Nombre")} htmlFor="n"><Entrada id="n" required value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} placeholder={t("Amparo contra la prisión preventiva")} /></Campo>
        <Campo etiqueta={t("Expediente o causa")} htmlFor="x" opcional><Entrada id="x" value={v.expediente} onChange={(e) => setV({ ...v, expediente: e.target.value })} placeholder="CP-1284/2026" /></Campo>
        <Campo etiqueta={t("Descripción")} htmlFor="d" opcional><AreaTexto id="d" rows={2} value={v.descripcion} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></Campo>
        <div className="flex justify-end gap-2"><Boton type="button" variante="secundario" onClick={cerrar}>{t("Cancelar")}</Boton><Boton type="submit" cargando={guardar.isPending}>{t("Guardar")}</Boton></div>
      </form>
    </Dialogo>
  );
}

export function Coleccion() {
  const { id = "" } = useParams();
  const ir = useNavigate();
  const { puede } = useSesion();
  const { data: c, isLoading, error } = useColeccion(id);
  const [editar, setEditar] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const [exportando, setExportando] = useState(false);
  const eliminar = useAccion(() => api.delete(`/colecciones/${id}`), "Colección eliminada.");
  if (isLoading) return <Cargando />;
  if (error || !c) return <Vacio titulo={t("No encontramos esa colección")} accion={<Link to="/colecciones" className="font-semibold text-sello hover:underline">{t("Ver colecciones")}</Link>} />;
  async function exportar() {
    setExportando(true);
    try {
      await api.descargar(`/colecciones/${id}/exportar.pdf`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t("No se pudo exportar."));
    } finally {
      setExportando(false);
    }
  }
  return (
    <div className="max-w-3xl">
      <Link to="/colecciones" className="text-sm font-semibold text-mudo hover:text-tinta">← {t("Colecciones")}</Link>
      <Encabezado titulo={c.nombre} detalle={[c.expediente && t("Expediente {e}", { e: c.expediente }), t(c.elementos_count === 1 ? "1 elemento" : "{n} elementos", { n: c.elementos_count })].filter(Boolean).join(" · ")}>
        <div className="flex flex-wrap gap-2">
          {puede("coleccion:exportar") && <Boton disabled={!c.elementos.length} cargando={exportando} onClick={exportar}><FileDown /> {t("Exportar PDF")}</Boton>}
          <Boton variante="secundario" aria-label={t("Editar")} onClick={() => setEditar(true)}><Pencil /></Boton>
          {puede("coleccion:eliminar") && <Boton variante="fantasma" aria-label={t("Eliminar colección")} onClick={() => setBorrar(true)}><Trash2 /></Boton>}
        </div>
      </Encabezado>
      {c.descripcion && <p className="-mt-3 mb-5 text-tinta-suave">{c.descripcion}</p>}
      {!c.elementos.length ? (
        <Vacio titulo={t("La colección está vacía")} accion={<Link to="/" className="font-semibold text-sello hover:underline">{t("Ir al buscador")}</Link>}>
          {t("Busca una tesis o un artículo y toca “Guardar”.")}
        </Vacio>
      ) : (
        <ol className="space-y-3">{c.elementos.map((e, i) => <ElementoTarjeta key={e.id} e={e} n={i + 1} coleccion={id} />)}</ol>
      )}
      {!puede("coleccion:exportar") && c.elementos.length > 0 && <p className="mt-4 text-sm text-mudo">{t("El abogado titular puede exportar la colección en PDF.")}</p>}
      {editar && <EditarColeccion c={c} cerrar={() => setEditar(false)} />}
      <Dialogo abierto={borrar} alCambiar={setBorrar} titulo={t("¿Eliminar la colección?")} descripcion={c.nombre}>
        <div className="flex justify-end gap-2">
          <Boton variante="secundario" onClick={() => setBorrar(false)}>{t("Cancelar")}</Boton>
          <Boton variante="peligro" cargando={eliminar.isPending} onClick={() => eliminar.mutateAsync(undefined).then(() => ir("/colecciones"))}>{t("Eliminar")}</Boton>
        </div>
      </Dialogo>
    </div>
  );
}

function ElementoTarjeta({ e, n, coleccion }: { e: Elemento; n: number; coleccion: string }) {
  const [nota, setNota] = useState(e.nota ?? "");
  const [editando, setEditando] = useState(false);
  const guardarNota = useAccion(() => api.put(`/colecciones/${coleccion}/tesis/${e.id}`, { nota: nota.trim() || null }), "Nota guardada.");
  const quitar = useAccion(() => api.delete(`/colecciones/${coleccion}/tesis/${e.id}`), "Quitado de la colección.");
  const ruta = e.tesis ? `/tesis/${e.tesis.id}` : `/articulos/${e.articulo!.id}`;
  return (
    <li className="rounded-md border border-linea bg-papel p-4 sm:p-5">
      <div className="flex gap-3">
        <span className="font-titulo text-lg font-bold text-mudo">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-mudo">
            {e.tesis ? <><Gavel className="size-3.5" /> {e.tesis.clave} · {e.tesis.instancia}</> : <><Scale className="size-3.5" /> {e.articulo!.ley_nombre}</>}
          </p>
          <Link to={ruta} className={e.tesis ? "block text-[15px] font-semibold uppercase leading-snug hover:text-sello hover:underline" : "block text-[17px] font-semibold hover:text-sello hover:underline"}>
            {e.tesis ? e.tesis.rubro : t("Artículo {n}", { n: e.articulo!.numero })}
          </Link>
          <p className="mt-2 line-clamp-3 text-[15px] text-tinta-suave">{e.tesis ? e.tesis.resumen : e.articulo!.texto}</p>
          {editando ? (
            <form className="mt-3 space-y-2" onSubmit={(x) => { x.preventDefault(); guardarNota.mutateAsync(undefined).then(() => setEditando(false)).catch(() => {}); }}>
              <AreaTexto autoFocus rows={2} value={nota} onChange={(x) => setNota(x.target.value)} placeholder={t("Para qué sirve en este caso")} aria-label={t("Nota")} />
              <div className="flex gap-2"><Boton tamano="sm" type="submit" cargando={guardarNota.isPending}>{t("Guardar nota")}</Boton><Boton tamano="sm" variante="fantasma" type="button" onClick={() => setEditando(false)}>{t("Cancelar")}</Boton></div>
            </form>
          ) : e.nota ? (
            <button onClick={() => setEditando(true)} className="mt-3 block w-full rounded bg-resaltado/50 px-3 py-2 text-left text-[15px] hover:bg-resaltado/70">{e.nota}</button>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {e.articulo && <BotonCopiar texto={citaArticulo(e.articulo)} />}
            {e.tesis && <Link to={ruta} className="inline-flex h-8 items-center rounded border border-linea px-3 text-sm font-semibold hover:bg-superficie">{t("Ver y copiar cita")}</Link>}
            {!editando && <Boton tamano="sm" variante="fantasma" onClick={() => setEditando(true)}>{t(e.nota ? "Editar nota" : "Agregar nota")}</Boton>}
            <Boton tamano="sm" variante="fantasma" cargando={quitar.isPending} onClick={() => quitar.mutate(undefined)}>{t("Quitar")}</Boton>
            <span className="ml-auto"><EnlaceFuente url={e.tesis ? e.tesis.fuente_url : e.articulo!.fuente_url} /></span>
          </div>
        </div>
      </div>
    </li>
  );
}
