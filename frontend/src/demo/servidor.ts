/* Servidor simulado para la demo pública (GitHub Pages).
 *
 * Responde las mismas rutas que la API real y busca con el mismo algoritmo, en tu navegador.
 * El corpus es real: las tesis vienen de las publicaciones semanales de la Suprema Corte y los
 * artículos de los textos oficiales de la Cámara de Diputados y del Congreso de Chihuahua
 * (data/corpus.json). Los expedientes y contratos son ficticios: hacen las veces de los otros
 * dos sistemas P17 conectados. */

import type { Peticion, Respuesta, Transporte } from "@/api/cliente";
import type { Alerta, Articulo, Aviso, ColeccionResumen, Elemento, RegistroAuditoria, Resultado, TesisResumen, Usuario } from "@/api/tipos";
import arrendamiento from "./ejemplos/arrendamiento.txt?raw";
import compraventa from "./ejemplos/compraventa.txt?raw";
import confidencialidad from "./ejemplos/confidencialidad.txt?raw";
import laboral from "./ejemplos/laboral.txt?raw";
import servicios from "./ejemplos/servicios.txt?raw";
import { analizar } from "./analizador";
import { citaArticulo, citaEscrito, citaFicha, cobertura, fragmento, normalizar, palabras, puntaje, referenciaDirecta, similitud, vector } from "./motor";
import { pdfTexto } from "./pdf";

const CLAVE = "buscador-p17-demo-v1";
export const CONTRASENA_DEMO = "Demo-Buscador-2026";
const BASE = import.meta.env.BASE_URL;

// ------------------------------------------------------------------ corpus (solo lectura)

interface TesisC extends TesisResumen {
  texto: string;
  precedentes: string | null;
  fecha_publicacion: string | null;
  fuente: string;
  _norm: string;
  _rubro: string;
  _vec?: number[];
}
interface ArticuloC extends Articulo {
  orden: number;
  _norm: string;
  _rubro: string;
  _vec?: number[];
}
interface Externo {
  fuente: "expediente" | "contrato";
  id: string;
  titulo: string;
  subtitulo: string;
  texto: string;
  etiquetas: string[];
  _norm: string;
  _vec?: number[];
}

let tesis: TesisC[] = [];
let articulos: ArticuloC[] = [];
let externos: Externo[] = [];
let cargando: Promise<void> | null = null;

const slug = (s: string) => normalizar(s).replace(/[^a-z0-9]+/g, "-");

function cargar(): Promise<void> {
  cargando ??= (async () => {
    const r = await fetch(`${BASE}corpus.json`);
    const c = await r.json();
    tesis = c.tesis.map((t: Omit<TesisC, "id" | "resumen" | "resumen_origen" | "_norm" | "_rubro">) => ({
      ...t, id: `t${t.registro}`, resumen: extracto(t.texto), resumen_origen: "extracto",
      _norm: normalizar(`${t.clave} ${t.rubro} ${t.texto}`), _rubro: normalizar(t.rubro),
    }));
    articulos = c.articulos.map((a: Omit<ArticuloC, "id" | "_norm" | "_rubro">) => {
      const epigrafe = a.texto.split("\n", 1)[0];
      return {
        ...a, id: `a-${a.ley.toLowerCase()}-${slug(a.numero)}`,
        _norm: normalizar(`articulo ${a.numero} ${a.ley} ${a.ley_nombre} ${a.ubicacion ?? ""} ${a.texto}`),
        _rubro: normalizar(`${a.ubicacion ?? ""} ${epigrafe.length < 140 ? epigrafe : ""}`),
      };
    });
    externos = [...expedientesFicticios(), ...contratosFicticios()];
  })();
  return cargando;
}

const vec = (x: { _vec?: number[] }, texto: () => string) => (x._vec ??= vector(texto()));

/** Extracto: las primeras frases del texto oficial, sin reescribirlas (como backend/app/busqueda/resumen.py). */
function extracto(texto: string, maximo = 420): string {
  const criterio = /Criterio jurídico:\s*([\s\S]+?)(?:\n\s*Justificación:|$)/.exec(texto);
  if (criterio) texto = criterio[1];
  const oraciones = texto.replace(/\s+/g, " ").split(/(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ¿])/);
  let s = "";
  for (const o of oraciones) {
    if (s && s.length + o.length + 1 > maximo) break;
    s = `${s} ${o}`.trim();
  }
  if (s.length > maximo) s = s.slice(0, s.lastIndexOf(" ", maximo - 1)).replace(/[,;: ]+$/, "") + "…";
  return s;
}

function expedientesFicticios(): Externo[] {
  const casos: [string, string, string, string, string][] = [
    ["CP-1284/2026", "Ramón Ernesto Chávez Loya", "Juzgado de Control, Distrito Morelos", "investigación complementaria",
      "Robo con violencia. Cliente vinculado a proceso con prisión preventiva; se busca cambio de medida cautelar por una menos lesiva."],
    ["CP-1301/2026", "María Fernanda Quezada Ruiz", "Juzgado de Control, Distrito Morelos", "investigación inicial",
      "Lesiones calificadas. Defensa adecuada desde la detención; revisar legalidad de la detención y del registro de la persona."],
    ["CP-0877/2026", "Héctor Iván Baeza Muñoz", "Juzgado de Control, Distrito Morelos", "intermedia",
      "Fraude. Asesoría jurídica de la víctima; ofrecimiento de pruebas y reparación del daño."],
    ["JO-0213/2026", "Lucía Guadalupe Holguín Ortiz", "Tribunal de Enjuiciamiento, Distrito Morelos", "juicio",
      "Homicidio culposo por tránsito de vehículos. Juicio oral en curso; prueba pericial en hechos de tránsito."],
    ["CP-1150/2026", "Óscar Alfredo Domínguez Fierro", "Juzgado de Control, Distrito Morelos", "investigación complementaria",
      "Violencia familiar. Suspensión condicional del proceso en negociación; medidas de protección a la víctima."],
    ["TA-0098/2026", "Ramón Ernesto Chávez Loya", "Primera Sala Penal (ficticia)", "recursos",
      "Apelación contra el auto de vinculación a proceso por robo con violencia."],
    ["CP-0412/2025", "Patricia Elena Sáenz Corral", "Juzgado de Ejecución, Distrito Morelos", "ejecución",
      "Ejecución de sentencia; solicitud de libertad condicionada y beneficio preliberacional."],
    ["CP-1333/2026", "Lucía Guadalupe Holguín Ortiz", "Juzgado de Control, Distrito Morelos", "investigación inicial",
      "Daños culposos. La víctima busca la reparación del daño por la vía de acuerdo reparatorio."],
  ];
  return casos.map(([num, cliente, organo, etapa, desc]) => ({
    fuente: "expediente", id: `e-${slug(num)}`, titulo: `Causa ${num}`, subtitulo: `${cliente} · ${organo}`,
    texto: `${desc} Etapa: ${etapa}.`, etiquetas: ["Penal"], _norm: normalizar(`${num} ${cliente} ${organo} ${desc}`),
  }));
}

