"use strict";
/* Publica SOLO productos de identidad propia, con precio justo, y pausa el resto.
   Uso:  node server/jarvis/precios-propios.js [raiz]            → calcula precios (requiere costos privados y .env) y aplica
         node server/jarvis/precios-propios.js [raiz] --aplicar  → solo aplica los precios ya guardados (GitHub Actions, sin costos)
         node server/jarvis/precios-propios.js [raiz] --nuevos   → calcula solo lo que aún no tiene precio (lo que se aprueba en el panel) y aplica
   También pone cat, subcat, grupo, color y nombre (server/jarvis/categorias.js) y respeta data/revision.json.
   Fórmula (skill motor-promos): precio_minimo = (costo + envío absorbido + 833 + CPA + ganancia mínima) / (1 - 0,031535 - 0,03)
   (Wompi 2,65 % + $700, más IVA 19 % sobre la comisión; reserva 3 % para cambios). Terminación en 9.900, sin inflar.
   Costos, CPA y ganancia mínima se leen de catalogo.privado.json y .env (ignorados por git) y NUNCA se escriben ni se imprimen. */
const fs = require("fs"), path = require("path");
const raiz = path.resolve(process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : path.join(__dirname, "..", ".."));
const soloAplicar = process.argv.includes("--aplicar"), soloNuevos = process.argv.includes("--nuevos");
const { cargarReglas, clasificar, nombresDistintos, tabla, estaFuera, FUERA } = require("./categorias.js");
const f = (x) => path.join(raiz, x);
const leer = (x, def) => { try { return JSON.parse(fs.readFileSync(f(x), "utf8").replace(/^﻿/, "")); } catch { return def; } };
const escribir = (x, d) => { fs.mkdirSync(path.dirname(f(x)), { recursive: true }); fs.writeFileSync(`${f(x)}.tmp`, JSON.stringify(d, null, 2) + "\n"); fs.renameSync(`${f(x)}.tmp`, f(x)); }; // de una vez: nadie lee un archivo a medias

