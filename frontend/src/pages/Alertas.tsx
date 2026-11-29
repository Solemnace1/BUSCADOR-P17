import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Mail, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, ES_DEMO } from "@/api";
import type { Alerta, Aviso, Relacionada } from "@/api/tipos";
import { Relevancia } from "@/components/busqueda";
import { Boton, Campo, Cargando, Encabezado, Entrada, Etiqueta, Hoja, Selector, Vacio } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { useAccion, useAlertas } from "@/lib/consultas";
import { fechaHora } from "@/lib/fechas";
import { t } from "@/lib/idioma";
import { MATERIAS } from "@/lib/textos";

interface CorreoDemo { id: string; para: string; asunto: string; html: string; enviado_en: string }

export function Alertas() {
  const { data, isLoading } = useAlertas();
  const [tema, setTema] = useState("");
  const [materia, setMateria] = useState("penal");
  const [correo, setCorreo] = useState<CorreoDemo | null>(null);
  const qc = useQueryClient();
  const crear = useAccion(() => api.post<Alerta>("/alertas", { tema: tema.trim(), materia: materia || null }), "Alerta creada. Te avisaremos cada semana.");
  const enviar = useAccion(() => api.post<CorreoDemo | null>("/demo/alertas/enviar"));
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={t("Alertas")} detalle={t("Cada semana te llega un correo con las tesis nuevas de tus temas.")} />
      <Hoja className="mb-6 p-5">
        <form className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); crear.mutateAsync(undefined).then(() => setTema("")).catch(() => {}); }}>
          <Campo etiqueta={t("Tema")} htmlFor="tema"><Entrada id="tema" required minLength={3} value={tema} onChange={(e) => setTema(e.target.value)} placeholder={t("prisión preventiva y medidas cautelares")} /></Campo>
          <Campo etiqueta={t("Materia")} htmlFor="mat">
            <Selector id="mat" value={materia} onChange={(e) => setMateria(e.target.value)}>
              <option value="">{t("Todas")}</option>
              {Object.entries(MATERIAS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
            </Selector>
          </Campo>
          <Boton type="submit" cargando={crear.isPending}><Plus /> {t("Crear alerta")}</Boton>
        </form>
      </Hoja>
      {ES_DEMO && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-aviso/30 bg-aviso-claro px-4 py-3 text-sm text-aviso">
          <span>{t("En la demo no hay que esperar una semana: genera ahora el correo que llegaría.")}</span>
          <Boton tamano="sm" variante="secundario" cargando={enviar.isPending} onClick={() => enviar.mutateAsync(undefined).then((c) => {
            qc.invalidateQueries({ queryKey: ["avisos"] });
            if (c) setCorreo(c);
            else toast.info(t("No hay tesis nuevas para tus alertas activas."));
          }).catch(() => {})}><Mail /> {t("Enviar el correo semanal")}</Boton>
        </div>
      )}
      {isLoading ? <Cargando /> : !data?.length ? (
        <Vacio titulo={t("Aún no tienes alertas")}>{t("Escribe un tema arriba, como lo buscarías.")}</Vacio>
      ) : (
        <ul className="space-y-3">{data.map((a) => <AlertaTarjeta key={a.id} a={a} />)}</ul>
      )}
      <Dialogo abierto={!!correo} alCambiar={(v) => !v && setCorreo(null)} titulo={correo?.asunto ?? ""} descripcion={`${t("Para")} ${correo?.para}`} ancho="max-w-2xl">
        <iframe title={t("Vista del correo")} sandbox="" className="h-[60dvh] w-full rounded border border-linea bg-white" srcDoc={`<div style="font-family:system-ui;font-size:14px;color:#1B2130">${correo?.html ?? ""}</div>`} />
      </Dialogo>
    </div>
  );
}

function AlertaTarjeta({ a }: { a: Alerta }) {
  const [ver, setVer] = useState<"avisos" | "previa" | null>(null);
  const alternar = useAccion(() => api.put(`/alertas/${a.id}`, { tema: a.tema, materia: a.materia, activa: !a.activa, version: a.version }), a.activa ? "Alerta pausada." : "Alerta activada.");
  const eliminar = useAccion(() => api.delete(`/alertas/${a.id}`), "Alerta eliminada.");
  const avisos = useQuery({ queryKey: ["avisos", a.id], queryFn: () => api.get<Aviso[]>(`/alertas/${a.id}/avisos`), enabled: ver === "avisos" });
  const previa = useQuery({ queryKey: ["previa", a.id], queryFn: () => api.get<Relacionada[]>(`/alertas/${a.id}/vista-previa`), enabled: ver === "previa" });
  const lista = ver === "avisos" ? avisos.data?.map((x) => ({ tesis: x.tesis, relevancia: x.relevancia, fecha: x.enviado_en })) : previa.data?.map((x) => ({ ...x, fecha: null }));
  return (
    <li className="rounded-md border border-linea bg-papel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">{a.activa ? <Bell className="size-4 text-sello" /> : <BellOff className="size-4 text-mudo" />} {a.tema}</p>
          <p className="mt-0.5 text-sm text-mudo">
            {a.materia ? t(MATERIAS[a.materia] ?? a.materia) : t("Todas las materias")} · {t(a.avisos === 1 ? "1 aviso" : "{n} avisos", { n: a.avisos })}
            {a.ultimo_envio && <> · {t("último correo {f}", { f: fechaHora(a.ultimo_envio) })}</>}
          </p>
        </div>
        <div className="flex gap-1">
          {!a.activa && <Etiqueta>{t("Pausada")}</Etiqueta>}
          <Boton tamano="sm" variante="secundario" onClick={() => alternar.mutate(undefined)}>{t(a.activa ? "Pausar" : "Activar")}</Boton>
          <Boton tamano="sm" variante="fantasma" aria-label={t("Eliminar alerta")} onClick={() => eliminar.mutate(undefined)}><Trash2 /></Boton>
        </div>
      </div>
      <div className="mt-3 flex gap-4 text-sm font-semibold">
        <button className={ver === "previa" ? "text-tinta underline" : "text-sello hover:underline"} onClick={() => setVer(ver === "previa" ? null : "previa")}>{t("Qué coincide hoy")}</button>
        <button className={ver === "avisos" ? "text-tinta underline" : "text-sello hover:underline"} onClick={() => setVer(ver === "avisos" ? null : "avisos")}>{t("Historial de avisos")}</button>
      </div>
      {ver && (
        (ver === "avisos" ? avisos.isLoading : previa.isLoading) ? <Cargando /> : !lista?.length ? (
          <p className="mt-3 text-sm text-mudo">{t(ver === "avisos" ? "Todavía no se ha avisado ninguna tesis." : "Nada coincide por ahora. Prueba con un tema más general.")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-linea border-t border-linea">
            {lista.map((x) => (
              <li key={x.tesis.id} className="py-2.5">
                <Link to={`/tesis/${x.tesis.id}`} className="block hover:text-sello">
                  <span className="line-clamp-2 text-[14px] font-semibold uppercase leading-snug">{x.tesis.rubro}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-mudo">{x.tesis.clave}{x.fecha && <span>{t("avisada {f}", { f: fechaHora(x.fecha) })}</span>}<Relevancia valor={x.relevancia} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </li>
  );
}