function contratosFicticios(): Externo[] {
  const ej: [string, string, string, string][] = [
    [arrendamiento, "arrendamiento", "Contrato de arrendamiento - Café La Nogalera", "Café La Nogalera"],
    [servicios, "servicios", "Servicios de software - Distribuidora Norteña", "Distribuidora Norteña de Alimentos"],
    [compraventa, "compraventa", "Compraventa de tractor - Nogaleras del Conchos", "Nogaleras del Conchos"],
    [laboral, "laboral", "Contrato laboral - Coordinador de Rutas", "Logística del Desierto"],
    [confidencialidad, "confidencialidad", "Convenio de confidencialidad - Paso del Norte", "Agroindustrias Paso del Norte"],
  ];
  return ej.flatMap(([texto, tipo, nombre, cliente]) =>
    analizar(texto, tipo as never).clausulas.map((c) => ({
      fuente: "contrato" as const, id: `c-${tipo}-${c.numero}`, titulo: `${c.numero}. ${c.titulo}`, subtitulo: `${nombre} · ${cliente}`,
      texto: c.texto, etiquetas: c.riesgo !== "ninguno" ? [`Riesgo ${c.riesgo}`] : [], _norm: normalizar(`${c.titulo} ${c.texto}`),
    })),
  );
}

// ------------------------------------------------------------------ estado del usuario (se guarda en el navegador)

interface Col extends Omit<ColeccionResumen, "elementos_count"> {
  elementos: { id: string; tipo: "tesis" | "articulo"; ref: string; nota: string | null; agregado_por: string; creado_en: string }[];
  eliminado?: boolean;
}
interface Busq {
  id: string;
  usuario_id: string;
  consulta: string;
  filtros: Record<string, unknown>;
  resultados_count: number;
  creado_en: string;
  oculta?: boolean;
}
interface AlertaE extends Omit<Alerta, "avisos"> {
  usuario_id: string;
}
interface AvisoE {
  id: string;
  alerta_id: string;
  tesis: string;
  relevancia: number;
  enviado_en: string | null;
  creado_en: string;
}
interface Correo {
  id: string;
  para: string;
  asunto: string;
  html: string;
  enviado_en: string;
}
interface Estado {
  usuarios: Usuario[];
  colecciones: Col[];
  busquedas: Busq[];
  alertas: AlertaE[];
  avisos: AvisoE[];
  correos: Correo[];
  retiradas: string[];
  auditoria: RegistroAuditoria[];
  sesion: string | null;
}

const uid = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
const ahora = () => new Date().toISOString();
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hace = (min: number) => new Date(Date.now() - min * 6e4).toISOString();

function sembrar(): Estado {
  const ab: Usuario = { id: uid(), nombre_completo: "Lic. Andrea Villalobos Terrazas", correo: "abogado@ejemplo.mx", rol: "abogado", activo: true, totp_activo: false, ultimo_login: null, preferencias_alertas: {} };
  const as: Usuario = { id: uid(), nombre_completo: "Jorge Luis Ochoa Prieto", correo: "asistente@ejemplo.mx", rol: "asistente", activo: true, totp_activo: false, ultimo_login: null, preferencias_alertas: {} };
  const e: Estado = { usuarios: [ab, as], colecciones: [], busquedas: [], alertas: [], avisos: [], correos: [], retiradas: [], auditoria: [], sesion: null };
  // Colección de ejemplo con tesis reales de prisión preventiva oficiosa y el artículo 19 constitucional.
  const pp = tesis.filter((t) => t._rubro.includes("prision preventiva")).slice(0, 3);
  e.colecciones.push({
    id: uid(), nombre: "Prisión preventiva oficiosa", descripcion: "Criterios para la audiencia de revisión de medida cautelar.",
    expediente: "CP-1284/2026", expediente_id: null, creado_por: ab.id, creado_en: hace(3000), actualizado_en: hace(90), version: 1,
    elementos: [
      ...pp.map((t, i) => ({ id: uid(), tipo: "tesis" as const, ref: t.id, nota: i === 0 ? "Citar en la audiencia del jueves." : null, agregado_por: ab.id, creado_en: hace(2000 - i) })),
      { id: uid(), tipo: "articulo", ref: "a-cpeum-19", nota: "Catálogo de delitos con prisión preventiva oficiosa.", agregado_por: as.id, creado_en: hace(900) },
      { id: uid(), tipo: "articulo", ref: "a-cnpp-167", nota: null, agregado_por: as.id, creado_en: hace(880) },
    ],
  });
  const suspension = tesis.filter((t) => t._rubro.includes("suspension provisional")).slice(0, 2);
  e.colecciones.push({
    id: uid(), nombre: "Amparo contra la vinculación a proceso", descripcion: null, expediente: "TA-0098/2026", expediente_id: null,
    creado_por: as.id, creado_en: hace(6000), actualizado_en: hace(1500), version: 1,
    elementos: suspension.map((t) => ({ id: uid(), tipo: "tesis" as const, ref: t.id, nota: null, agregado_por: as.id, creado_en: hace(1500) })),
  });
  for (const [q, n, min] of [["prisión preventiva oficiosa", 0, 85], ["defensa adecuada", 0, 260], ["artículo 167 CNPP", 0, 1440]] as const)
    e.busquedas.push({ id: uid(), usuario_id: ab.id, consulta: q, filtros: {}, resultados_count: n, creado_en: hace(min) });
  e.alertas.push({ id: uid(), usuario_id: ab.id, tema: "prisión preventiva y medidas cautelares", materia: "penal", activa: true, ultimo_envio: null, creado_en: hace(10000), version: 1 });
  return e;
}

