// Control de calidad de fotos, producto por producto: carga, resolución real y proporción.
// Uso: node server/pruebas/fotos.js <raiz> <salida.json>
// Lee solo la cabecera de cada imagen (no descarga la foto completa).
const fs = require("fs"), path = require("path");
const [raiz = ".", salida] = process.argv.slice(2);
const cat = JSON.parse(fs.readFileSync(path.join(raiz, "catalogo.json"), "utf8"));
const base = "https://drshpjairoro-spec.github.io/mi-tienda-web/";

function dims(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), t: "png" };
  if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") {
    const f = buf.slice(12, 16).toString();
    if (f === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, t: "webp" };
    if (f === "VP8L") { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, t: "webp" }; }
    if (f === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), t: "webp" };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), t: "jpg" };
      i += 2 + len;
    }
  }
  return null;
}

async function medir(u) {
  if (!/^https?:/.test(u)) {
    const ruta = path.join(raiz, u.split("?")[0]);
    if (!fs.existsSync(ruta)) return { error: "no existe" };
    const fd = fs.openSync(ruta, "r"), b = Buffer.alloc(65536); const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    const d = dims(b.slice(0, n)); return d ? { ...d, kb: Math.round(fs.statSync(ruta).size / 1024) } : { error: "formato" };
  }
  const url = u.split("?")[0]; // tamaño original: sin ?width
  for (let intento = 0; intento < 2; intento++) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch(url, { signal: ctl.signal, headers: { Accept: "image/jpeg,image/png,image/*;q=0.8", Range: "bytes=0-131071" } });
      if (!res.ok && res.status !== 206) return { error: `HTTP ${res.status}` };
      const lector = res.body.getReader(); let partes = [], total = 0;
      while (total < 131072) { const { done, value } = await lector.read(); if (done) break; partes.push(value); total += value.length; const d = dims(Buffer.concat(partes)); if (d) { ctl.abort(); clearTimeout(t); return d; } }
      ctl.abort(); clearTimeout(t);
      const d = dims(Buffer.concat(partes)); return d || { error: "formato" };
    } catch (e) { clearTimeout(t); if (intento) return { error: e.name === "AbortError" ? "tiempo" : "red" }; }
  }
}

(async () => {
  const tareas = [];
  for (const p of cat.productos) {
    const fotos = [...new Set([p.imagen_principal, ...(p.galeria || [])].filter(Boolean))];
    fotos.forEach((f, i) => tareas.push({ id: p.id, vertical: p.vertical, categoria: p.categoria, i, f }));
  }
  const res = new Array(tareas.length); let sig = 0, hechas = 0;
  await Promise.all(Array.from({ length: 14 }, async () => {
    while (sig < tareas.length) { const k = sig++; res[k] = { ...tareas[k], ...(await medir(tareas[k].f)) }; if (++hechas % 400 === 0) console.log(`  ${hechas}/${tareas.length}`); }
  }));
  const ok = res.filter((r) => r.w), err = res.filter((r) => !r.w);
  const tipo = (r) => { const a = r.w / r.h; return a > 1.15 ? "horizontal" : a < 0.72 ? "vertical alta" : a < 0.9 ? "retrato 4:5" : "cuadrada"; };
  const resumen = {};
  for (const r of ok) { const k = `${r.vertical} · ${tipo(r)}`; resumen[k] = (resumen[k] || 0) + 1; }
  const baja = ok.filter((r) => Math.max(r.w, r.h) < 800);
  console.log(`fotos: ${res.length} | cargan: ${ok.length} | fallan: ${err.length} | baja resolución (<800 px): ${baja.length}`);
  console.log("proporciones:", resumen);
  if (err.length) console.log("fallas:", err.slice(0, 10).map((r) => `${r.id} #${r.i} ${r.error}`).join(" | "));
  if (baja.length) console.log("baja res:", baja.slice(0, 10).map((r) => `${r.id} #${r.i} ${r.w}x${r.h}`).join(" | "));
  if (salida) fs.writeFileSync(salida, JSON.stringify(res));
})();
