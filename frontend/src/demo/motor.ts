/* Motor de búsqueda de la demo: el mismo algoritmo de backend/app/busqueda/motor.py
 * (cobertura de palabras + similitud de vectores + bonos por frase exacta y por rubro, y
 * referencias directas a artículos o registros), corriendo en el navegador. */

import { normalizar, vector } from "./analizador";

const VACIAS = new Set(
  ("el la los las un una unos unas de del al a en y o u que se por para con sin su sus lo le les este esta " +
    "es son ser como cuando cual donde mas pero si no ni hay debe deben puede pueden procede tiene").split(" "),
);

export function palabras(q: string): string[] {
  return (normalizar(q).match(/[a-z0-9]+/g) ?? []).filter((w) => !VACIAS.has(w) && (w.length > 2 || /^\d+$/.test(w))).map((w) => w.slice(0, 6));
}

export function cobertura(ws: string[], texto: string): number {
  return ws.length ? ws.filter((w) => texto.includes(w)).length / ws.length : 0;
}

/** Puntaje sin tope, para ordenar; la relevancia que se muestra se topa en 99. */
export function puntaje(q: string, textoNorm: string, rubroNorm: string, similitud: number): number {
  const ws = palabras(q);
  const sem = Math.max(0, Math.min(1, similitud / 0.5));
  const frase = normalizar(q);
  let bono = frase.length > 6 && textoNorm.includes(frase) ? 0.15 : 0;
  bono += 0.2 * cobertura(ws, rubroNorm);
  return Math.max(1, 100 * (0.55 * cobertura(ws, textoNorm) + 0.4 * sem + bono));
}

export const similitud = (a: number[], b: number[]) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

const LEYES_ALIAS: [string, string][] = Object.entries({
  constitucion: "CPEUM", constitucional: "CPEUM", cpeum: "CPEUM", cnpp: "CNPP", "codigo nacional de procedimientos penales": "CNPP",
  "codigo nacional": "CNPP", cpf: "CPF", "codigo penal federal": "CPF", cpchih: "CPCHIH", "codigo penal de chihuahua": "CPCHIH",
  "codigo penal del estado de chihuahua": "CPCHIH",
} as Record<string, string>).sort((a, b) => b[0].length - a[0].length);

export type Referencia = { registro: number } | { ley: string; numero: string } | null;

export function referenciaDirecta(q: string): Referencia {
  const n = normalizar(q);
  let m = /\bregistro(?: digital)?\s*(\d{6,8})\b/.exec(n) ?? /^\s*(\d{7})\s*$/.exec(n);
  if (m) return { registro: Number(m[1]) };
  m = /\b(?:articulo|art\.?)\s*(\d{1,4}(?:\s*(?:bis|ter|quater))?)\b(?:\s*(?:de la|del|de)?\s*)(.*)$/.exec(n);
  if (m) {
    const numero = m[1].replace(/\s+/g, " ").replace("bis", "Bis").replace("ter", "Ter").replace("quater", "Quáter");
    const ley = LEYES_ALIAS.find(([alias]) => m![2].includes(alias));
    if (ley) return { ley: ley[1], numero };
  }
  m = /\b(\d{1,4})\s*(constitucional|cnpp|cpf)\b/.exec(n);
  if (m) return { ley: { constitucional: "CPEUM", cnpp: "CNPP", cpf: "CPF" }[m[2]]!, numero: m[1] };
  return null;
}

export function fragmento(texto: string, consulta: string, ancho = 140): string {
  const plano = texto.replace(/\s+/g, " ").trim();
  const n = normalizar(plano);
  const q = normalizar(consulta);
  let i = n.indexOf(q);
  if (i < 0) {
    const ws = (q.match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3).sort((a, b) => b.length - a.length);
    i = ws.map((w) => n.indexOf(w.slice(0, 7))).find((x) => x >= 0) ?? 0;
  }
  let ini = Math.max(0, i - ancho / 2);
  const fin = Math.min(plano.length, ini + ancho * 2);
  ini = ini ? plano.lastIndexOf(" ", ini) + 1 : 0;
  return (ini ? "…" : "") + plano.slice(ini, fin).trim() + (fin < plano.length ? "…" : "");
}

// ------------------------------------------------------------------ citas (igual que backend/app/busqueda/citas.py)

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function organo(i: string) {
  if (i === "Pleno") return "el Pleno de la Suprema Corte de Justicia de la Nación";
  if (i === "Primera Sala" || i === "Segunda Sala") return `la ${i} de la Suprema Corte de Justicia de la Nación`;
  if (i.toLowerCase().startsWith("tribunales colegiados")) return "Tribunales Colegiados de Circuito";
  if (i.toLowerCase().startsWith("pleno")) return `el ${i}`;
  return i;
}

export interface TesisCita {
  clave: string;
  instancia: string;
  epoca: string;
  registro: number;
  rubro: string;
  tipo: string;
  fuente: string;
  materias: string[];
}

export function citaEscrito(t: TesisCita): string {
  const tipo = t.tipo === "jurisprudencia" ? "la jurisprudencia" : "la tesis aislada";
  const fuente = t.fuente.replace(/\.$/, "");
  const art = /^semanario/i.test(fuente) ? "el " : /^gaceta/i.test(fuente) ? "la " : "";
  return `Sirve de apoyo ${tipo} ${t.clave}, emitida por ${organo(t.instancia)}, publicada en ${art}${fuente}, ${t.epoca}, registro digital ${t.registro}, de rubro: "${t.rubro.replace(/\.$/, "")}."`;
}

export function citaFicha(t: TesisCita): string {
  return [
    `Registro digital: ${t.registro}`, `Instancia: ${t.instancia}`, t.epoca,
    `Materia(s): ${t.materias.map((m) => (m === "comun" ? "Común" : m[0].toUpperCase() + m.slice(1))).join(", ") || "-"}`, `Tesis: ${t.clave}`, `Fuente: ${t.fuente}`,
    `Tipo: ${t.tipo === "jurisprudencia" ? "Jurisprudencia" : "Aislada"}`, "", t.rubro,
  ].join("\n");
}

export function citaArticulo(a: { numero: string; ley_nombre: string; ambito: string; ultima_reforma: string | null }): string {
  let nota = "";
  if (a.ultima_reforma) {
    const [y, m, d] = a.ultima_reforma.split("-").map(Number);
    const medio = a.ambito === "chihuahua" ? "el Periódico Oficial del Estado" : "el Diario Oficial de la Federación";
    nota = ` (texto vigente; última reforma publicada en ${medio} el ${d} de ${MESES[m - 1]} de ${y})`;
  }
  const de = /^(constitución|ley)\b/i.test(a.ley_nombre) ? "de la" : "del";
  return `Artículo ${a.numero} ${de} ${a.ley_nombre}${nota}.`;
}

export { normalizar, vector };
