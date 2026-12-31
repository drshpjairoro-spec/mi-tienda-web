"use strict";
/* Panel: "Organizar catálogo" y "En revisión".
   Escribe las decisiones del dueño en data/categorias-manual.json y data/revision.json, y vuelve a armar el catálogo con
   server/jarvis/precios-propios.js. El scraper nunca toca esos dos archivos: por eso los cambios sobreviven a cada corrida. */
const fs = require("fs"), fsp = require("fs/promises"), path = require("path");
const { execFile } = require("child_process");
const { existe, FUERA } = require("./jarvis/categorias.js");

const EN_REVISION = /pendiente de revisi[oó]n visual|duda/i;
const MAX_LOTE = 300;

module.exports = function panelCatalogo({ raiz, recargar, ErrorCliente }) {
  const f = (x) => path.join(raiz, x);
  const leer = async (x) => JSON.parse((await fsp.readFile(f(x), "utf8")).replace(/^\uFEFF/, ""));
  const guardar = async (x, d) => { const tmp = `${f(x)}.tmp`; await fsp.writeFile(tmp, JSON.stringify(d, null, 2) + "\n"); await fsp.rename(tmp, f(x)); };

  async function datos() {
    try {
      const [cat, pausa, mapa, manual, revision] = await Promise.all(["catalogo.json", "data/catalogo-pausado.json", "data/mapa-categorias.json", "data/categorias-manual.json", "data/revision.json"].map(leer));
      return { cat, pausa, arbol: mapa.arbol, manual: { grupos: {}, ...manual }, revision: { no_publicable: {}, decisiones: {}, a_revision: {}, ...revision } };
    } catch (e) { console.error("Panel, catálogo:", e.message); throw new ErrorCliente("Este servidor no tiene los archivos del catálogo.", 503); }
  }

  // Un cambio a la vez: cada uno lee, escribe y rearma el catálogo antes de que entre el siguiente.
  let cola = Promise.resolve();
  const enCola = (fn) => { const r = cola.then(fn); cola = r.catch(() => {}); return r; };
  const correr = (modo) => new Promise((ok, mal) => execFile(process.execPath, [path.join(__dirname, "jarvis", "precios-propios.js"), raiz, modo], { timeout: 60_000, maxBuffer: 4 << 20 }, (e, o, err) => (e ? mal(new Error(err || e.message)) : ok(o))));
  async function rearmar(nuevos) {
    // Con los costos privados en este computador se calcula el precio de lo recién aprobado; sin ellos queda en espera de precio.
    if (nuevos && fs.existsSync(f("catalogo.privado.json"))) { try { await correr("--nuevos"); return recargar(); } catch (e) { console.error("Precio de lo aprobado:", e.message); } }
    await correr("--aplicar"); return recargar();
  }

  /* ---- Organizar catálogo ---- */
  async function catalogo() {
    const { cat, pausa, arbol, manual } = await datos(), m = new Map();
    const poner = (p, estado, motivo) => {
      const g = p.grupo || p.id;
      if (!m.has(g)) m.set(g, { grupo: g, nombre: p.nombre || p.titulo, titulo: p.titulo, cat: p.cat || null, subcat: p.subcat || null, manual: !!manual.grupos[g], estado, motivo, colores: [] });
      const d = m.get(g);
      if (estado === "venta") { d.estado = "venta"; d.motivo = ""; }
      d.colores.push({ id: p.id, color: p.color || "", foto: p.imagen_principal || p.galeria?.[0] || "" });
    };
    for (const p of cat.productos) poner(p, "venta", "");
    for (const x of pausa.productos) poner(x.producto, x.motivo === FUERA ? "fuera" : "pausado", x.motivo);
    return { arbol, disenos: [...m.values()] };
  }

  const listaDe = (v, nombre) => {
    if (!Array.isArray(v) || !v.length || v.length > MAX_LOTE || !v.every((x) => typeof x === "string" && x.length <= 120)) throw new ErrorCliente(`${nombre}: lista inválida.`);
    return [...new Set(v)];
  };
  const cambiarCategoria = (d) => enCola(async () => {
    const grupos = listaDe(d.grupos, "Diseños"), t = await datos();
    const hay = new Set([...t.cat.productos, ...t.pausa.productos.map((x) => x.producto)].map((p) => p.grupo || p.id));
    if (!grupos.every((g) => hay.has(g))) throw new ErrorCliente("Uno de los diseños ya no existe. Actualiza la página.", 404);
    if (d.restablecer === true) for (const g of grupos) delete t.manual.grupos[g];
    else {
      const c = t.arbol.find((x) => x.id === d.cat), subcat = d.subcat || null;
      if (!c || !existe(t.arbol, d.cat, subcat)) throw new ErrorCliente("Categoría inválida.");
      if (c.sub?.length && !subcat) throw new ErrorCliente("Elige también la subcategoría.");
      for (const g of grupos) t.manual.grupos[g] = { cat: c.id, subcat };
    }
    await guardar("data/categorias-manual.json", t.manual); await rearmar(false);
    return { ok: true, cambiados: grupos.length };
  });

  /* ---- En revisión ---- */
  const conDiseno = (p) => /estampad/i.test(`${p.subcat || ""} ${p.titulo}`) ? 0 : p.subcat === "camisetas-oversize" ? 1 : p.cat === "gorras" ? 2 : p.cat === "deportivo" ? 3 : 4;
  async function revision() {
    const { cat, pausa, arbol, revision: r } = await datos(), m = new Map();
    const poner = (p, motivo, venta) => {
      const dec = r.decisiones[p.id]?.estado || null, g = p.grupo || p.id;
      if (motivo === FUERA || (!dec && !EN_REVISION.test(motivo))) return;
      const k = `${dec ? "d" : "p"}|${g}`;
      if (!m.has(k)) m.set(k, { grupo: g, nombre: p.nombre || p.titulo, titulo: p.titulo, cat: p.cat || null, subcat: p.subcat || null, decidido: !!dec, orden: conDiseno(p), colores: [] });
      m.get(k).colores.push({ id: p.id, color: p.color || "", titulo: p.titulo, tallas: (p.variantes || []).filter((v) => v.disponible).length, fotos: p.galeria?.length ? p.galeria : [p.imagen_principal].filter(Boolean),
        noPublicable: r.no_publicable[p.id] || null, decision: dec, situacion: venta ? "A la venta" : motivo });
    };
    for (const x of pausa.productos) poner(x.producto, x.motivo, false);
    for (const p of cat.productos) if (r.decisiones[p.id]) poner(p, "", true);
    return { arbol, disenos: [...m.values()].sort((a, b) => a.orden - b.orden || a.titulo.localeCompare(b.titulo, "es")) };
  }

  const VERTICAL = { ropa: "samarian", deportivo: "stayfit", zapatos: "samarian", accesorios: "samarian" };
  const rolDe = (p) => p.cat === "deportivo" ? (/camiseta/.test(p.subcat || "") ? "top-deportivo" : p.subcat === "pantalonetas" ? "pantaloneta" : "prenda")
    : /^camisetas-/.test(p.subcat || "") ? "camiseta" : p.subcat === "bermudas" ? "pantaloneta" : "prenda";
  const decidir = (d) => enCola(async () => {
    const ids = listaDe(d.ids, "Productos"), t = await datos();
    if (!["aprobar", "descartar", "deshacer"].includes(d.decision)) throw new ErrorCliente("Decisión inválida.");
    const pausados = new Map(t.pausa.productos.map((x) => [x.id, x])), venta = new Map(t.cat.productos.map((p) => [p.id, p]));
    const ident = await leer("data/identidad-propia.json"), fecha = new Date().toISOString();
    for (const id of ids) {
      const x = pausados.get(id), previa = t.revision.decisiones[id];
      if (d.decision === "deshacer") { if (!previa) throw new ErrorCliente("Ese producto no tiene una decisión que deshacer.", 409); continue; }
      if (!x || x.motivo === FUERA || (!previa && !EN_REVISION.test(x.motivo))) throw new ErrorCliente("Ese producto no está en revisión.", 409);
      if (d.decision === "aprobar" && t.revision.no_publicable[id] !== undefined) throw new ErrorCliente(`No se puede publicar: ${t.revision.no_publicable[id]}.`, 409);
    }
    for (const id of ids) {
      const p = pausados.get(id)?.producto || venta.get(id), previa = t.revision.decisiones[id];
      // Solo se quita de la lista de publicables lo que entró por una aprobación de este panel.
      if (previa?.estado === "aprobado" && previa.agregado && d.decision !== "aprobar") delete ident.productos[id];
      if (d.decision === "deshacer") { delete t.revision.decisiones[id]; continue; }
      const agregar = d.decision === "aprobar" && p.cat !== "gorras" && !ident.productos[id];
      if (agregar) ident.productos[id] = { vertical: VERTICAL[p.cat] || "samarian", rol: rolDe(p) };
      t.revision.decisiones[id] = { estado: d.decision === "aprobar" ? "aprobado" : "descartado", fecha, ...(agregar || (previa?.agregado && d.decision === "aprobar") ? { agregado: true } : {}) };
    }
    await guardar("data/identidad-propia.json", ident); await guardar("data/revision.json", t.revision); await rearmar(d.decision === "aprobar");
    const ya = new Set((await leer("catalogo.json")).productos.map((p) => p.id));
    return { ok: true, publicados: ids.filter((id) => ya.has(id)).length, sinPrecio: d.decision === "aprobar" ? ids.filter((id) => !ya.has(id)).length : 0 };
  });

  // Devuelve la respuesta de la ruta, o undefined si no es de este panel. La sesión y el CSRF ya los validó server.js.
  return async function rutas(metodo, ruta, leerJson) {
    if (ruta === "/api/admin/catalogo" && metodo === "GET") return catalogo();
    if (ruta === "/api/admin/catalogo" && metodo === "POST") return cambiarCategoria(await leerJson());
    if (ruta === "/api/admin/revision" && metodo === "GET") return revision();
    if (ruta === "/api/admin/revision" && metodo === "POST") return decidir(await leerJson());
    return undefined;
  };
};
