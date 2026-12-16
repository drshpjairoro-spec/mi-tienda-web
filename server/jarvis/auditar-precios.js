// Pilar 3 · Auditoría de precios del catálogo público (y del margen, si existe el catálogo privado).
// Uso: node server/jarvis/auditar-precios.js [raiz]   → código de salida 1 si hay una falla grave.
"use strict";
const fs = require("fs"), path = require("path");

const PROHIBIDOS = /precio_costo|costo|_proveedor|proveedor|margen|multiplicador|gorra_fuera_combo/i;
const comisionWompi = (total) => Math.round((total * 0.0265 + 700) * 1.19);

function auditarPrecios(raiz = ".") {
  const cat = JSON.parse(fs.readFileSync(path.join(raiz, "catalogo.json"), "utf8"));
  let privado = {};
  try { privado = JSON.parse(fs.readFileSync(path.join(raiz, "catalogo.privado.json"), "utf8")); } catch { /* opcional */ }
  const graves = [], avisos = [];
  const claves = new Set();
  const recorrer = (o) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { claves.add(k); recorrer(v); } };
  recorrer(cat);
  for (const k of claves) if (PROHIBIDOS.test(k)) graves.push(`campo privado en el catálogo público: "${k}"`);

  let confirmados = 0, sinConfirmar = 0;
  for (const p of cat.productos || []) {
    if (p.precio_confirmado === true) {
      confirmados++;
      for (const v of p.variantes || []) if (!Number.isFinite(v.precio_venta) || v.precio_venta <= 0) graves.push(`${p.id}: confirmado sin precio válido`);
    } else {
      sinConfirmar++;
      if ((p.variantes || []).some((v) => v.precio_venta != null)) graves.push(`${p.id}: precio sin confirmar expuesto`);
    }
    if (p.combo === true && !String(p.id).startsWith("esc-")) graves.push(`${p.id}: combo en producto que no es de gorras de combo`);
    const pv = privado[p.id];
    if (pv?.costos && p.precio_confirmado === true) {
      for (const v of p.variantes || []) {
        const costo = pv.costos[v.id];
        if (!Number.isFinite(costo)) continue;
        const margen = v.precio_venta - costo - comisionWompi(v.precio_venta + 16000) - v.precio_venta * 0.03;
        if (margen < 0) graves.push(`${p.id}/${v.id}: margen negativo antes de pauta`);
        else if (margen < 10000) avisos.push(`${p.id}/${v.id}: margen antes de pauta bajo (< $10.000)`);
      }
    }
  }
  const g = cat.reglas_combo?.gorras;
  if (g && !(g.pack_2 < 2 * g.unitario && g.pack_3 < 3 * g.unitario && g.pack_3 > g.pack_2)) graves.push("reglas de combo incoherentes");
  return { total: (cat.productos || []).length, confirmados, sinConfirmar, conPrivado: Object.keys(privado).length > 0, graves, avisos };
}

module.exports = { auditarPrecios, comisionWompi };

if (require.main === module) {
  const r = auditarPrecios(process.argv[2] || ".");
  console.log(`Productos: ${r.total} · con precio: ${r.confirmados} · por confirmar: ${r.sinConfirmar} · margen revisado: ${r.conPrivado ? "sí" : "no (sin catálogo privado)"}`);
  for (const x of r.graves.slice(0, 30)) console.log("FALLA ", x);
  for (const x of r.avisos.slice(0, 30)) console.log("AVISO ", x);
  console.log(r.graves.length ? `${r.graves.length} fallas graves` : "Sin fallas graves");
  process.exit(r.graves.length ? 1 : 0);
}