let db: Estado | null = null;
function estado(): Estado {
  if (db) return db;
  try {
    const s = localStorage.getItem(CLAVE);
    if (s) return (db = JSON.parse(s));
  } catch {
    /* memoria */
  }
  return (db = sembrar());
}
function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(db));
  } catch {
    /* sin espacio */
  }
}

// ------------------------------------------------------------------ utilidades

class Fallo extends Error {
  constructor(public estado: number, public codigo: string, mensaje: string, public detalle: unknown = null) {
    super(mensaje);
  }
}
const no = () => new Fallo(404, "no_encontrado", "No encontrado.");
const SOLO_ABOGADO = new Set(["tesis:eliminar", "corpus:importar", "coleccion:eliminar", "coleccion:exportar", "usuario:administrar", "auditoria:ver"]);
function exigir(u: Usuario, accion: string) {
  if (SOLO_ABOGADO.has(accion) && u.rol !== "abogado") throw new Fallo(403, "sin_permiso", "No tienes permiso.");
}
function version<T extends { version: number }>(o: T, v: unknown) {
  if (o.version !== v) throw new Fallo(409, "conflicto_version", "Alguien más modificó este registro. Recarga para ver los cambios.", { version_actual: o.version });
  o.version += 1;
}
function auditar(u: Usuario | null, accion: string, entidad: string, entidad_id: string | null, detalle: Record<string, unknown> = {}) {
  const e = estado();
  e.auditoria.unshift({ id: uid(), usuario_id: u?.id ?? null, accion, entidad, entidad_id, expediente_id: null, detalle, ip: "demo", creado_en: ahora() });
  e.auditoria = e.auditoria.slice(0, 500);
}
const vivas = () => {
  const r = new Set(estado().retiradas);
  return tesis.filter((t) => !r.has(t.id));
};
const resumenTesis = ({ _norm: _a, _rubro: _b, _vec: _c, texto: _t, precedentes: _p, fecha_publicacion: _f, fuente: _u, ...t }: TesisC): TesisResumen => t;
const publicoArticulo = ({ _norm: _a, _rubro: _b, _vec: _c, orden: _o, ...a }: ArticuloC): Articulo => a;
const archivo = (blob: Blob, nombre: string) => ({ __archivo: { blob, nombre } });

function tesisPorId(id: string): TesisC {
  const t = vivas().find((x) => x.id === id);
  if (!t) throw no();
  return t;
}
function articuloPorId(id: string): ArticuloC {
  const a = articulos.find((x) => x.id === id);
  if (!a) throw no();
  return a;
}

// ------------------------------------------------------------------ búsqueda

const INSTANCIAS: Record<string, (i: string) => boolean> = {
  pleno: (i) => i === "Pleno",
  salas: (i) => i === "Primera Sala" || i === "Segunda Sala",
  tribunales_colegiados: (i) => i.startsWith("Tribunales Colegiados"),
  plenos_regionales: (i) => i.startsWith("Plenos Regionales") || i.startsWith("Pleno Regional"),
  plenos_circuito: (i) => i.startsWith("Plenos de Circuito"),
};
const FUENTES = ["tesis", "articulo", "expediente", "contrato"] as const;

function candidatos<T extends { _norm: string; _vec?: number[] }>(xs: T[], q: string, vq: number[], textoVec: (x: T) => string): [T, number][] {
  const ws = palabras(q);
  const minimo = Math.max(1, Math.floor(ws.length / 2));
  const porSem = xs.map((x) => [x, similitud(vq, vec(x, () => textoVec(x)))] as [T, number]).sort((a, b) => b[1] - a[1]).slice(0, 60);
  const vistos = new Map(porSem.map(([x, s]) => [x, s]));
  if (ws.length)
    for (const x of xs) if (!vistos.has(x) && cobertura(ws, x._norm) * ws.length >= minimo) vistos.set(x, similitud(vq, vec(x, () => textoVec(x))));
  return [...vistos];
}

