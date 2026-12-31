"use strict";
/* Proveedores de mentira para probar scraper.py sin internet y sin sus direcciones reales.
   Sirve la misma forma de datos (Shopify por colecciones y API de gorras) a partir del catálogo que ya está en el repositorio. */
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), { spawnSync, spawn } = require("child_process");
const leer = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

/* Copia aislada del proyecto: la prueba nunca toca los archivos reales. */
function copiaAislada(raiz) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sj-scraper-"));
  for (const x of ["catalogo.json", "exclusiones.json", "medios_ia.json", "scraper.py", "encuadre.py", "index.html"]) if (fs.existsSync(path.join(raiz, x))) fs.copyFileSync(path.join(raiz, x), path.join(dir, x));
  for (const x of ["data", "server/jarvis", "server/admin", "assets"]) if (fs.existsSync(path.join(raiz, x))) fs.cpSync(path.join(raiz, x), path.join(dir, x), { recursive: true });
  for (const x of ["server.js", "privado.js", "panel-catalogo.js"]) if (fs.existsSync(path.join(raiz, "server", x))) fs.copyFileSync(path.join(raiz, "server", x), path.join(dir, "server", x));
  return dir;
}

/* Foto de mentira (BMP de 320 x 400 con un degradado): el scraper la procesa en un instante. */
function fotoDePrueba() {
  const w = 320, h = 400, b = Buffer.alloc(54 + w * h * 3); b.write("BM"); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let y = 0, i = 54; y < h; y++) for (let x = 0; x < w; x++, i += 3) { b[i] = 90 + (x >> 2); b[i + 1] = 60 + (y >> 2); b[i + 2] = 120; }
  return b;
}

async function proveedorSimulado(raiz, { extra = [], colecciones = {}, fallan = [] } = {}) {
  const todos = [...leer(path.join(raiz, "catalogo.json")).productos, ...leer(path.join(raiz, "data/catalogo-pausado.json")).productos.map((x) => x.producto)];
  const foto = fotoDePrueba();
  const ropa = todos.filter((p) => p.categoria !== "Gorras").map((p) => ({ id: Number(p.id), title: p.titulo, handle: p.slug, product_type: p.subcategoria, tags: p.marca === "Edición Samarian Jelly" ? [] : [p.marca], published_at: "2026-10-01T08:00:00-05:00",
    images: (p.galeria?.length ? p.galeria : [p.imagen_principal]).map((src) => ({ src })), variants: p.variantes.map((v) => ({ id: Number(v.id), title: v.talla, price: "10000", available: v.disponible })) })).concat(extra);
  const gorras = todos.filter((p) => p.categoria === "Gorras"), pedidas = [];
  const secciones = {};
  for (const p of gorras) { const [s, c = "Gorras"] = p.subcategoria.split(" · "); ((secciones[s] ||= {})[c] ||= []).push(p); }
  const porId = new Map(ropa.map((p) => [String(p.id), p]));
  let base = "";
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, "http://x"), pag = Number(u.searchParams.get("page") || 1), lim = Number(u.searchParams.get("limit") || 250);
    const json = (d, c = 200) => { r.writeHead(c, { "Content-Type": "application/json" }); r.end(JSON.stringify(d)); };
    pedidas.push(u.pathname);
    if (u.pathname.startsWith("/foto/")) { r.writeHead(200, { "Content-Type": "image/bmp" }); return r.end(foto); }
    if (u.pathname === "/products.json") return json({ products: ropa.slice((pag - 1) * lim, pag * lim) });
    const c = /^\/collections\/([^/]+)\/products\.json$/.exec(u.pathname);
    if (c) { if (fallan.includes(c[1])) return json({ error: "caído" }, 503); return json({ products: (colecciones[c[1]] || []).map((id) => porId.get(String(id))).filter(Boolean).slice((pag - 1) * lim, pag * lim) }); }
    if (u.pathname === "/api/mostrarCategorias/categorias") return json(Object.entries(secciones).map(([nomSeccion, cs]) => ({ nomSeccion, categorias: Object.keys(cs).map((nomCategoria) => ({ nomCategoria })) })));
    const g = /^\/api\/mostrarCategorias\/productos\/(.+)$/.exec(u.pathname);
    if (g) { const n = decodeURIComponent(g[1]); return json({ products: Object.values(secciones).flatMap((cs) => cs[n] || []).map((p) => { const ref = /Ref\.?\s*(\S+)/.exec(p.titulo)?.[1]; return { idProducto: Number(p.id.slice(4)), nomProducto: p.titulo.replace(/^Gorra\s+/, "").replace(/\s*Ref\.?\s*\S+$/, ""), referencia: ref, stock: 5, imgProducto: `${base}/foto/${p.id}.jpg`, precioU: 10000 }; }) }); }
    json({}, 404);
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${srv.address().port}`;
  const env = { PROV_ROPA_NOMBRE: "Proveedor Simulado Uno", PROV_ROPA_URL: base, PROV_ROPA_MARGEN: "2", PROV_ROPA_REDONDEO: "5000", PROV_GORRAS_NOMBRE: "Proveedor Simulado Dos", PROV_GORRAS_API: `${base}/api`, PROV_GORRAS_WEB: base, PAUSA_REINTENTO: "0" };
  return { base, env, pedidas, cerrar: () => new Promise((ok) => { srv.closeAllConnections?.(); srv.close(ok); }) };
}

/* Corre lo mismo que la actualización automática de GitHub: scraper y luego publicación con precios guardados. */
async function correrActualizacion(dir, env) {
  const py = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(https?|all|no)_proxy$/i.test(k)));
  const r = await new Promise((ok) => { const h = spawn(py, ["scraper.py"], { cwd: dir, env: { ...limpio, ...env, PYTHONDONTWRITEBYTECODE: "1" } }); let o = ""; h.stdout.on("data", (d) => (o += d)); h.stderr.on("data", (d) => (o += d)); h.on("close", (c) => ok({ c, o })); });
  if (r.c !== 0) return { ok: false, salida: r.o };
  const n = spawnSync(process.execPath, ["server/jarvis/precios-propios.js", ".", "--aplicar"], { cwd: dir, encoding: "utf8" });
  const a = spawnSync(process.execPath, ["server/jarvis/archivar-gorras.js", "."], { cwd: dir, encoding: "utf8" });
  return { ok: n.status === 0 && a.status === 0, salida: r.o + n.stdout + n.stderr + a.stderr };
}
module.exports = { copiaAislada, proveedorSimulado, correrActualizacion };
