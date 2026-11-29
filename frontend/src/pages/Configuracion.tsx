import { t } from "@/lib/idioma";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiError, ES_DEMO } from "@/api";
import type { Rol, Sesion, Usuario } from "@/api/tipos";
import { boton, Boton, Campo, Encabezado, Entrada, Etiqueta, Hoja, Selector } from "@/components/ui/basicos";
import { Dialogo } from "@/components/ui/dialogo";
import { useAccion, useUsuarios } from "@/lib/consultas";
import { fechaHora } from "@/lib/fechas";
import { useSesion } from "@/lib/sesion";

export function Configuracion() {
  const { usuario, puede } = useSesion();
  if (!usuario) return null;
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={t("Configuración")} />
      <div className="space-y-6">
        {ES_DEMO && <Demo />}
        <Seccion titulo={t("Tu perfil")}>
          <p className="font-semibold">{usuario.nombre_completo}</p>
          <p className="text-mudo">{usuario.correo} · <span className="capitalize">{t(usuario.rol)}</span></p>
        </Seccion>
        <DosPasos u={usuario} />
        <Contrasena />
        <Sesiones />
        {puede("corpus:importar") && <Importar />}
        {puede("usuario:administrar") && <Usuarios />}
      </div>
    </div>
  );
}

const Seccion = ({ titulo, detalle, children }: { titulo: string; detalle?: string; children: React.ReactNode }) => (
  <Hoja className="p-5">
    <h2 className="font-titulo text-lg font-bold">{titulo}</h2>
    {detalle && <p className="mb-3 text-sm text-mudo">{detalle}</p>}
    <div className={detalle ? "" : "mt-2"}>{children}</div>
  </Hoja>
);

function DosPasos({ u }: { u: Usuario }) {
  const { refrescar } = useSesion();
  const [datos, setDatos] = useState<{ secreto: string; uri: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  if (u.totp_activo)
    return <Seccion titulo={t("Verificación en dos pasos")}><p className="flex items-center gap-2 text-hecho"><ShieldCheck className="size-5" /> {t("Activa. Se pide un código al iniciar sesión.")}</p></Seccion>;
  return (
    <Seccion titulo={t("Verificación en dos pasos")} detalle={t(u.rol === "abogado" ? "Obligatoria para el abogado titular: protege tus colecciones y el historial aunque alguien obtenga tu contraseña." : "Recomendada. Pide un código de tu teléfono al iniciar sesión.")}>
      {!datos ? (
        <Boton onClick={async () => setDatos(await api.post("/auth/me/2fa"))}><ShieldCheck /> {t("Activar verificación")}</Boton>
      ) : (
        <form className="flex flex-wrap items-start gap-6" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api.post("/auth/me/2fa/confirmar", { codigo });
            await refrescar();
            toast.success(t("Verificación en dos pasos activada."));
          } catch (x) {
            setError(x instanceof ApiError ? x.message : t("Código inválido."));
          }
        }}>
          <div className="rounded border border-linea bg-white p-3"><QRCodeSVG value={datos.uri} size={148} /></div>
          <div className="min-w-[220px] flex-1 space-y-3">
            <p className="text-[15px]">{t("Escanea el código con Google Authenticator, 1Password o similar y escribe los 6 dígitos.")}</p>
            <p className="break-all text-sm text-mudo">{t("Clave manual")}: {datos.secreto}</p>
            <Campo etiqueta={t("Código")} htmlFor="c2fa" error={error}><Entrada id="c2fa" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} /></Campo>
            <Boton type="submit" disabled={codigo.length !== 6}>{t("Confirmar y activar")}</Boton>
          </div>
        </form>
      )}
    </Seccion>
  );
}