function buscar(q: string, f: Record<string, string>) {
  const fuentes = new Set((f.fuentes ?? "").split(",").filter((x) => (FUENTES as readonly string[]).includes(x)));
  if (!fuentes.size) FUENTES.forEach((x) => fuentes.add(x));
  const juridicos = ["materia", "instancia", "epoca", "anio", "tipo", "ley"].some((k) => f[k]);
  const salida: (Resultado & { orden: number })[] = [];
  const directos = new Set<string>();
  const ref = referenciaDirecta(q);
  const resT = (t: TesisC, p: number) => ({
    fuente: "tesis" as const, id: t.id, titulo: t.rubro, subtitulo: `${t.clave} · ${t.instancia} · ${t.epoca}`, resumen: t.resumen,
    resumen_origen: t.resumen_origen, fragmento: fragmento(t.texto, q), relevancia: p === 1000 ? 100 : Math.min(99, Math.round(p)), orden: p,
    etiquetas: [t.tipo === "jurisprudencia" ? "Jurisprudencia" : "Aislada", ...t.materias.map((m) => (m === "comun" ? "Común" : m[0].toUpperCase() + m.slice(1)))],
    url: t.fuente_url, cita: citaEscrito(t),
  });
  const resA = (a: ArticuloC, p: number) => ({
    fuente: "articulo" as const, id: a.id, titulo: `Artículo ${a.numero} · ${a.ley_nombre}`, subtitulo: a.ubicacion ?? a.ley, resumen: null,
    resumen_origen: null, fragmento: fragmento(a.texto, q), relevancia: p === 1000 ? 100 : Math.min(99, Math.round(p)), orden: p,
    etiquetas: [a.ley, a.ambito === "chihuahua" ? "Chihuahua" : "Federal"], url: a.fuente_url, cita: citaArticulo(a),
  });
  if (ref && "registro" in ref && fuentes.has("tesis")) {
    const t = vivas().find((x) => x.registro === ref.registro);
    if (t) (salida.push(resT(t, 1000)), directos.add(t.id));
  } else if (ref && "ley" in ref && fuentes.has("articulo")) {
    const a = articulos.find((x) => x.ley === ref.ley && x.numero.toLowerCase() === ref.numero.toLowerCase());
    if (a) (salida.push(resA(a, 1000)), directos.add(a.id));
  }
  const vq = vector(q);
  if (fuentes.has("tesis")) {
    const xs = vivas().filter((t) =>
      (!f.materia || t.materias.includes(f.materia)) && (!f.instancia || !INSTANCIAS[f.instancia] || INSTANCIAS[f.instancia](t.instancia)) &&
      (!f.epoca || t.epoca === f.epoca) && (!f.anio || t.anio === Number(f.anio)) && (!f.tipo || t.tipo === f.tipo));
    for (const [t, s] of candidatos(xs, q, vq, (t) => `${t.rubro}. ${t.texto}`)) if (!directos.has(t.id)) salida.push(resT(t, puntaje(q, t._norm, t._rubro, s)));
  }
  if (fuentes.has("articulo") && !["instancia", "epoca", "anio", "tipo"].some((k) => f[k])) {
    const xs = articulos.filter((a) => (!f.ley || a.ley === f.ley) && (!f.materia || (f.materia === "constitucional" ? a.materia === "constitucional" : [f.materia, "constitucional"].includes(a.materia))));
    for (const [a, s] of candidatos(xs, q, vq, (a) => `Artículo ${a.numero} ${a.ley_nombre}. ${a.ubicacion ?? ""} ${a.texto}`))
      if (!directos.has(a.id)) salida.push(resA(a, puntaje(q, a._norm, a._rubro, s)));
  }
  const locales = salida.filter((r) => r.relevancia >= 35);
  if (!juridicos)
    for (const x of externos.filter((x) => fuentes.has(x.fuente))) {
      const p = puntaje(q, x._norm, normalizar(x.titulo), similitud(vq, vec(x, () => `${x.titulo} ${x.texto}`)));
      if (p >= 45)
        locales.push({ fuente: x.fuente, id: x.id, titulo: x.titulo, subtitulo: x.subtitulo, resumen: null, resumen_origen: null,
          fragmento: fragmento(x.texto, q), relevancia: Math.min(99, Math.round(p)), orden: p, etiquetas: x.etiquetas, url: null, cita: null });
    }
  locales.sort((a, b) => b.orden - a.orden || a.fuente.localeCompare(b.fuente));
  const por_fuente = Object.fromEntries(FUENTES.map((k) => [k, locales.filter((r) => r.fuente === k).length]));
  return { todos: locales.map(({ orden: _o, ...r }) => r), por_fuente };
}

function coincidencias(tema: string, materia: string | null, limite = 10): [TesisC, number][] {
  const vq = vector(tema);
  return candidatos(vivas().filter((t) => !materia || t.materias.includes(materia)), tema, vq, (t) => `${t.rubro}. ${t.texto}`)
    .map(([t, s]) => [t, Math.min(99, Math.round(puntaje(tema, t._norm, t._rubro, s)))] as [TesisC, number])
    .filter(([, r]) => r >= 45)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limite);
}

// ------------------------------------------------------------------ rutas

type Manejador = (m: string[], q: Record<string, string>, cuerpo: any, u: Usuario, p: Peticion) => unknown;
const rutas: [string, RegExp, Manejador][] = [];
const ruta = (metodo: string, patron: string, fn: Manejador) => rutas.push([metodo, new RegExp(`^${patron.replace(/:id/g, "([^/]+)")}$`), fn]);

ruta("GET", "/auth/me", (_m, _q, _c, u) => u);
ruta("POST", "/auth/logout", () => { estado().sesion = null; });
ruta("POST", "/auth/logout-todas", () => { estado().sesion = null; });
ruta("PUT", "/auth/me/contrasena", (_m, _q, c) => {
  if (c.actual !== CONTRASENA_DEMO) throw new Fallo(400, "contrasena_incorrecta", "La contraseña actual no es correcta.");
  throw new Fallo(422, "demo", "En la demo la contraseña no se puede cambiar.");
});
ruta("POST", "/auth/me/2fa", (_m, _q, _c, u) => ({ secreto: "JBSWY3DPEHPK3PXP", uri: `otpauth://totp/Buscador%20P17:${u.correo}?secret=JBSWY3DPEHPK3PXP&issuer=Buscador%20P17` }));
ruta("POST", "/auth/me/2fa/confirmar", (_m, _q, c, u) => {
  if (!/^\d{6}$/.test(c.codigo)) throw new Fallo(400, "codigo_2fa_invalido", "El código debe tener 6 dígitos.");
  u.totp_activo = true;
  return u;
});
ruta("GET", "/auth/sesiones", () => [{ id: "demo", creado_en: ahora(), expira_en: new Date(Date.now() + 7 * 864e5).toISOString(), ip: "Este navegador", user_agent: navigator.userAgent, actual: true }]);
ruta("GET", "/usuarios", (_m, _q, _c, u) => { exigir(u, "usuario:administrar"); return estado().usuarios; });
ruta("POST", "/usuarios", (_m, _q, c, u) => {
  exigir(u, "usuario:administrar");
  if ((c.contrasena ?? "").length < 12) throw new Fallo(422, "contrasena_debil", "La contraseña debe tener al menos 12 caracteres.");
  if (estado().usuarios.some((x) => x.correo === String(c.correo).toLowerCase())) throw new Fallo(409, "correo_duplicado", "Ya existe un usuario con ese correo.");
  const n: Usuario = { id: uid(), nombre_completo: c.nombre_completo, correo: String(c.correo).toLowerCase(), rol: c.rol, activo: true, totp_activo: false, ultimo_login: null, preferencias_alertas: {} };
  estado().usuarios.push(n);
  auditar(u, "crear", "usuario", n.id);
  return n;
});
ruta("PATCH", "/usuarios/:id", ([id], _q, c, u) => {
  exigir(u, "usuario:administrar");
  const x = estado().usuarios.find((y) => y.id === id);
  if (!x) throw no();
  if (x.id === u.id && c.activo === false) throw new Fallo(400, "operacion_invalida", "No puedes quitarte acceso a ti mismo.");
  Object.assign(x, c);
  return x;
});

