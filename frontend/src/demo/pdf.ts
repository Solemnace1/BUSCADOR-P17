/* Generador mínimo de PDF de texto (Helvetica, carta) para la carpeta que exporta la demo.
 * En producción la arma el servidor con ReportLab. */

export function pdfTexto(bloques: { texto: string; tamano?: number; negrita?: boolean; espacio?: number }[]): Blob {
  const esc = (t: string) =>
    [...t]
      .map((ch) => {
        const c = ch.charCodeAt(0);
        if (ch === "(" || ch === ")" || ch === "\\") return `\\${ch}`;
        if (c > 255) return ch === "—" || ch === "–" ? "-" : ch === "…" ? "..." : ch === "«" || ch === "»" || ch === "“" || ch === "”" ? '"' : ch === "‘" || ch === "’" ? "'" : "?";
        return c > 126 ? `\\${c.toString(8).padStart(3, "0")}` : ch;
      })
      .join("");
  const ancho = (t: string, tam: number) => t.length * tam * 0.5;
  const paginas: string[] = [];
  let actual = "";
  let y = 740;
  const nueva = () => {
    if (actual) paginas.push(actual);
    actual = "";
    y = 740;
  };
  for (const b of bloques) {
    const tam = b.tamano ?? 10;
    const fuente = b.negrita ? "/F2" : "/F1";
    y -= b.espacio ?? 0;
    // ajuste de línea simple por ancho aproximado
    const palabras = b.texto.split(/\s+/);
    let linea = "";
    const lineas: string[] = [];
    for (const p of palabras) {
      const prueba = linea ? `${linea} ${p}` : p;
      if (ancho(prueba, tam) > 480 && linea) {
        lineas.push(linea);
        linea = p;
      } else linea = prueba;
    }
    if (linea) lineas.push(linea);
    for (const l of lineas) {
      if (y < 60) nueva();
      actual += `BT ${fuente} ${tam} Tf 60 ${y} Td (${esc(l)}) Tj ET\n`;
      y -= tam * 1.45;
    }
  }
  nueva();
  const objs: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  const kids: number[] = [];
  for (const c of paginas) {
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    const cont = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${cont} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    kids.push(objs.length);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Blob([Uint8Array.from(out, (ch) => ch.charCodeAt(0) & 0xff)], { type: "application/pdf" });
}