function Contrasena() {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <Seccion titulo={t("Contraseña")} detalle={t("Al cambiarla se cierran tus sesiones en otros dispositivos.")}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setEnviando(true);
        try {
          await api.put("/auth/me/contrasena", { actual, nueva });
          toast.success(t("Contraseña actualizada."));
          setActual("");
          setNueva("");
        } catch (x) {
          setError(x instanceof ApiError ? x.message : t("No se pudo cambiar."));
        } finally {
          setEnviando(false);
        }
      }}>
        <Campo etiqueta={t("Contraseña actual")} htmlFor="ca"><Entrada id="ca" type="password" autoComplete="current-password" required value={actual} onChange={(e) => setActual(e.target.value)} /></Campo>
        <Campo etiqueta={t("Contraseña nueva")} htmlFor="cn" ayuda={t("Al menos 12 caracteres.")} error={error}><Entrada id="cn" type="password" autoComplete="new-password" minLength={12} required value={nueva} onChange={(e) => setNueva(e.target.value)} /></Campo>
        <div className="sm:col-span-2"><Boton type="submit" variante="secundario" cargando={enviando}>{t("Cambiar contraseña")}</Boton></div>
      </form>
    </Seccion>
  );
}

function Sesiones() {
  const { salir } = useSesion();
  const { data, refetch } = useQuery({ queryKey: ["sesiones"], queryFn: () => api.get<Sesion[]>("/auth/sesiones") });
  return (
    <Seccion titulo={t("Sesiones abiertas")} detalle={t("Cierra las que no reconozcas.")}>
      <ul className="divide-y divide-linea">
        {data?.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{s.user_agent?.match(/\(([^)]+)\)/)?.[1] ?? s.user_agent ?? t("Dispositivo")}</span>
              <span className="block text-sm text-mudo">{t("Desde {f}", { f: fechaHora(s.creado_en) })} · {s.ip ?? t("IP desconocida")}</span>
            </span>
            {s.actual ? <Etiqueta tono="sello">{t("Esta sesión")}</Etiqueta> : (
              <Boton tamano="sm" variante="secundario" onClick={async () => { await api.delete(`/auth/sesiones/${s.id}`); refetch(); }}>{t("Cerrar")}</Boton>
            )}
          </li>
        ))}
      </ul>
      <Boton className="mt-3" variante="fantasma" onClick={async () => { await api.post("/auth/logout-todas"); await salir(); }}>{t("Cerrar sesión en todos los dispositivos")}</Boton>
    </Seccion>
  );
}

function Usuarios() {
  const { usuario } = useSesion();
  const { data } = useUsuarios();
  const [nuevo, setNuevo] = useState(false);
  const cambiar = useAccion((c: { id: string; activo: boolean }) => api.patch(`/usuarios/${c.id}`, { activo: c.activo }), "Usuario actualizado.");
  return (
    <Seccion titulo={t("Usuarios del despacho")} detalle={t("El asistente busca y arma colecciones, pero no puede eliminarlas, exportarlas, retirar tesis del corpus ni ver la auditoría.")}>
      <ul className="divide-y divide-linea">
        {data?.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span><span className="block font-semibold">{u.nombre_completo}</span><span className="block text-sm text-mudo">{u.correo} · <span className="capitalize">{t(u.rol)}</span>{u.totp_activo && ` · ${t("2 pasos")}`}</span></span>
            {u.id !== usuario?.id && (
              <Boton tamano="sm" variante={u.activo ? "secundario" : "primario"} onClick={() => cambiar.mutate({ id: u.id, activo: !u.activo })}>{t(u.activo ? "Desactivar" : "Reactivar")}</Boton>
            )}
          </li>
        ))}
      </ul>
      <Boton className="mt-3" variante="secundario" onClick={() => setNuevo(true)}>{t("Agregar usuario")}</Boton>
      <NuevoUsuario abierto={nuevo} alCambiar={setNuevo} />
    </Seccion>
  );
}

