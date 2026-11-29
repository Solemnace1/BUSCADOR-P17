import { citaArticulo, citaEscrito, citaFicha, fragmento, puntaje, referenciaDirecta } from "@/demo/motor";
import { normalizar } from "@/demo/analizador";

describe("motor de la demo (mismo algoritmo que backend/app/busqueda/motor.py)", () => {
  it("reconoce referencias directas", () => {
    expect(referenciaDirecta("artículo 19 constitucional")).toEqual({ ley: "CPEUM", numero: "19" });
    expect(referenciaDirecta("Art. 167 bis del Código Nacional de Procedimientos Penales")).toEqual({ ley: "CNPP", numero: "167 Bis" });
    expect(referenciaDirecta("articulo 123 del codigo penal federal")).toEqual({ ley: "CPF", numero: "123" });
    expect(referenciaDirecta("19 constitucional")).toEqual({ ley: "CPEUM", numero: "19" });
    expect(referenciaDirecta("2022194")).toEqual({ registro: 2022194 });
    expect(referenciaDirecta("prisión preventiva")).toBeNull();
  });

  it("puntúa más alto lo que coincide", () => {
    const alto = puntaje("defensa adecuada", normalizar("la defensa adecuada exige"), "defensa adecuada", 0.4);
    const bajo = puntaje("defensa adecuada", normalizar("arrendamiento en pesos"), "", 0.05);
    expect(alto).toBeGreaterThan(80);
    expect(bajo).toBeLessThan(20);
  });

  it("arma citas iguales a las del servidor", () => {
    const t = { clave: "1a./J. 1/2024 (11a.)", instancia: "Pleno", epoca: "Undécima Época", registro: 1, rubro: "RUBRO.", tipo: "aislada",
      fuente: "Semanario Judicial de la Federación.", materias: ["penal", "comun"] };
    expect(citaEscrito(t)).toBe('Sirve de apoyo la tesis aislada 1a./J. 1/2024 (11a.), emitida por el Pleno de la Suprema Corte de Justicia de la Nación, publicada en el Semanario Judicial de la Federación, Undécima Época, registro digital 1, de rubro: "RUBRO."');
    expect(citaFicha(t)).toContain("Materia(s): Penal, Común");
    expect(citaArticulo({ numero: "19", ley_nombre: "Constitución Política de los Estados Unidos Mexicanos", ambito: "federal", ultima_reforma: "2024-12-31" }))
      .toBe("Artículo 19 de la Constitución Política de los Estados Unidos Mexicanos (texto vigente; última reforma publicada en el Diario Oficial de la Federación el 31 de diciembre de 2024).");
    expect(citaArticulo({ numero: "5", ley_nombre: "Código Penal del Estado de Chihuahua", ambito: "chihuahua", ultima_reforma: null })).toBe("Artículo 5 del Código Penal del Estado de Chihuahua.");
  });

  it("muestra el trozo donde coincide", () => {
    const f = fragmento("A ".repeat(200) + "la prisión preventiva oficiosa " + "B ".repeat(200), "prision preventiva");
    expect(f).toContain("prisión preventiva");
    expect(f.startsWith("…") && f.endsWith("…")).toBe(true);
  });
});