// búsqueda
ruta("GET", "/buscar", (_m, q, _c, u) => {
  const consulta = (q.q ?? "").trim();
  if (consulta.length < 2) throw new Fallo(422, "validacion", "Escribe al menos dos letras.");
  const { todos, por_fuente } = buscar(consulta, q);
  const pagina = Number(q.pagina ?? 1);
  const limite = Number(q.limite ?? 20);
  let busqueda_id: string | null = null;
  if (pagina === 1) {
    const filtros = Object.fromEntries(Object.entries(q).filter(([k]) => !["q", "pagina", "limite"].includes(k)));
    const b: Busq = { id: uid(), usuario_id: u.id, consulta, filtros, resultados_count: todos.length, creado_en: ahora() };
    estado().busquedas.unshift(b);
    estado().busquedas = estado().busquedas.slice(0, 200);
    busqueda_id = b.id;
    auditar(u, "buscar", "busqueda", b.id, { consulta: consulta.slice(0, 120), resultados: todos.length });
  }
  return { resultados: todos.slice((pagina - 1) * limite, pagina * limite), total: todos.length, por_fuente, fuentes_no_disponibles: [], pagina, limite, busqueda_id };
});
ruta("GET", "/sugerencias", (_m, q, _c, u) => {
  const nq = normalizar(q.q ?? "");
  const salida: { tipo: string; texto: string; id: string | null }[] = [];
  const hist = [...new Set(estado().busquedas.filter((b) => b.usuario_id === u.id && !b.oculta).map((b) => b.consulta))];
  for (const h of hist) if (salida.length < 3 && normalizar(h).startsWith(nq) && normalizar(h) !== nq) salida.push({ tipo: "historial", texto: h, id: null });
  const ref = referenciaDirecta(q.q ?? "");
  if (ref && "ley" in ref) {
    const a = articulos.find((x) => x.ley === ref.ley && x.numero.toLowerCase() === ref.numero.toLowerCase());
    if (a) salida.push({ tipo: "articulo", texto: `Artículo ${a.numero} · ${a.ley_nombre}`, id: a.id });
  }
  if (nq.length >= 3) {
    const ws = palabras(nq);
    const ult = nq.split(" ").pop() ?? "";
    for (const t of vivas()) {
      if (salida.length >= 8) break;
      if (ws.every((w) => t._rubro.includes(w)) && t._rubro.includes(ult.slice(0, 5)))
        salida.push({ tipo: "tesis", texto: t.rubro.length <= 110 ? t.rubro : `${t.rubro.slice(0, t.rubro.lastIndexOf(" ", 108))}…`, id: t.id });
    }
  }
  return salida.slice(0, 8);
});
ruta("GET", "/historial", (_m, q, _c, u) => {
  const xs = estado().busquedas.filter((b) => b.usuario_id === u.id && !b.oculta);
  const p = Number(q.pagina ?? 1);
  const l = Number(q.limite ?? 30);
  return { elementos: xs.slice((p - 1) * l, p * l), total: xs.length, pagina: p, limite: l };
});
ruta("DELETE", "/historial", (_m, q, _c, u) => {
  estado().busquedas.forEach((b) => { if (b.usuario_id === u.id && (!q.busqueda_id || b.id === q.busqueda_id)) b.oculta = true; });
});

// corpus
const enColecciones = (ref: string) => estado().colecciones.filter((c) => !c.eliminado && c.elementos.some((e) => e.ref === ref)).map((c) => c.id);
ruta("GET", "/tesis/:id", ([id], _q, _c, u) => {
  const t = tesisPorId(id);
  auditar(u, "ver", "tesis", id, { registro: t.registro });
  const { _norm: _a, _rubro: _b, _vec: _v, ...pub } = t;
  return { ...pub, cita_escrito: citaEscrito(t), cita_ficha: citaFicha(t), colecciones: enColecciones(id) };
});
ruta("GET", "/tesis/:id/relacionadas", ([id]) => {
  const t = tesisPorId(id);
  const v = vec(t, () => `${t.rubro}. ${t.texto}`);
  return vivas().filter((x) => x.id !== id).map((x) => [x, similitud(v, vec(x, () => `${x.rubro}. ${x.texto}`))] as [TesisC, number])
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([x, s]) => ({ tesis: resumenTesis(x), relevancia: Math.max(1, Math.min(99, Math.round((100 * s) / 0.6))) }));
});
ruta("DELETE", "/tesis/:id", ([id], _q, _c, u) => {
  exigir(u, "tesis:eliminar");
  tesisPorId(id);
  estado().retiradas.push(id);
  auditar(u, "eliminar", "tesis", id);
});
ruta("GET", "/leyes", () => {
  const m = new Map<string, { ley: string; ley_nombre: string; ambito: string; articulos: number; ultima_reforma: string | null; fuente_url: string }>();
  for (const a of articulos) {
    const x = m.get(a.ley) ?? { ley: a.ley, ley_nombre: a.ley_nombre, ambito: a.ambito, articulos: 0, ultima_reforma: a.ultima_reforma, fuente_url: a.fuente_url };
    x.articulos += 1;
    m.set(a.ley, x);
  }
  return [...m.values()].sort((a, b) => a.ambito.localeCompare(b.ambito) || a.ley.localeCompare(b.ley));
});
ruta("GET", "/leyes/:id", ([ley]) => {
  const xs = articulos.filter((a) => a.ley === ley.toUpperCase()).sort((a, b) => a.orden - b.orden).map(publicoArticulo);
  if (!xs.length) throw no();
  return xs;
});
ruta("GET", "/articulos/:id", ([id], _q, _c, u) => {
  const a = articuloPorId(id);
  const de = articulos.filter((x) => x.ley === a.ley).sort((x, y) => x.orden - y.orden);
  const i = de.indexOf(a);
  auditar(u, "ver", "articulo", id, { ley: a.ley, numero: a.numero });
  return { ...publicoArticulo(a), cita: citaArticulo(a), anterior: de[i - 1]?.id ?? null, siguiente: de[i + 1]?.id ?? null, colecciones: enColecciones(id) };
});
ruta("POST", "/admin/importar", async (_m, _q, f: FormData, u) => {
  exigir(u, "corpus:importar");
  const arch = f.get("archivo") as File | null;
  if (!arch) throw new Fallo(422, "formato", "Elige un archivo JSON.");
  let datos: { tesis?: unknown[]; articulos?: unknown[] };
  try {
    datos = JSON.parse(await arch.text());
  } catch {
    throw new Fallo(422, "formato", "El archivo no es JSON válido.");
  }
  const n = (datos.tesis?.length ?? 0) + (datos.articulos?.length ?? 0);
  if (!n) throw new Fallo(422, "formato", "El archivo no trae tesis ni artículos.");
  auditar(u, "importar", "corpus", null, { archivo: arch.name });
  throw new Fallo(422, "demo", `El archivo es válido (${n} registros), pero en la demo el corpus es de solo lectura. En el servidor real se importa con su resumen y su vector.`);
});

