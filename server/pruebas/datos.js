"use strict";
/* Prueba del catálogo: categorías, grupos y lo que el dueño sacó de la tienda, corriendo el scraper contra proveedores simulados.
   Uso: node server/pruebas/datos.js [raiz] */
const fs = require("fs"), path = require("path");
const { copiaAislada, proveedorSimulado, correrActualizacion } = require("./proveedor-simulado.js");
const raiz = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const leer = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
let bien = 0, mal = 0;
const ver = (n, ok, det = "") => { ok ? bien++ : mal++; console.log(`${ok ? "OK   " : "FALLA"} ${n}${ok || !det ? "" : " · " + det}`); };

(async () => {
  const nuevo = (id, title, tipo, extra = {}) => ({ id, title, handle: `nuevo-${id}`, product_type: tipo, tags: [], published_at: "2026-12-30T08:00:00-05:00", images: [{ src: "https://cdn.shopify.com/s/files/x.jpg" }], variants: [{ id: id * 10, title: "M / Negro", price: "10000", available: true }], ...extra });
  const extra = [nuevo(1001, "Camiseta 990001 Oversize Negra Para Hombre", "Camisetas"), nuevo(1002, "Camiseta 990002 Negra Para Hombre", "Camisetas"), nuevo(1003, "Pantaloneta 990003 Negra Para Hombre", "Pantalonetas"),
    nuevo(1004, "Camiseta 990004 Negra Para Hombre", "Camisetas"), nuevo(1005, "Pantalon 990005 Cargo Negro Para Hombre", "Pantalones"), nuevo(1006, "Cosa 990006 Negra", "Tipo Que No Existe"), nuevo(1007, "Short 990007 Negro Para Mujer", "Shorts")];
  const antes = leer(path.join(raiz, "catalogo.json")), dir = copiaAislada(raiz);
  const sim = await proveedorSimulado(raiz, { extra, fallan: ["jeans"], colecciones: { deportivo: [1001, "10020148576576"], "camisetas-oversize": [1001, 1002], "camisetas-basicas": [1002], "blanks-celeccion": [1003], "camisetas-estampadas": [1004], cargos: [1005], "ropa-deportiva-mujer": [1007], oversize47900: [1006] } });
  try {
    // Lo que el dueño cambió en el panel y lo que ya se sabía de una colección que hoy falla
    const gorra = antes.productos.find((p) => p.subcat === "beliconas-y-placas");
    const man = leer(path.join(dir, "data/categorias-manual.json")); man.grupos[gorra.grupo] = { cat: "gorras", subcat: "tendencia" }; fs.writeFileSync(path.join(dir, "data/categorias-manual.json"), JSON.stringify(man));
    const mapa0 = leer(path.join(dir, "data/mapa-categorias.json")); mapa0.productos = { 10141317529920: ["jeans"] }; fs.writeFileSync(path.join(dir, "data/mapa-categorias.json"), JSON.stringify(mapa0));
    const r = await correrActualizacion(dir, sim.env);
    ver("El scraper y la publicación terminan bien", r.ok, r.salida.slice(-800)); if (!r.ok) return;
    const cat = leer(path.join(dir, "catalogo.json")), pau = leer(path.join(dir, "data/catalogo-pausado.json")).productos, mapa = leer(path.join(dir, "data/mapa-categorias.json"));
    const P = new Map([...cat.productos.map((p) => [p.id, { p, venta: true }]), ...pau.map((x) => [x.id, { p: x.producto, motivo: x.motivo }])]);
    const en = (id, c, s) => { const x = P.get(String(id))?.p; return x && x.cat === c && x.subcat === s; };
    ver("Lo publicado no cambia al correr el scraper", cat.productos.length === antes.productos.length && antes.productos.every((a) => { const b = P.get(a.id); return b?.venta && JSON.stringify(b.p.variantes.map((v) => [v.id, v.precio_venta])) === JSON.stringify(a.variantes.map((v) => [v.id, v.precio_venta])); }), `${cat.productos.length} contra ${antes.productos.length}`);
    ver("cat, subcat, grupo, color y nombre sobreviven a precios-propios y archivar-gorras", [...P.values()].every(({ p }) => "cat" in p && "subcat" in p && p.grupo && "color" in p && p.nombre));
    ver("Deportivo gana sobre oversize", en(1001, "deportivo", "camisetas"));
    ver("La colección específica decide las estampadas", en(1004, "ropa", "camisetas-estampadas"));
    ver("Cargos entra en Pantalones", en(1005, "ropa", "pantalones"));
    ver("La colección de mujer entra en Deportivo › Mujer", en(1007, "deportivo", "mujer"));
    ver("Lo que no coincide con nada queda sin clasificar y fuera de la tienda", P.get("1006")?.p.cat === null && !P.get("1006").venta);
    ver("Una camiseta lisa nueva queda fuera por decisión del dueño", P.get("1002")?.motivo === "Fuera por decisión del dueño");
    ver("Un blank nuevo queda fuera por decisión del dueño", P.get("1003")?.motivo === "Fuera por decisión del dueño");
    ver("Las lisas y los blanks de siempre no vuelven", [...P.values()].filter(({ p }) => p.categoria !== "Gorras" && /\b(826001|528001|528002|CAM12|26D018-1|25D657-1)(?![\w*])/.test(p.titulo)).every((x) => x.motivo === "Fuera por decisión del dueño"));
    ver("Lo cambiado en el panel manda y sigue igual", en(gorra.id, "gorras", "tendencia"));
    ver("Las colecciones con precio en el nombre no se piden", !sim.pedidas.some((x) => /oversize47900|camisetas41/.test(x)));
    ver("Si una colección falla se conserva lo que ya se sabía", (mapa.productos["10141317529920"] || []).includes("jeans"));
    ver("Todo lo que está a la venta tiene una categoría", cat.productos.every((p) => p.cat));
    ver("El árbol va en el orden del mapa", cat.categorias.map((c) => c.id).join() === "ropa,deportivo,zapatos,gorras,accesorios,perfumes");
    const publico = fs.readFileSync(path.join(dir, "catalogo.json"), "utf8") + fs.readFileSync(path.join(dir, "data/mapa-categorias.json"), "utf8") + fs.readFileSync(path.join(dir, "data/catalogo-pausado.json"), "utf8");
    ver("Sin nombres de proveedor ni costos en los archivos públicos", !/Proveedor Simulado|precio_costo|"_proveedor"|127\.0\.0\.1/i.test(publico));
    const s = await correrActualizacion(dir, { ...sim.env, PROV_ROPA_URL: "", PROV_GORRAS_API: "" });
    ver("Sin claves avisa cuáles faltan, todas de una vez", !s.ok && /PROV_ROPA_URL, PROV_GORRAS_API/.test(s.salida), s.salida.slice(-300));
  } finally { await sim.cerrar(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); mal++; }).finally(() => { console.log(`RESULTADO DATOS: ${bien}/${bien + mal}`); process.exit(mal ? 1 : 0); });
