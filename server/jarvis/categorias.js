"use strict";
/* Clasifica cada producto con el árbol de data/mapa-categorias.json y le pone cat, subcat, grupo, color y nombre.
   Es el único lugar donde se decide la categoría: lo usan precios-propios.js (después del scraper) y el panel.
   Orden de decisión: lo que el dueño asignó a mano → Deportivo → colección específica → colección general → tipo del proveedor.
   Uso:  node server/jarvis/categorias.js [raiz]   → imprime la tabla de diseños por categoría (no escribe nada) */
const fs = require("fs"), path = require("path");

const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const aSlug = (s) => sinTildes(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const leerJson = (ruta, def) => { try { return JSON.parse(fs.readFileSync(ruta, "utf8").replace(/^\uFEFF/, "")); } catch { return def; } };

function cargarReglas(raiz) {
  const f = (x) => path.join(raiz, "data", x);
  const mapa = leerJson(f("mapa-categorias.json"), null);
  if (!mapa || !Array.isArray(mapa.arbol)) throw new Error("Falta data/mapa-categorias.json");
  const revision = leerJson(f("revision.json"), {}), manual = leerJson(f("categorias-manual.json"), {});
  return { mapa: { colecciones: [], productos: {}, tipos: {}, repetidos: {}, nombres: {}, nombres_gorras: {}, secciones_gorras: {}, ...mapa },
    manual: { grupos: {}, ...manual }, revision: { refs_fuera: [], fuera: {}, colecciones_fuera: [], no_publicable: {}, a_revision: {}, decisiones: {}, ...revision } };
}

/* ---------- Referencia, grupo y color ---------- */
// "Camiseta 528002 Oversize Blanca" → 528002 · "Pantaloneta ... Ref. PAN08" → PAN08 · "Camiseta 528001*1" → 528001*1
function referencia(titulo) {
  const t = String(titulo || "");
  const m = /\bRef\.?\s*([A-Za-z0-9][\w*/-]*(?:\s+V\d\b)?)/i.exec(t)
    || /\b((?=[A-Z0-9*-]*\d)(?=[A-Z0-9*-]{3})(?!\d+ML\b)[A-Z0-9]+(?:[-*][A-Z0-9]+)*(?:\s+V\d\b)?)(?![\w*])/.exec(t);
  return m ? m[1].replace(/\s+/g, " ").toUpperCase() : "";
}
const COLORES = ["Verde Grisáceo", "Verde Militar", "Verde Oscuro", "Verde Oliva", "Verde Claro", "Verde Gris", "Gris Verde", "Gris Azulado", "Té Verde", "Azul Oscuro", "Azul Claro", "Azul Crema", "Azul Rey", "Azul/ Gris",
  "Gris Oscuro", "Gris Claro", "Café Oscuro", "Café Claro", "Blanco/crema", "Negro", "Blanco", "Crema", "Gris", "Azul", "Verde", "Rojo", "Café", "Beige", "Khaki", "Apricot", "Albaricoque", "Arena", "Sand", "Menta", "Rosado", "Amarillo", "Naranja", "Morado", "Vino", "Lemon", "Turquesa"];
const ALIAS_COLOR = { negra: "Negro", blanca: "Blanco", roja: "Rojo", rosada: "Rosado", rosa: "Rosado", amarilla: "Amarillo", morada: "Morado", cream: "Crema", cafe: "Café", caqui: "Khaki", sand: "Arena", sandy: "Arena", albaricoque: "Apricot", "azul/ gris": "Azul grisáceo", "blanco/crema": "Crema" };
const TALLA = /^(?:\d{0,2}X{0,4}[SML]|X{2,4}L|talla [uú]nica.*|[uú]nica|\d{1,3}(?:[.,]5)?(?:\s*(?:EUR?|COL|US|ML))?)$/i;
const INGLES = { black: "Negro", white: "Blanco", red: "Rojo", blue: "Azul", navy: "Azul oscuro", green: "Verde", grey: "Gris", gray: "Gris", brown: "Café", pink: "Rosado", yellow: "Amarillo", orange: "Naranja", purple: "Morado", "grey blue": "Gris azulado", khaki: "Caqui", apricot: "Durazno", lemon: "Limón", wine: "Vinotinto", vino: "Vinotinto", "vino tinto": "Vinotinto", naranjado: "Naranja", kakhi: "Caqui", "olive green": "Verde oliva", "dark green": "Verde oscuro", "black dark green": "Negro y verde oscuro" };
const canonico = (c) => { // "Negro/café" → "Negro y café"; "Grey blue" → "Gris azulado"
  const partes = String(c).split("/").map((x) => x.trim()).filter(Boolean).map(unColor).filter((x, i, a) => a.indexOf(x) === i);
  return partes.length > 1 && !ALIAS_COLOR[sinTildes(c)] ? `${partes[0]} y ${partes.slice(1).join(" y ").toLowerCase()}` : ALIAS_COLOR[sinTildes(c)] && partes.length > 1 ? ALIAS_COLOR[sinTildes(c)] : partes[0] || "";
};
const unColor = (c) => { const k = sinTildes(c); if (INGLES[k]) return INGLES[k]; if (ALIAS_COLOR[k]) return ALIAS_COLOR[k]; const x = COLORES.find((y) => sinTildes(y) === k); let r = ALIAS_COLOR[sinTildes(x)] || x || String(c).trim(); r = INGLES[sinTildes(r)] || r; return r.charAt(0).toUpperCase() + r.slice(1).toLowerCase(); };
// "Verde / M", "M / Verde" o "Negro / 40 COL / 41 EU" → Verde / Negro. "S" → sin color.
const colorVariante = (talla) => { const partes = String(talla || "").split(/\s+\/\s+/).map((x) => x.trim()).filter(Boolean); const c = partes.find((x) => !TALLA.test(x)); return partes.length > 1 && c ? canonico(c) : ""; };
function colorTitulo(titulo) {
  const t = ` ${sinTildes(titulo)} `; let mejor = "", pos = -1;
  for (const c of [...COLORES, ...Object.keys(ALIAS_COLOR)]) { const i = t.search(new RegExp(`(?<![\\w])${sinTildes(c).replace(/[/]/g, "\\/")}(?![\\w])`)); if (i >= 0 && (c.length > mejor.length)) { mejor = c; pos = i; } }
  return pos >= 0 ? canonico(mejor) : "";
}
const esGorra = (p) => p.categoria === "Gorras";
function colorDe(p) {
  if (esGorra(p) || p.categoria === "Perfumes") return null;
  const s = new Set((p.variantes || []).map((v) => colorVariante(v.talla)).filter(Boolean));
  if (s.size === 1) return [...s][0];
  return colorTitulo(p.titulo) || (s.size ? [...s][0] : null);
}
// Todos los colores de una misma referencia comparten grupo; cada gorra es un diseño aparte.
function grupoDe(p, mapa) {
  if (esGorra(p) || p.categoria === "Perfumes") return mapa.repetidos[p.id] || p.id;
  const prenda = aSlug(String(p.titulo).split(/\s+/)[0]), ref = referencia(p.titulo);
  if (ref) return `${prenda}-${ref.toLowerCase().replace(/\*/g, "x").replace(/[^a-z0-9]+/g, "-")}`;
  const sinColor = String(p.titulo).split(/\s+/).filter((w) => !w.split("/").every((x) => COLORES.some((c) => sinTildes(c) === sinTildes(x)) || ALIAS_COLOR[sinTildes(x)])).join(" ");
  return aSlug(sinColor.replace(/\bpara (hombre|mujer|niños?)\b/i, "")) || p.id;
}

/* ---------- Categoría ---------- */
const existe = (arbol, cat, subcat) => { const c = arbol.find((x) => x.id === cat); return !!c && (!subcat || (c.sub || []).some((s) => s.id === subcat)); };
// Dentro de Deportivo, el proveedor separa por tipo de prenda.
function subDeportivo(p) {
  const t = sinTildes(`${p.subcategoria} ${p.titulo}`);
  if (/\bpara mujer\b/.test(t)) return "mujer";
  for (const x of [p.subcategoria, p.titulo]) { const y = sinTildes(x); if (/camiseta/.test(y)) return "camisetas"; if (/pantaloneta/.test(y)) return "pantalonetas"; if (/sudadera/.test(y)) return "sudaderas"; if (/conjunto/.test(y)) return "conjuntos"; }
  return null;
}
function asignar(p, { mapa, manual }) {
  const { arbol } = mapa, g = grupoDe(p, mapa), m = manual.grupos[g] || manual.grupos[p.id];
  if (m && existe(arbol, m.cat, m.subcat)) return { cat: m.cat, subcat: m.subcat || null };
  if (esGorra(p)) {
    const seccion = String(p.subcategoria || "").split(" · ")[0], s = mapa.secciones_gorras[aSlug(seccion)];
    return s ? { cat: "gorras", subcat: s } : { cat: null, subcat: null };
  }
  const suyas = new Set(mapa.productos[p.id] || []);
  if (suyas.has("ropa-deportiva-mujer")) return { cat: "deportivo", subcat: "mujer" };
  if (suyas.has("deportivo")) return { cat: "deportivo", subcat: subDeportivo(p) };
  for (const c of mapa.colecciones) if (suyas.has(c.handle) && c.cat) return { cat: c.cat, subcat: c.subcat || null }; // ya vienen de específica a general
  const tipo = mapa.tipos[aSlug(p.subcategoria)];
  if (!tipo) return { cat: null, subcat: null };
  if (tipo.cat === "deportivo") return { cat: "deportivo", subcat: tipo.subcat || subDeportivo(p) };
  if (tipo.titulo) { // tipo general ("Camisetas", "Chaquetas"): el título del proveedor dice cuál de sus grupos es
    const t = sinTildes(p.titulo), r = tipo.titulo.find((x) => new RegExp(x.re).test(t));
    if (r) return { cat: r.cat, subcat: r.subcat || null };
    if (!tipo.cat) return { cat: null, subcat: null };
  }
  return { cat: tipo.cat, subcat: tipo.subcat || null };
}

/* ---------- Nombre de vitrina ---------- */
const NOMBRE_SUB = { "camisetas-oversize": "Camiseta oversize", "camisetas-estampadas": "Camiseta estampada", camisas: "Camisa", polos: "Polo", buzos: "Buzo", chaquetas: "Chaqueta", jeans: "Jean", pantalones: "Pantalón", bermudas: "Bermuda", correas: "Correa", morrales: "Morral",
  "deportivo/camisetas": "Camiseta deportiva", "deportivo/pantalonetas": "Pantaloneta deportiva", "deportivo/sudaderas": "Sudadera deportiva", "deportivo/conjuntos": "Conjunto deportivo" };
const limpiarTitulo = (t) => String(t || "").replace(/\bRef\.?\s*\S+(\s+V\d\b)?/gi, "").replace(/\s*\b(1\.1|r[eé]plica|aaa)\b/gi, "").replace(/\b(?:[A-Z]{1,5}\d{2,}[A-Z]?|\d{2,}[A-Z]\d{2,}(?:-\d+)?|\d{4,})(?:[*-]\d+)?\b/g, "").replace(/\s+para (hombre|mujer)\b/i, "").replace(/\s{2,}/g, " ").trim();
// "Azul Oscuro" completo, no solo "Azul": si no, queda "Camiseta básica oscuro".
const quitarColores = (t) => COLORES.filter((c) => c.includes(" ")).sort((a, b) => b.length - a.length).reduce((x, c) => x.replace(new RegExp(`(?<!\\p{L})${c}(?!\\p{L})`, "giu"), ""), t).replace(/\s{2,}/g, " ").trim();
const esColor = (w) => COLORES.some((c) => sinTildes(c) === sinTildes(w)) || !!ALIAS_COLOR[sinTildes(w)]; // "blanco/rojo" también
function nombreDe(p, { mapa }) {
  const ref = referencia(p.titulo);
  if (esGorra(p)) { const n = mapa.nombres_gorras[ref] || limpiarTitulo(p.titulo).replace(/^gorra\s+/i, "") || "Gorra"; const m = n === n.toUpperCase() ? n.toLowerCase().replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase()) : n; return ref ? `${m} · Ref. ${ref}` : m; }
  if (p.categoria === "Perfumes") return limpiarTitulo(p.titulo);
  if (mapa.nombres[ref]) return mapa.nombres[ref];
  const s = NOMBRE_SUB[`${p.cat}/${p.subcat}`] || NOMBRE_SUB[p.subcat];
  if (s) return s === "Bermuda" && /^pantaloneta/i.test(p.titulo) ? "Pantaloneta" : s;
  const color = colorDe(p); let t = limpiarTitulo(p.titulo);
  if (color) t = quitarColores(t).split(/\s+/).filter((w) => !w.split(/[/-]/).every(esColor)).join(" ").replace(/\s+(y|con)$/i, "");
  t = t || p.titulo;
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); // "Short Deportivo" → "Short deportivo"
}