// colecciones
const colecciones = () => estado().colecciones.filter((c) => !c.eliminado);
const coleccion = (id: string) => {
  const c = colecciones().find((x) => x.id === id);
  if (!c) throw no();
  return c;
};
const resumenCol = ({ elementos, eliminado: _e, ...c }: Col): ColeccionResumen => ({ ...c, elementos_count: elementos.length });
const elementoPub = (e: Col["elementos"][number]): Elemento => {
  const t = e.tipo === "tesis" ? tesis.find((x) => x.id === e.ref) : undefined;
  const a = e.tipo === "articulo" ? articulos.find((x) => x.id === e.ref) : undefined;
  return { id: e.id, tipo: e.tipo, nota: e.nota, agregado_por: e.agregado_por, creado_en: e.creado_en, tesis: t ? resumenTesis(t) : null, articulo: a ? publicoArticulo(a) : null };
};
ruta("GET", "/colecciones", () => colecciones().sort((a, b) => b.actualizado_en.localeCompare(a.actualizado_en)).map(resumenCol));
ruta("POST", "/colecciones", (_m, _q, c, u) => {
  if (!c.nombre?.trim()) throw new Fallo(422, "validacion", "Escribe un nombre.");
  const n: Col = { id: uid(), nombre: c.nombre.trim(), descripcion: c.descripcion || null, expediente: c.expediente || null, expediente_id: null, creado_por: u.id, creado_en: ahora(), actualizado_en: ahora(), version: 1, elementos: [] };
  estado().colecciones.push(n);
  auditar(u, "crear", "coleccion", n.id, { nombre: n.nombre });
  return resumenCol(n);
});
ruta("GET", "/colecciones/:id", ([id]) => {
  const c = coleccion(id);
  return { ...resumenCol(c), elementos: c.elementos.map(elementoPub) };
});
ruta("PUT", "/colecciones/:id", ([id], _q, cu, u) => {
  const c = coleccion(id);
  version(c, cu.version);
  Object.assign(c, { nombre: cu.nombre, descripcion: cu.descripcion || null, expediente: cu.expediente || null, actualizado_en: ahora() });
  auditar(u, "editar", "coleccion", id, { nombre: c.nombre });
  return resumenCol(c);
});
ruta("DELETE", "/colecciones/:id", ([id], _q, _c, u) => {
  exigir(u, "coleccion:eliminar");
  coleccion(id).eliminado = true;
  auditar(u, "eliminar", "coleccion", id);
});
ruta("POST", "/colecciones/:id/tesis", ([id], _q, cu, u) => {
  const c = coleccion(id);
  if (!!cu.tesis_id === !!cu.articulo_id) throw new Fallo(422, "validacion", "Indica una tesis o un artículo.");
  const ref = cu.tesis_id ?? cu.articulo_id;
  if (cu.tesis_id) tesisPorId(ref);
  else articuloPorId(ref);
  if (c.elementos.some((e) => e.ref === ref)) throw new Fallo(409, "duplicado", "Ya está en esta colección.");
  const e = { id: uid(), tipo: (cu.tesis_id ? "tesis" : "articulo") as "tesis" | "articulo", ref, nota: cu.nota || null, agregado_por: u.id, creado_en: ahora() };
  c.elementos.push(e);
  c.actualizado_en = ahora();
  auditar(u, "agregar", "coleccion", id, { ref });
  return elementoPub(e);
});
const elemento = (c: Col, id: string) => {
  const e = c.elementos.find((x) => x.id === id || x.ref === id);
  if (!e) throw no();
  return e;
};
ruta("PUT", "/colecciones/:id/tesis/:id", ([id, el], _q, cu) => {
  const c = coleccion(id);
  const e = elemento(c, el);
  e.nota = cu.nota || null;
  c.actualizado_en = ahora();
  return elementoPub(e);
});
ruta("DELETE", "/colecciones/:id/tesis/:id", ([id, el], _q, _c, u) => {
  const c = coleccion(id);
  const e = elemento(c, el);
  c.elementos = c.elementos.filter((x) => x !== e);
  c.actualizado_en = ahora();
  auditar(u, "quitar", "coleccion", id, { ref: e.ref });
});
ruta("GET", "/colecciones/:id/exportar.pdf", ([id], _q, _c, u) => {
  exigir(u, "coleccion:exportar");
  const c = coleccion(id);
  const els = c.elementos.map(elementoPub);
  const b: Parameters<typeof pdfTexto>[0] = [
    { texto: c.nombre, tamano: 22, negrita: true, espacio: 40 },
    ...(c.descripcion ? [{ texto: c.descripcion, tamano: 11, espacio: 4 }] : []),
    { texto: `Expediente: ${c.expediente ?? "-"}`, espacio: 18 },
    { texto: `Tesis: ${els.filter((e) => e.tesis).length}   Artículos: ${els.filter((e) => e.articulo).length}` },
    { texto: `Preparado por: ${u.nombre_completo} · ${new Date().toLocaleDateString("es-MX")}` },
    { texto: "Las tesis y los artículos son información pública: el texto proviene del Semanario Judicial de la Federación y de las publicaciones oficiales, con su liga.", tamano: 8, espacio: 12 },
    { texto: "Índice", tamano: 15, negrita: true, espacio: 24 },
    ...els.map((e, i) => ({ texto: `${i + 1}. ${e.tesis ? e.tesis.rubro : `Artículo ${e.articulo!.numero} · ${e.articulo!.ley_nombre}`}`, tamano: 9, espacio: 3 })),
  ];
  els.forEach((e, i) => {
    if (e.tesis) {
      const t = tesis.find((x) => x.id === e.tesis!.id)!;
      b.push(
        { texto: `${i + 1}. ${t.rubro}`, tamano: 12, negrita: true, espacio: 26 },
        { texto: `${t.clave} · ${t.instancia} · ${t.epoca} · Registro digital ${t.registro}`, tamano: 8.5 },
        { texto: "RESUMEN (extracto del texto oficial)", tamano: 8, negrita: true, espacio: 8 }, { texto: t.resumen, tamano: 9.5 },
        { texto: "CITA PARA EL ESCRITO", tamano: 8, negrita: true, espacio: 8 }, { texto: citaEscrito(t), tamano: 9.5 },
        ...(e.nota ? [{ texto: "NOTA DEL DESPACHO", tamano: 8, negrita: true, espacio: 8 }, { texto: e.nota, tamano: 9.5 }] : []),
        { texto: "TEXTO", tamano: 8, negrita: true, espacio: 8 }, ...t.texto.split("\n").map((p) => ({ texto: p, tamano: 9.5, espacio: 3 })),
        { texto: `Fuente: ${t.fuente_url}`, tamano: 8, espacio: 6 },
      );
    } else {
      const a = articulos.find((x) => x.id === e.articulo!.id)!;
      b.push(
        { texto: `${i + 1}. Artículo ${a.numero} · ${a.ley_nombre}`, tamano: 12, negrita: true, espacio: 26 },
        { texto: a.ubicacion ?? "", tamano: 8.5 },
        { texto: "CITA PARA EL ESCRITO", tamano: 8, negrita: true, espacio: 8 }, { texto: citaArticulo(a), tamano: 9.5 },
        ...(e.nota ? [{ texto: "NOTA DEL DESPACHO", tamano: 8, negrita: true, espacio: 8 }, { texto: e.nota, tamano: 9.5 }] : []),
        { texto: "TEXTO", tamano: 8, negrita: true, espacio: 8 }, ...a.texto.split("\n").map((p) => ({ texto: p, tamano: 9.5, espacio: 3 })),
        { texto: `Fuente: ${a.fuente_url}`, tamano: 8, espacio: 6 },
      );
    }
  });
  auditar(u, "exportar", "coleccion", id, { elementos: els.length });
  return archivo(pdfTexto(b), `${c.nombre}.pdf`);
});

