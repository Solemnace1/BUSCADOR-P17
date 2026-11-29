// Etiquetas legibles (en español; se traducen con t()).
import type { Fuente } from "@/api/tipos";

export const FUENTES: Record<Fuente, string> = {
  tesis: "Tesis y jurisprudencia",
  articulo: "Leyes",
  expediente: "Expedientes",
  contrato: "Contratos",
};
export const FUENTE_CORTA: Record<Fuente, string> = { tesis: "Tesis", articulo: "Ley", expediente: "Expediente", contrato: "Contrato" };

export const MATERIAS: Record<string, string> = {
  penal: "Penal",
  civil: "Civil",
  familiar: "Familiar",
  laboral: "Laboral",
  administrativa: "Administrativa",
  constitucional: "Constitucional",
  comun: "Común",
};

export const INSTANCIAS: Record<string, string> = {
  pleno: "Pleno de la SCJN",
  salas: "Salas de la SCJN",
  plenos_regionales: "Plenos Regionales",
  tribunales_colegiados: "Tribunales Colegiados",
};

export const EPOCAS = ["Duodécima Época", "Undécima Época", "Décima Época"];

export const ACCIONES: Record<string, string> = {
  buscar: "Buscó",
  ver: "Consultó",
  crear: "Creó",
  editar: "Editó",
  agregar: "Guardó en colección",
  quitar: "Quitó de colección",
  exportar: "Exportó",
  eliminar: "Eliminó",
  importar: "Importó",
  login: "Inició sesión",
  login_fallido: "Intento fallido",
  logout: "Cerró sesión",
  cambiar_permisos: "Cambió permisos",
  reuso_refresh: "Sesión sospechosa",
};

export const ENTIDADES: Record<string, string> = {
  busqueda: "búsqueda",
  tesis: "tesis",
  articulo: "artículo",
  coleccion: "colección",
  alerta: "alerta",
  corpus: "corpus",
  usuario: "usuario",
};