/* ---------- Lo que el dueño sacó de la tienda ---------- */
const FUERA = "Fuera por decisión del dueño";
function estaFuera(p, { mapa, revision }) {
  if (revision.fuera[p.id]) return true;
  if (esGorra(p) || p.categoria === "Perfumes") return false;
  if (revision.refs_fuera.includes(referencia(p.titulo))) return true;
  return (mapa.productos[p.id] || []).some((h) => revision.colecciones_fuera.includes(h));
}

/* Pone los campos a una lista de productos (no toca id, variantes, precios ni fotos). */
function clasificar(productos, reglas) {
  const lista = productos.map((p) => { const q = { ...p, ...asignar(p, reglas), grupo: grupoDe(p, reglas.mapa), color: colorDe(p) }; q.nombre = nombreDe(q, reglas); return q; });
  const porId = new Map(lista.map((p) => [p.id, p]));
  for (const p of lista) { const o = reglas.mapa.repetidos[p.id] && porId.get(reglas.mapa.repetidos[p.id]); if (o) { p.cat = o.cat; p.subcat = o.subcat; } } // misma gorra cargada dos veces: una sola tarjeta
  return lista;
}
/* Dos diseños distintos de una misma categoría no pueden llamarse igual: al segundo se le deja la referencia a la vista. */
function nombresDistintos(lista) {
  const v = new Map();
  for (const p of lista) if (!esGorra(p)) { const k = `${p.cat}|${p.nombre}`; if (!v.has(k)) v.set(k, new Set()); v.get(k).add(p.grupo); }
  for (const p of lista) if (!esGorra(p) && v.get(`${p.cat}|${p.nombre}`)?.size > 1) { const r = referencia(p.titulo); if (r) p.nombre = `${p.nombre} · Ref. ${r}`; }
  return lista;
}