const env = { ...process.env };
try { for (const l of fs.readFileSync(f(".env"), "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/); if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); } } catch { /* sin .env */ }

const cat = leer("catalogo.json", null);
if (!cat) { console.error("No hay catalogo.json"); process.exit(1); }
const todos = [...(cat.productos || []), ...((leer("data/catalogo-pausado.json", { productos: [] }).productos || []).map((x) => x.producto).filter(Boolean))];
const porId = new Map(); for (const p of todos) if (!porId.has(p.id)) porId.set(p.id, p);
const reglas = cargarReglas(raiz), { revision } = reglas;
const fuera = (p) => estaFuera(p, reglas);
const ident = leer("data/identidad-propia.json", { productos: {}, precios: {}, combos: {} });
const exc = leer("exclusiones.json", { gorras_marca_terceros: [], motivos: {} });
const excluidas = new Set(exc.gorras_marca_terceros || []);
const PROPIA = "Edición Samarian Jelly", ENVIO = 16000, DIVISOR = 1 - 0.031535 - 0.03;
const reglaGorras = (cat.reglas_combo && cat.reglas_combo.gorras) || { unitario: 62900, pack_2: 114900, pack_3: 159900 };
const terminar = (x) => Math.ceil((x + 100) / 10000) * 10000 - 100; // siguiente precio terminado en 9.900

// ---------- 1. Precios (solo con costos privados) ----------
if (!soloAplicar) {
  const priv = leer("catalogo.privado.json", null);
  const CPA = Number(env.CPA_OBJETIVO), GAN = Number(env.GANANCIA_MINIMA);
  if (!priv || !(CPA >= 0) || !(GAN >= 0) || env.CPA_OBJETIVO === undefined || env.GANANCIA_MINIMA === undefined) {
    console.error("Faltan catalogo.privado.json o CPA_OBJETIVO / GANANCIA_MINIMA en .env: no se calculan precios."); process.exit(1);
  }
  const costoDe = (id) => { const c = priv.productos?.[id]?.costos || {}; const v = Object.values(c).map(Number).filter((x) => x > 0); return v.length ? Math.max(...v) : null; };
  const minimo = (costo, envio) => (costo + envio + 833 + CPA + GAN) / DIVISOR;
  const antes = soloNuevos ? ident.precios : {};
  ident.precios = { ...antes };
  const sinCosto = [];
  for (const id of Object.keys(ident.productos)) {
    const p = porId.get(id); if (!p || antes[id]) continue;
    const c = priv.productos?.[id]?.costos || {}, precios = {};
    for (const v of p.variantes || []) if (Number(c[v.id]) > 0) precios[v.id] = terminar(minimo(Number(c[v.id]), 0));
    if (Object.keys(precios).length) ident.precios[id] = precios; else sinCosto.push(id);
  }
  // Combos: descuento fijo que respeta el mínimo en la PEOR combinación posible (con el envío de $16.000 absorbido).
  const precioMin = (id) => Math.min(...Object.values(ident.precios[id] || { x: Infinity }));
  const rol = (r) => Object.keys(ident.productos).filter((id) => ident.productos[id].rol === r && ident.precios[id] && porId.has(id) && !fuera(porId.get(id)));
  const gorras = todos.filter((p) => p.combo === true && p.precio_confirmado === true && !excluidas.has(p.id));
  const costoG = Math.max(0, ...gorras.map((p) => costoDe(p.id) || 0));
  const descuento = (grupos) => {
    let peor = Infinity;
    const rec = (i, suma, costo) => {
      if (i === grupos.length) { peor = Math.min(peor, suma - minimo(costo, ENVIO)); return; }
      for (const [precio, c] of grupos[i]) rec(i + 1, suma + precio, costo + c);
    };
    rec(0, 0, 0);
    // minimo() ya incluye CPA, ganancia, comisión y reserva sobre el total del combo
    return peor === Infinity ? 0 : Math.max(0, Math.floor(peor / 1000) * 1000);
  };
  const g = (ids) => ids.map((id) => [precioMin(id), costoDe(id)]);
  const cam = g(rol("camiseta")), pan = g(rol("pantaloneta")), top = g(rol("top-deportivo"));
  const dO = cam.length && pan.length && gorras.length && costoG ? descuento([cam, pan, [[reglaGorras.unitario, costoG]]]) : 0;
  const dS = top.length && pan.length ? descuento([top, pan]) : 0;
  ident.combos = {
    outfit: { activo: dO >= 3000, descuento: dO, nombre: "Outfit Completo Calle", piezas: ["camiseta", "pantaloneta", "gorra"] },
    stayfit: { activo: dS >= 3000, descuento: dS, nombre: "Set Total Stay Fit", piezas: ["top-deportivo", "pantaloneta"] },
    escarlata: { activo: false, descuento: 0, nombre: "Combo Escarlata Signature", motivo: "Sin perfumes con nombre propio publicados" },
  };
  ident.sin_costo = sinCosto;
  escribir("data/identidad-propia.json", ident);
}

// ---------- 2. Publicar / pausar ----------
const RE_REPLICA = /\b1[.:]1\b|r[eé]plica|\bAAA\b|inspirad[oa]/i;
const SECCION = { samarian: "Ropa & Tenis", brim: "Visaje (gorras)", escarlata: "Perfumes Escarlata", stayfit: "Deportivo Stay Fit" };
const motivoDe = (p) => {
  const t = `${p.titulo} ${p.subcategoria || ""}`, dec = revision.decisiones[p.id]?.estado;
  if (fuera(p)) return FUERA;
  if (dec === "descartado") return "Descartado por el dueño en la revisión";
  if (dec === "aprobado" && ident.productos[p.id]) return "Aprobado por el dueño: falta calcular su precio de venta";
  if (revision.a_revision[p.id]) return "Nombre o logo de otra marca, personaje o artista; pendiente de revisión visual";
  if (RE_REPLICA.test(t)) return "Descrito como 1.1, réplica, AAA o inspirado en otra marca";
  if (p.vertical === "brim") {
    if (excluidas.has(p.id)) return (exc.motivos || {})[p.id] || "Logo de terceros";
    if (p.marca && p.marca !== PROPIA) return `Marca registrada de terceros (${p.marca})`;
    if (/importad/i.test(t)) return "Gorra importada con logos de terceros";
    return "Gorra fuera de combo sin precio confirmado";
  }
  if (p.vertical === "escarlata") return p.marca && p.marca !== "Otras casas" ? `Perfume de una casa de terceros (${p.marca})` : "Perfume con nombre de una casa de terceros";
  if (p.marca && p.marca !== PROPIA) return `Marca registrada de terceros (${p.marca})`;
  if (ident.dudas && ident.dudas[p.id]) return ident.dudas[p.id];
  if ((ident.series_duda || []).some((s) => p.titulo.includes(s))) return ident.dudas?._series_campana || "Origen de las fotos sin verificar; se oculta por duda";
  if (ident.productos[p.id]) return "Producto propio sin costo cargado";
  return "Logo, nombre o diseño de terceros en las fotos, o pendiente de revisión visual";
};
const publicados = [], pausados = [];
for (const p0 of clasificar([...porId.values()], reglas)) {
  const p = { ...p0 }, conf = ident.productos[p.id], pr = ident.precios[p.id];
  const disponible = (p.variantes || []).some((v) => v.disponible);
  // Fuera por decisión del dueño, en revisión o sin categoría: nunca llega a la tienda, tenga o no precio.
  const vetado = fuera(p) || revision.decisiones[p.id]?.estado === "descartado" || (revision.a_revision[p.id] && revision.decisiones[p.id]?.estado !== "aprobado") || (revision.no_publicable[p.id] !== undefined);
  if (vetado || !p.cat) {
    const listo = !vetado && disponible && ((conf && pr) || (p.vertical === "brim" && p.combo === true && p.precio_confirmado === true));
    pausados.push({ id: p.id, referencia: p.titulo, seccion: SECCION[p.vertical] || p.vertical, motivo: listo ? "Sin clasificar: falta ponerle categoría en el panel" : disponible || fuera(p) ? motivoDe(p) : "Agotado en el proveedor", producto: p0 });
    continue;
  }
  if (conf && pr && !RE_REPLICA.test(p.titulo)) {
    p.vertical = conf.vertical; p.combo_rol = conf.rol; p.marca = PROPIA; p.combo = false;
    p.variantes = p.variantes.map((v) => ({ ...v, precio_venta: pr[v.id] ?? null, disponible: v.disponible && pr[v.id] != null }));
    const vals = p.variantes.filter((v) => v.disponible).map((v) => v.precio_venta);
    p.precio_confirmado = vals.length > 0; p.precio_desde = vals.length ? Math.min(...vals) : null;
    if (p.precio_confirmado) { publicados.push(p); continue; }
  } else if (p.vertical === "brim" && p.combo === true && p.precio_confirmado === true && !excluidas.has(p.id) && !RE_REPLICA.test(p.titulo) && (!p.marca || p.marca === PROPIA)) {
    p.combo_rol = "gorra"; publicados.push(p); continue;
  }
  pausados.push({ id: p.id, referencia: p.titulo, seccion: SECCION[p.vertical] || p.vertical, motivo: disponible ? motivoDe(p) : "Agotado en el proveedor", producto: p0 });
}
nombresDistintos(publicados);
cat.categorias = reglas.mapa.arbol; // la tienda arma menú, portada y filtros con este árbol y en este orden
cat.productos = publicados; cat.total_productos = publicados.length;
cat.reglas_combo = { ...(cat.reglas_combo || {}), gorras: reglaGorras, outfit: ident.combos?.outfit || { activo: false, descuento: 0 }, stayfit: ident.combos?.stayfit || { activo: false, descuento: 0 }, escarlata: ident.combos?.escarlata || { activo: false, descuento: 0 } };
// Un combo solo se ofrece si hoy hay a la venta al menos una prenda de cada pieza.
const hayRol = new Set(publicados.map((p) => p.combo_rol));
for (const k of ["outfit", "stayfit", "escarlata"]) { const c = cat.reglas_combo[k]; if (c.activo && !(c.piezas || []).every((r) => hayRol.has(r))) cat.reglas_combo[k] = { ...c, activo: false, motivo: "Sin prendas a la venta para alguna de sus piezas" }; }
escribir("catalogo.json", cat);
const resumen = {};
for (const x of pausados) { resumen[x.seccion] = resumen[x.seccion] || {}; resumen[x.seccion][x.motivo] = (resumen[x.seccion][x.motivo] || 0) + 1; }
escribir("data/catalogo-pausado.json", { _nota: "Productos fuera de la vitrina (no se borran). Para revisarlos o restaurarlos: identidad-propia.json / exclusiones.json y volver a correr server/jarvis/precios-propios.js.", generado: new Date().toISOString().slice(0, 10), total: pausados.length, resumen, productos: pausados.sort((a, b) => a.seccion.localeCompare(b.seccion) || a.motivo.localeCompare(b.motivo)) });

// ---------- 3. Informe (sin costos) ----------
const rango = {};
for (const p of publicados) { const s = SECCION[p.vertical]; const r = (rango[s] = rango[s] || { n: 0, min: Infinity, max: 0 }); r.n++; for (const v of p.variantes) if (v.disponible && v.precio_venta) { r.min = Math.min(r.min, v.precio_venta); r.max = Math.max(r.max, v.precio_venta); } }
console.log("Publicados:"); for (const [s, r] of Object.entries(rango)) console.log(`  ${s}: ${r.n} · $${r.min.toLocaleString("es-CO")} a $${r.max.toLocaleString("es-CO")}`);
console.log(`Pausados: ${pausados.length}`); for (const [s, m] of Object.entries(resumen)) for (const [k, n] of Object.entries(m)) console.log(`  ${s} · ${n} · ${k}`);
console.log("Combos:"); for (const [k, c] of Object.entries(cat.reglas_combo)) if (k !== "gorras") console.log(`  ${c.nombre || k}: ${c.activo ? `activo, ahorro $${c.descuento.toLocaleString("es-CO")}` : "oculto"}`);
console.log("Diseños a la venta por categoría:"); for (const [c, s, d] of tabla(publicados, reglas.mapa.arbol)) if (d) console.log(`  ${c}${s ? " › " + s : ""}: ${d}`);
if (ident.sin_costo?.length) console.log(`Sin costo (ocultos): ${ident.sin_costo.length}`);