// alertas
const alertasDe = (u: Usuario) => estado().alertas.filter((a) => a.usuario_id === u.id);
const alerta = (u: Usuario, id: string) => {
  const a = alertasDe(u).find((x) => x.id === id);
  if (!a) throw no();
  return a;
};
const alertaPub = ({ usuario_id: _u, ...a }: AlertaE): Alerta => ({ ...a, avisos: estado().avisos.filter((v) => v.alerta_id === a.id).length });
ruta("GET", "/alertas", (_m, _q, _c, u) => alertasDe(u).sort((a, b) => b.creado_en.localeCompare(a.creado_en)).map(alertaPub));
ruta("POST", "/alertas", (_m, _q, c, u) => {
  if ((c.tema ?? "").trim().length < 3) throw new Fallo(422, "validacion", "Escribe el tema de la alerta.");
  const a: AlertaE = { id: uid(), usuario_id: u.id, tema: c.tema.trim(), materia: c.materia || null, activa: c.activa ?? true, ultimo_envio: null, creado_en: ahora(), version: 1 };
  estado().alertas.push(a);
  auditar(u, "crear", "alerta", a.id, { tema: a.tema });
  return alertaPub(a);
});
ruta("PUT", "/alertas/:id", ([id], _q, c, u) => {
  const a = alerta(u, id);
  version(a, c.version);
  Object.assign(a, { tema: c.tema, materia: c.materia || null, activa: c.activa });
  return alertaPub(a);
});
ruta("DELETE", "/alertas/:id", ([id], _q, _c, u) => {
  alerta(u, id);
  estado().alertas = estado().alertas.filter((a) => a.id !== id);
  estado().avisos = estado().avisos.filter((v) => v.alerta_id !== id);
  auditar(u, "eliminar", "alerta", id);
});
ruta("GET", "/alertas/:id/avisos", ([id], _q, _c, u): Aviso[] => {
  alerta(u, id);
  return estado().avisos.filter((v) => v.alerta_id === id).flatMap((v) => {
    const t = tesis.find((x) => x.id === v.tesis);
    return t ? [{ id: v.id, relevancia: v.relevancia, enviado_en: v.enviado_en, creado_en: v.creado_en, tesis: resumenTesis(t) }] : [];
  });
});
ruta("GET", "/alertas/:id/vista-previa", ([id], _q, _c, u) => {
  const a = alerta(u, id);
  return coincidencias(a.tema, a.materia).map(([t, r]) => ({ tesis: resumenTesis(t), relevancia: r }));
});
// Solo demo: corre el envío semanal ahora, con las tesis del corpus que coinciden y no se han avisado.
ruta("POST", "/demo/alertas/enviar", (_m, _q, _c, u) => {
  const e = estado();
  const grupos: [AlertaE, [TesisC, number][]][] = [];
  for (const a of alertasDe(u).filter((x) => x.activa)) {
    const ya = new Set(e.avisos.filter((v) => v.alerta_id === a.id).map((v) => v.tesis));
    const nuevas = coincidencias(a.tema, a.materia, 5).filter(([t]) => !ya.has(t.id));
    nuevas.forEach(([t, r]) => e.avisos.push({ id: uid(), alerta_id: a.id, tesis: t.id, relevancia: r, enviado_en: ahora(), creado_en: ahora() }));
    a.ultimo_envio = ahora();
    if (nuevas.length) grupos.push([a, nuevas]);
  }
  if (!grupos.length) return null;
  const n = grupos.reduce((s, [, x]) => s + x.length, 0);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = `<p>Hola, ${esc(u.nombre_completo.replace(/^Lic\.\s*/, "").split(" ")[0])}. Estas son las tesis nuevas de tus temas:</p>` + grupos.map(([a, xs]) =>
    `<h3 style="color:#1e3a5f;margin:20px 0 6px">${esc(a.tema)}</h3>` + xs.map(([t]) =>
      `<p style="margin:0 0 12px"><b style="color:#1e3a5f">${esc(t.rubro)}</b><br><span style="color:#4b5563;font-size:13px">${esc(t.clave)} · ${esc(t.instancia)} · Registro digital ${t.registro}</span><br>${esc(t.resumen)}<br><a href="${t.fuente_url}" style="font-size:13px">Ver en el Semanario Judicial</a></p>`).join("")).join("");
  const c: Correo = { id: uid(), para: u.correo, asunto: `Buscador P17: ${n} tesis nueva${n === 1 ? "" : "s"} de tus temas`, html, enviado_en: ahora() };
  e.correos.unshift(c);
  return c;
});
ruta("GET", "/demo/correos", (_m, _q, _c, u) => estado().correos.filter((c) => c.para === u.correo));
ruta("POST", "/demo/restablecer", (_m, _q, _c, u) => {
  db = sembrar();
  db.sesion = db.usuarios.find((x) => x.correo === u.correo)?.id ?? null;
  return null;
});