/* Diseños por categoría y subcategoría, siempre en el orden del árbol. */
function tabla(productos, arbol) {
  const cuenta = (f) => new Set(productos.filter(f).map((p) => p.grupo)).size, filas = [];
  for (const c of arbol) { filas.push([c.nombre, "", cuenta((p) => p.cat === c.id), productos.filter((p) => p.cat === c.id).length]); for (const s of c.sub || []) filas.push([c.nombre, s.nombre, cuenta((p) => p.cat === c.id && p.subcat === s.id), productos.filter((p) => p.cat === c.id && p.subcat === s.id).length]); }
  filas.push(["Sin clasificar", "", cuenta((p) => !p.cat), productos.filter((p) => !p.cat).length]);
  return filas;
}

module.exports = { cargarReglas, clasificar, nombresDistintos, tabla, referencia, grupoDe, colorVariante, colorDe, asignar, estaFuera, existe, aSlug, FUERA };

if (require.main === module) {
  const raiz = path.resolve(process.argv[2] || path.join(__dirname, "..", "..")), { mapa } = cargarReglas(raiz);
  const venta = leerJson(path.join(raiz, "catalogo.json"), { productos: [] }).productos, pausa = leerJson(path.join(raiz, "data/catalogo-pausado.json"), { productos: [] }).productos.map((x) => x.producto);
  const a = tabla(venta, mapa.arbol), b = tabla(pausa, mapa.arbol);
  console.log("Categoría".padEnd(16) + "Subcategoría".padEnd(28) + "A la venta (diseños / productos)".padEnd(36) + "Pausados");
  a.forEach((f, i) => console.log(f[0].padEnd(16) + f[1].padEnd(28) + `${f[2]} / ${f[3]}`.padEnd(36) + `${b[i][2]} / ${b[i][3]}`));
}
