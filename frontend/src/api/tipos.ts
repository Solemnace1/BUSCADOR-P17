// Tipos que reflejan los esquemas de la API (backend/app/schemas.py).

export type Rol = "abogado" | "asistente";
export type Fuente = "tesis" | "articulo" | "expediente" | "contrato";
export type TipoTesis = "jurisprudencia" | "aislada";

export interface Pagina<T> {
  elementos: T[];
  total: number;
  pagina: number;
  limite: number;
}

export interface Token {
  access_token: string;
  expira_en_segundos: number;
  debe_configurar_2fa: boolean;
}

export interface Usuario {
  id: string;
  nombre_completo: string;
  correo: string;
  rol: Rol;
  activo: boolean;
  totp_activo: boolean;
  ultimo_login: string | null;
  preferencias_alertas: Record<string, boolean>;
}

export interface Sesion {
  id: string;
  creado_en: string;
  expira_en: string;
  ip: string | null;
  user_agent: string | null;
  actual: boolean;
}

export interface Resultado {
  fuente: Fuente;
  id: string;
  titulo: string;
  subtitulo: string;
  resumen: string | null;
  resumen_origen: string | null;
  fragmento: string;
  relevancia: number;
  etiquetas: string[];
  url: string | null;
  cita: string | null;
}

export interface RespuestaBusqueda {
  resultados: Resultado[];
  total: number;
  por_fuente: Record<Fuente, number>;
  fuentes_no_disponibles: string[];
  pagina: number;
  limite: number;
  busqueda_id: string | null;
}

export interface Sugerencia {
  tipo: "historial" | "tesis" | "articulo";
  texto: string;
  id: string | null;
}

export interface TesisResumen {
  id: string;
  registro: number;
  clave: string;
  rubro: string;
  resumen: string;
  resumen_origen: "ia" | "extracto";
  materias: string[];
  instancia: string;
  epoca: string;
  anio: number | null;
  tipo: TipoTesis;
  fuente_url: string;
}

export interface TesisDetalle extends TesisResumen {
  texto: string;
  precedentes: string | null;
  fecha_publicacion: string | null;
  fuente: string;
  cita_escrito: string;
  cita_ficha: string;
  colecciones: string[];
}

export interface Relacionada {
  tesis: TesisResumen;
  relevancia: number;
}

export interface Articulo {
  id: string;
  ley: string;
  ley_nombre: string;
  ambito: "federal" | "chihuahua";
  materia: string;
  numero: string;
  ubicacion: string | null;
  texto: string;
  ultima_reforma: string | null;
  fuente_url: string;
}

export interface ArticuloDetalle extends Articulo {
  cita: string;
  anterior: string | null;
  siguiente: string | null;
  colecciones: string[];
}

export interface Ley {
  ley: string;
  ley_nombre: string;
  ambito: string;
  articulos: number;
  ultima_reforma: string | null;
  fuente_url: string;
}

export interface ColeccionResumen {
  id: string;
  nombre: string;
  descripcion: string | null;
  expediente: string | null;
  expediente_id: string | null;
  elementos_count: number;
  creado_por: string;
  creado_en: string;
  actualizado_en: string;
  version: number;
}

export interface Elemento {
  id: string;
  tipo: "tesis" | "articulo";
  nota: string | null;
  agregado_por: string;
  creado_en: string;
  tesis: TesisResumen | null;
  articulo: Articulo | null;
}

export interface ColeccionDetalle extends ColeccionResumen {
  elementos: Elemento[];
}

export interface Alerta {
  id: string;
  tema: string;
  materia: string | null;
  activa: boolean;
  ultimo_envio: string | null;
  creado_en: string;
  version: number;
  avisos: number;
}

export interface Aviso {
  id: string;
  relevancia: number;
  enviado_en: string | null;
  creado_en: string;
  tesis: TesisResumen;
}

export interface BusquedaGuardada {
  id: string;
  consulta: string;
  filtros: Record<string, unknown>;
  resultados_count: number;
  creado_en: string;
}

export interface Resumen {
  tesis: number;
  jurisprudencias: number;
  articulos: number;
  leyes: number;
  tesis_nuevas_semana: number;
  colecciones: number;
  alertas_activas: number;
  fuentes: Record<string, boolean>;
  busquedas_recientes: BusquedaGuardada[];
  colecciones_recientes: ColeccionResumen[];
  tesis_recientes: TesisResumen[];
}

export interface RegistroAuditoria {
  id: string;
  usuario_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  expediente_id: string | null;
  detalle: Record<string, unknown>;
  ip: string | null;
  creado_en: string;
}

export interface ErrorApi {
  codigo: string;
  mensaje: string;
  detalle: unknown;
}