// panel
ruta("GET", "/dashboard/resumen", (_m, _q, _c, u) => {
  const vs = vivas();
  return {
    tesis: vs.length, jurisprudencias: vs.filter((t) => t.tipo === "jurisprudencia").length, articulos: articulos.length,
    leyes: new Set(articulos.map((a) => a.ley)).size,
    tesis_nuevas_semana: vs.filter((t) => t.fecha_publicacion && Date.now() - Date.parse(t.fecha_publicacion) < 7 * 864e5).length,
    colecciones: colecciones().length, alertas_activas: alertasDe(u).filter((a) => a.activa).length,
    fuentes: { tesis: true, articulo: true, expediente: true, contrato: true },
    busquedas_recientes: estado().busquedas.filter((b) => b.usuario_id === u.id && !b.oculta).slice(0, 6),
    colecciones_recientes: colecciones().sort((a, b) => b.actualizado_en.localeCompare(a.actualizado_en)).slice(0, 4).map(resumenCol),
    tesis_recientes: [...vs].sort((a, b) => (b.fecha_publicacion ?? "").localeCompare(a.fecha_publicacion ?? "") || b.registro - a.registro).slice(0, 5).map(resumenTesis),
  };
});
ruta("GET", "/auditoria", (_m, q, _c, u) => {
  exigir(u, "auditoria:ver");
  const xs = estado().auditoria.filter((a) => (!q.accion || a.accion === q.accion) && (!q.usuario_id || a.usuario_id === q.usuario_id));
  const p = Number(q.pagina ?? 1);
  const l = Number(q.limite ?? 50);
  return { elementos: xs.slice((p - 1) * l, p * l), total: xs.length, pagina: p, limite: l };
});

// ------------------------------------------------------------------ transporte

const responder = (est: number, datos: unknown): Respuesta => ({ estado: est, datos: datos == null ? datos : JSON.parse(JSON.stringify(datos)) });

export const transporteDemo: Transporte = async (p: Peticion) => {
  await Promise.all([cargar(), dormir(60 + Math.random() * 90)]);
  const e = estado();
  const q = Object.fromEntries(Object.entries(p.query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));
  if (p.ruta === "/auth/login") {
    const c = p.cuerpo as { correo: string; contrasena: string };
    const u = e.usuarios.find((x) => x.correo === c.correo.trim().toLowerCase() && x.activo);
    if (!u || c.contrasena !== CONTRASENA_DEMO) return responder(401, { codigo: "credenciales_invalidas", mensaje: "Correo o contraseña incorrectos." });
    e.sesion = u.id;
    u.ultimo_login = ahora();
    auditar(u, "login", "usuario", u.id);
    guardar();
    return responder(200, { access_token: `demo.${u.id}`, expira_en_segundos: 900, debe_configurar_2fa: false });
  }
  if (p.ruta === "/auth/refresh")
    return e.sesion ? responder(200, { access_token: `demo.${e.sesion}`, expira_en_segundos: 900, debe_configurar_2fa: false }) : responder(401, { codigo: "no_autenticado", mensaje: "No hay sesión." });
  if (p.ruta === "/auth/recuperar") return responder(202, null);
  const u = e.usuarios.find((x) => x.id === e.sesion && x.activo);
  if (!u) return responder(401, { codigo: "no_autenticado", mensaje: "Sesión inválida o expirada." });
  for (const [metodo, re, fn] of rutas) {
    if (metodo !== p.metodo) continue;
    const m = re.exec(p.ruta);
    if (!m) continue;
    try {
      const r = await fn(m.slice(1).map(decodeURIComponent), q, p.cuerpo, u, p);
      guardar();
      if (r && typeof r === "object" && "__archivo" in r) return { estado: 200, datos: null, archivo: (r as { __archivo: { blob: Blob; nombre: string } }).__archivo };
      return responder(r === undefined ? 204 : p.metodo === "POST" && !p.ruta.startsWith("/demo") ? 201 : 200, r ?? null);
    } catch (x) {
      guardar();
      if (x instanceof Fallo) return responder(x.estado, { codigo: x.codigo, mensaje: x.message, detalle: x.detalle });
      console.error(x);
      return responder(500, { codigo: "error", mensaje: "Error en la demo." });
    }
  }
  return responder(404, { codigo: "no_encontrado", mensaje: "Ruta no encontrada." });
};
