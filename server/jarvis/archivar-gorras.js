"use strict";
// Genera data/brim-archivadas.json: gorras que siguen en catalogo.json pero NO salen en la vitrina,
// con su referencia y el motivo. No borra nada. Uso: node server/jarvis/archivar-gorras.js [raiz]
const fs = require("fs"), path = require("path");
const raiz = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const leer = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(raiz, f), "utf8").replace(/^﻿/, "")); } catch { return def; } };
const cat = leer("catalogo.json", { productos: [] }), exc = leer("exclusiones.json", { gorras_marca_terceros: [], motivos: {} });
const excluidas = new Set(exc.gorras_marca_terceros || []), MARCA_PROPIA = "Edición Samarian Jelly";
const motivo = (p) => {
  if (excluidas.has(p.id)) return (exc.motivos || {})[p.id] || "Logo de terceros";
  if (p.marca && p.marca !== MARCA_PROPIA) return `Marca registrada de terceros (${p.marca})`;
  if (/importad/i.test(`${p.subcategoria} ${p.titulo}`)) return "Gorra importada con logos de terceros";
  if (!String(p.id).startsWith("esc-")) return "Sin precio confirmado (gorra fuera de combo)";
  return "Sin precio confirmado";
};
const pausado = leer("data/catalogo-pausado.json", { productos: [] });
const todos = [...cat.productos, ...(pausado.productos || []).map((x) => x.producto).filter(Boolean)];
const archivadas = todos.filter((p) => p.vertical === "brim" && !(p.precio_confirmado === true && Number.isFinite(p.precio_desde)))
  .map((p) => ({ id: p.id, referencia: p.titulo, coleccion: p.subcategoria || "", motivo: motivo(p) }))
  .sort((a, b) => a.motivo.localeCompare(b.motivo) || a.referencia.localeCompare(b.referencia));
const resumen = archivadas.reduce((m, x) => ((m[x.motivo] = (m[x.motivo] || 0) + 1), m), {});
fs.mkdirSync(path.join(raiz, "data"), { recursive: true });
fs.writeFileSync(path.join(raiz, "data", "brim-archivadas.json"), JSON.stringify({ generado: new Date().toISOString().slice(0, 10), total: archivadas.length, resumen, gorras: archivadas }, null, 2) + "\n");
console.log(`Gorras archivadas: ${archivadas.length}`); for (const [k, v] of Object.entries(resumen)) console.log(`  ${v} · ${k}`);