function NuevoUsuario({ abierto, alCambiar }: { abierto: boolean; alCambiar: (v: boolean) => void }) {
  const [v, setV] = useState({ nombre_completo: "", correo: "", contrasena: "", rol: "asistente" as Rol });
  const [error, setError] = useState("");
  const crear = useAccion((c: object) => api.post("/usuarios", c), "Usuario creado. Compártele su contraseña temporal por un medio seguro.");
  return (
    <Dialogo abierto={abierto} alCambiar={alCambiar} titulo={t("Agregar usuario")}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); crear.mutateAsync(v).then(() => alCambiar(false)).catch((x) => setError(x instanceof ApiError ? x.message : "")); }}>
        <Campo etiqueta={t("Nombre completo")} htmlFor="un"><Entrada id="un" required value={v.nombre_completo} onChange={(e) => setV({ ...v, nombre_completo: e.target.value })} /></Campo>
        <Campo etiqueta={t("Correo")} htmlFor="uc"><Entrada id="uc" type="email" required value={v.correo} onChange={(e) => setV({ ...v, correo: e.target.value })} /></Campo>
        <Campo etiqueta={t("Contraseña temporal")} htmlFor="up" ayuda={t("Al menos 12 caracteres.")} error={error}><Entrada id="up" required minLength={12} value={v.contrasena} onChange={(e) => setV({ ...v, contrasena: e.target.value })} /></Campo>
        <Campo etiqueta={t("Rol")} htmlFor="ur"><Selector id="ur" value={v.rol} onChange={(e) => setV({ ...v, rol: e.target.value as Rol })}><option value="asistente">{t("Asistente")}</option><option value="abogado">{t("Abogado")}</option></Selector></Campo>
        <div className="flex justify-end gap-2"><Boton type="button" variante="secundario" onClick={() => alCambiar(false)}>{t("Cancelar")}</Boton><Boton type="submit" cargando={crear.isPending}>{t("Crear usuario")}</Boton></div>
      </form>
    </Dialogo>
  );
}

/** Carga de tesis y artículos desde un archivo JSON (formato en docs/formato-corpus.md). */
function Importar() {
  const [enviando, setEnviando] = useState(false);
  const qc = useQueryClient();
  async function subir(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("archivo", f);
    setEnviando(true);
    try {
      const r = await api.post<{ tesis_nuevas: number; tesis_actualizadas: number; articulos_nuevos: number; articulos_actualizados: number }>("/admin/importar", fd);
      toast.success(t("Importado: {a} tesis nuevas, {b} actualizadas, {c} artículos nuevos, {d} actualizados.", { a: r.tesis_nuevas, b: r.tesis_actualizadas, c: r.articulos_nuevos, d: r.articulos_actualizados }));
      await qc.invalidateQueries();
    } catch (x) {
      toast.error(x instanceof ApiError ? x.message : t("No se pudo importar."));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Seccion titulo={t("Importar tesis y leyes")} detalle={t("Archivo JSON con tesis o artículos y la liga a su fuente oficial. El resumen y el vector se calculan una sola vez al importar.")}>
      <label className={boton({ variante: "secundario" })}>
        <Upload /> {t(enviando ? "Importando…" : "Elegir archivo JSON")}
        <input type="file" accept="application/json,.json" hidden disabled={enviando} onChange={(e) => subir(e.target.files?.[0])} />
      </label>
    </Seccion>
  );
}

/** Solo en la demo. */
function Demo() {
  const qc = useQueryClient();
  return (
    <Seccion titulo={t("Demo")} detalle={t("Las tesis y leyes son reales y se buscan en tu navegador. Los expedientes y contratos son ficticios: en producción vienen de los sistemas Expedientes y Contratos conectados.")}>
      <Boton variante="secundario" onClick={async () => { await api.post("/demo/restablecer"); await qc.invalidateQueries(); toast.success(t("Demo restablecida con los datos originales.")); }}><RotateCcw /> {t("Restablecer la demo")}</Boton>
    </Seccion>
  );
}
