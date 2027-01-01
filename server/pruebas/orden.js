"use strict";
/* Prueba de orden: la tienda cumple la estructura aprobada en computador (1440 px) y celular (390 px).
   Uso: node server/pruebas/orden.js [raiz] [carpeta para capturas] [ruta de Chrome o Edge]
   Trabaja sobre copias del proyecto: no toca el catálogo, el panel ni los pedidos reales. */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { spawn } = require("child_process");
const { copiaAislada, proveedorSimulado, correrActualizacion } = require("./proveedor-simulado.js");
const { abrirNavegador, espera } = require("./navegador.js");
const raiz = path.resolve(process.argv[2] || path.join(__dirname, "..", "..")), capturas = process.argv[3] && path.resolve(process.argv[3]);
if (capturas) fs.mkdirSync(capturas, { recursive: true });
const leer = (f) => JSON.parse(fs.readFileSync(f, "utf8")), escribir = (f, d) => fs.writeFileSync(f, JSON.stringify(d));
const CLAVE = "Prueba-Orden-2026!", sal = crypto.randomBytes(16), HASH = `scrypt$16384$8$1$${sal.toString("base64")}$${crypto.scryptSync(CLAVE, sal, 32, { N: 16384, r: 8, p: 1 }).toString("base64")}`;
const POR_FILA = 8, MIN_FILA = 3, HOST = "tienda.test"; // con este nombre la tienda se comporta como la pública: pedidos por WhatsApp
// La tabla aprobada por el dueño: este orden manda sobre lo que diga el catálogo.
const TABLA = { ropa: ["camisetas-oversize", "camisetas-estampadas", "camisas", "polos", "buzos", "chaquetas", "jeans", "pantalones", "bermudas"], deportivo: ["camisetas", "pantalonetas", "sudaderas", "conjuntos", "mujer"], zapatos: [],
  gorras: ["agropecuarias", "beliconas-y-placas", "humans-y-california", "tendencia", "pavas-y-portagorras"], accesorios: ["correas", "morrales"], perfumes: [] };
const cop = (v) => `$${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`, igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let bien = 0; const fallas = [];
const ver = (donde, n, ok, det = "") => { ok ? bien++ : fallas.push(`${donde} · ${n}`); console.log(`${ok ? "OK   " : "FALLA"} [${donde}] ${n}${ok || !det ? "" : ` → ${typeof det === "string" ? det : JSON.stringify(det)}`}`); };

/* ---------- Copias y servidores ---------- */
const limpiar = [];
async function levantar(puerto, preparar = () => {}, conScraper = false) {
  const dir = copiaAislada(raiz);
  if (!conScraper) fs.symlinkSync(path.join(raiz, "img"), path.join(dir, "img"), "junction"); // el scraper escribe fotos: en su copia no se enlaza la carpeta real
  preparar(dir);
  const s = spawn(process.execPath, ["server/server.js"], { cwd: dir, stdio: "ignore", env: { ...process.env, PORT: String(puerto), ADMIN_PASSWORD_HASH: HASH, COOKIE_SECURE: "0", DATA_DIR: path.join(dir, "pedidos"), SERVIR_TIENDA: "1", ORIGEN_TIENDA: "", CATALOGO_URL: "", CATALOGO_PRIVADO: "" } });
  limpiar.push(() => { s.kill(); if (!conScraper) fs.unlinkSync(path.join(dir, "img")); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${puerto}/salud`)).ok) break; } catch { /* arrancando */ } await espera(100); }
  return dir;
}
/* La tienda de hoy tiene pocas categorías con producto. Esta copia las llena todas con prendas pausadas y precio de mentira,
   para comprobar que el orden aguanta cuando el dueño apruebe ropa. */
function llenar(dir) {
  const cat = leer(path.join(dir, "catalogo.json")), n = {}, precios = [59900, 89900, 129900, 159900];
  for (const { producto: p } of leer(path.join(dir, "data/catalogo-pausado.json")).productos) {
    const k = `${p.cat}/${p.subcat}`, c = cat.categorias.find((x) => x.id === p.cat);
    if (!c || c.id === "gorras" || (c.sub?.length && !p.subcat) || (n[k] = (n[k] || 0) + 1) > 12) continue;
    const precio = precios[p.grupo.length % 4];
    cat.productos.push({ ...p, precio_confirmado: true, precio_desde: precio, variantes: p.variantes.map((v) => ({ ...v, precio_venta: precio, disponible: true })) });
  }
  escribir(path.join(dir, "catalogo.json"), cat);
}

/* ---------- Lo que debe verse, calculado desde el catálogo ---------- */
function esperado(dir) {
  const cat = leer(path.join(dir, "catalogo.json")), venta = cat.productos, disenos = (f) => new Set(venta.filter(f).map((p) => p.grupo)).size;
  const deCat = (id) => cat.categorias.find((c) => c.id === id) || { id, nombre: `(falta ${id})` };
  const cats = Object.entries(TABLA).map(([id, sub]) => ({ ...deCat(id), n: disenos((p) => p.cat === id), subs: sub.map((s) => (deCat(id).sub || []).find((x) => x.id === s) || { id: s, nombre: `(falta ${s})` }).map((s) => ({ ...s, n: disenos((p) => p.cat === id && p.subcat === s.id) })).filter((s) => s.n) })).filter((c) => c.n);
  return { arbol: cat.categorias, venta, cats, total: disenos(() => true) };
}

/* ---------- Funciones que corren dentro de la página ---------- */
const enPagina = {
  recorrer: async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.9) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 45)); } scrollTo({ top: 0, behavior: "instant" }); return true; },
  fotosListas: () => [...document.images].filter((i) => i.checkVisibility() && i.src && !(i.loading === "lazy" && !i.complete && !i.currentSrc)).every((i) => i.complete),
  rotas: () => [...document.images].filter((i) => i.checkVisibility() && i.complete && i.currentSrc && !i.naturalWidth).map((i) => i.currentSrc),
  desborde: () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  portada: () => {
    const v = (e) => e.checkVisibility() && e.getBoundingClientRect().height > 0, bl = [...document.querySelectorAll("[data-bloque]")].filter(v), y = (e) => e.getBoundingClientRect().top + scrollY;
    const lista = (s) => ({ n: s.querySelectorAll(".tarjeta").length, grupos: [...s.querySelectorAll(".tarjeta")].map((t) => t.dataset.grupo), anchos: [...s.querySelectorAll(".tarjeta")].map((t) => Math.round(t.getBoundingClientRect().width)), todo: !!s.querySelector(".ver-todo") });
    const sueltos = [...document.querySelectorAll("#portada > *, main > *")].filter((e) => v(e) && !e.matches("[data-bloque]") && !e.querySelector("[data-bloque]") && !e.closest("[data-bloque]")).map((e) => e.id || e.className || e.tagName);
    const precio = [...document.querySelectorAll(".tarjeta .t-precio")].find((e) => v(e) && /\$\d/.test(e.textContent)), ban = document.querySelector('[data-bloque="banner"]');
    return { bloques: bl.map((e) => e.dataset.cat || e.dataset.bloque), subeOrden: bl.map(y).every((a, i, l) => !i || a >= l[i - 1] - 1), sueltos, precio: precio ? y(precio) / innerHeight : 99, banner: ban.getBoundingClientRect().height / innerHeight,
      botonesBanner: ban.querySelectorAll("a, button").length, cuadros: [...document.querySelectorAll("#cuadros .cuadro strong")].map((e) => e.textContent), tamCuadros: [...new Set([...document.querySelectorAll("#cuadros .cuadro")].map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }))],
      nuevo: lista(document.querySelector("#b-nuevo")), filas: [...document.querySelectorAll('[data-bloque="fila"]')].map((s) => ({ cat: s.dataset.cat, ...lista(s) })), combos: document.querySelectorAll("#combos-fila > li").length, confianza: document.querySelectorAll('[data-bloque="confianza"] li').length,
      menu: [...document.querySelectorAll(".vert")].map((e) => e.textContent.trim()), menuMovil: [...document.querySelectorAll("#menu-movil > *")].map((e) => (e.querySelector("summary") || e).textContent.trim()), wa: [...document.querySelectorAll("a, button")].filter((e) => getComputedStyle(e).position === "fixed" && e.checkVisibility()).length };
  },
  pagina: () => ({ titulo: document.querySelector("#pag-titulo").textContent, cuenta: Number(/\d+/.exec(document.querySelector("#pag-cuenta").textContent)?.[0]), migas: document.querySelector("#migas").textContent.replace(/\s+/g, " ").trim(),
    subs: [...document.querySelectorAll("#subcats a")].map((a) => ({ nombre: a.firstChild.textContent.trim(), hash: a.getAttribute("href"), n: Number(a.querySelector("span")?.textContent || 0) })) }),
  abrirTodo: async () => { for (let i = 0; i < 60; i++) { const b = document.querySelector("#btn-mas"); if (!b || !b.checkVisibility()) break; b.click(); await new Promise((r) => setTimeout(r, 30)); } return true; },
  cuadricula: () => { const t = [...document.querySelectorAll("#grid .tarjeta")]; return { grupos: t.map((x) => x.dataset.grupo), anchos: [...new Set(t.map((x) => Math.round(x.getBoundingClientRect().width)))], fotos: [...new Set(t.map((x) => { const r = x.querySelector(".marco").getBoundingClientRect(); return (r.width / r.height).toFixed(2); }))], columnas: new Set(t.map((x) => Math.round(x.getBoundingClientRect().left))).size, sinPrecio: t.filter((x) => !/\$\d/.test(x.querySelector(".t-precio")?.textContent)).length, sellos: Math.max(0, ...t.map((x) => x.querySelectorAll(".sello").length)) }; },
};
const repetidos = (l) => l.filter((x, i) => l.indexOf(x) !== i);
/* La misma prenda dos veces en una lista: se mira con la referencia del título (y en gorras y perfumes con la foto), sin confiar en el grupo que calculó el catálogo. */
function mismaPrenda(grupos, venta) {
  const claves = grupos.map((g) => { const p = venta.find((x) => x.grupo === g); if (!p) return g; if (["gorras", "perfumes"].includes(p.cat)) return p.imagen_principal; const ref = p.titulo.split(/\s+/).filter((w) => /\d{2}/.test(w) && !/ml$/i.test(w))[0]; return ref ? `${p.titulo.split(" ")[0]} ${ref}` : g; });
  return [...repetidos(grupos), ...repetidos(claves)];
}

async function revisarTienda(nav, nombre, puerto, dir, ancho, alto) {
  const donde = `${nombre} ${ancho}`, ok = (n, c, d) => ver(donde, n, c, d), p = await nav.pestana(ancho, alto), U = `http://${HOST}:${puerto}/`, E = esperado(dir), movil = ancho < 760;
  const listo = () => p.hasta(() => document.readyState === "complete" && !("cargando" in document.documentElement.dataset), "que abra la tienda");
  const desbordes = [], rotas = [];
  const sano = async (que) => { await p.ev(enPagina.recorrer); await p.hasta(enPagina.fotosListas, `fotos de ${que}`).catch(() => {}); const d = await p.ev(enPagina.desborde); if (d > 0) desbordes.push(`${que}: ${d}px`); rotas.push(...(await p.ev(enPagina.rotas))); };

  /* Portada */
  await p.ir(U); await listo(); await sano("portada");
  const a = await p.ev(enPagina.portada), filas = E.cats.filter((c) => c.n >= MIN_FILA).map((c) => c.id), combos = a.bloques.includes("combos");
  if (capturas) await p.captura(path.join(capturas, `orden-${nombre}-portada-${ancho}.jpg`));
  ok("La portada tiene solo los bloques aprobados y en su orden", igual(a.bloques, ["aviso", "encabezado", "banner", "categorias", "nuevo", ...filas, ...(combos ? ["combos"] : []), "confianza", "pie"]) && a.subeOrden && !a.sueltos.length, { bloques: a.bloques, sueltos: a.sueltos });
  ok(`El banner ocupa máximo ${movil ? 60 : 70}% de la pantalla y tiene un solo botón`, a.banner <= (movil ? 0.6 : 0.7) + 0.005 && a.botonesBanner === 1, { alto: a.banner, botones: a.botonesBanner });
  ok(`El primer producto con precio sale antes de 2,5 pantallas (${a.precio.toFixed(2)})`, a.precio < 2.5);
  const menu = ["Nuevo", ...E.cats.map((c) => c.nombre), ...(combos ? ["Combos"] : [])];
  ok("El menú va en el orden de la tabla y sin categorías vacías", igual(movil ? a.menuMovil : a.menu, menu), movil ? a.menuMovil : a.menu);
  ok("Los cuadros de categorías: mismo orden, mismo tamaño, máximo 8", igual(a.cuadros, E.cats.slice(0, 8).map((c) => c.nombre)) && a.tamCuadros.length === 1, { cuadros: a.cuadros, tam: a.tamCuadros });
  ok("Las filas traen hasta 8 diseños y su «Ver todo»", [a.nuevo, ...a.filas].every((f) => f.n > 0 && f.n <= POR_FILA && f.todo) && a.combos <= 3 && a.confianza === 4, a);
  ok("Ningún diseño se repite por color en una misma lista de la portada", [a.nuevo, ...a.filas].every((f) => !mismaPrenda(f.grupos, E.venta).length), [a.nuevo, ...a.filas].map((f) => mismaPrenda(f.grupos, E.venta)));
  ok("Las tarjetas de la portada tienen el mismo ancho", new Set([a.nuevo, ...a.filas].flatMap((f) => f.anchos)).size === 1, [...new Set([a.nuevo, ...a.filas].flatMap((f) => f.anchos))]);
  ok("Hay un solo botón flotante de WhatsApp", a.wa === 1, String(a.wa));

  /* Categorías y subcategorías: cada una con su enlace */
  const malas = { vacias: [], cuenta: [], orden: [], repetidas: [], anchos: [], columnas: [], precio: [] }, vistos = new Map();
  const mirar = async (hash, n, etiqueta) => {
    await p.ev((h) => { location.hash = h; }, hash); await p.hasta((h) => location.hash === h && document.documentElement.dataset.vista === "pagina" && document.querySelectorAll("#grid .tarjeta").length > 0, `abrir ${hash}`, hash).catch(() => malas.vacias.push(hash));
    const g = await p.ev(enPagina.pagina); if (g.cuenta !== n) malas.cuenta.push(`${hash}: dice ${g.cuenta}, hay ${n}`);
    await p.ev(enPagina.abrirTodo); const q = await p.ev(enPagina.cuadricula);
    if (q.grupos.length !== n) malas.cuenta.push(`${hash}: muestra ${q.grupos.length}, hay ${n}`);
    const rep = mismaPrenda(q.grupos, E.venta); if (rep.length) malas.repetidas.push(hash, ...rep);
    if (q.anchos.length !== 1 || q.fotos.length !== 1 || q.fotos[0] !== "0.80") malas.anchos.push(`${hash}: ${q.anchos} ${q.fotos}`);
    if (q.columnas !== Math.min(n, movil ? 2 : 4)) malas.columnas.push(`${hash}: ${q.columnas}`);
    if (q.sinPrecio || q.sellos > 1) malas.precio.push(hash);
    await sano(etiqueta); return { ...g, grupos: q.grupos };
  };
  for (const c of E.cats) {
    const g = await mirar(`#${c.id}`, c.n, c.nombre);
    if (!igual(g.subs.filter((s) => s.nombre !== "Todo").map((s) => s.nombre), c.subs.map((s) => s.nombre))) malas.orden.push(`${c.id}: ${g.subs.map((s) => s.nombre)}`);
    if (capturas) await p.captura(path.join(capturas, `orden-${nombre}-${c.id}-${ancho}.jpg`));
    for (const x of g.grupos) vistos.set(x, [...(vistos.get(x) || []), c.id]);
    for (const s of c.subs) await mirar(`#${c.id}/${s.id}`, s.n, `${c.nombre} › ${s.nombre}`);
  }
  ok("Ninguna categoría visible está vacía y cada una dice cuántos diseños tiene", !malas.vacias.length && !malas.cuenta.length, [...malas.vacias, ...malas.cuenta]);
  ok("Las subcategorías van en el orden de la tabla", !malas.orden.length, malas.orden);
  ok("Cada diseño sale en una sola categoría y no falta ninguno", vistos.size === E.total && [...vistos.values()].every((l) => l.length === 1), { vistos: vistos.size, total: E.total });
  ok("Ningún diseño se repite por color dentro de una categoría", !malas.repetidas.length, malas.repetidas);
  ok("Las tarjetas de cada cuadrícula son iguales, con foto 4:5", !malas.anchos.length, malas.anchos);
  ok(`La cuadrícula tiene ${movil ? 2 : 4} columnas`, !malas.columnas.length, malas.columnas);
  ok("Toda tarjeta tiene precio y máximo un sello", !malas.precio.length, malas.precio);
  if (!movil) { await p.ev(() => { location.hash = "#gorras"; }); await p.vista(820, 1100); await espera(400); const t = await p.ev(enPagina.cuadricula); ok("En tablet la cuadrícula tiene 3 columnas", t.columnas === 3 && t.anchos.length === 1, t.columnas); await sano("tablet");
    const rotos = []; // el encabezado completo cabe en cualquier ancho, también con las 8 opciones
    for (const w of [1366, 1280, 1279, 1200, 1100, 980, 700]) { await p.vista(w, 900); await espera(120); const m = await p.ev(() => { const c = document.querySelector(".cabecera").getBoundingClientRect(), f = [...document.querySelectorAll(".cab-fila > *, .btn-cab, .vert")].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()); return { x: document.documentElement.scrollWidth - innerWidth, fuera: f.filter((r) => r.right > c.right + 1 || r.left < c.left - 1).length }; }); if (m.x > 0 || m.fuera) rotos.push(`${w}: ${JSON.stringify(m)}`); }
    ok("El encabezado cabe completo entre 700 y 1440 px", !rotos.length, rotos); await p.vista(ancho, alto); }

  /* Atrás vuelve al mismo punto */
  await p.ev(() => { location.hash = "#gorras"; }); await p.hasta(() => location.hash === "#gorras" && document.querySelectorAll("#grid .tarjeta").length > 8, "gorras");
  await espera(200); const y0 = await p.ev(async () => { scrollTo({ top: 1400, behavior: "instant" }); await new Promise((r) => setTimeout(r, 250)); const y = scrollY; document.querySelectorAll(".vert, .migas a, #migas a")[0].click(); return y; });
  await p.hasta(() => location.hash !== "#gorras", "salir de gorras"); await espera(500); await p.ev(() => history.back()); await p.hasta(() => location.hash === "#gorras", "volver"); await espera(600);
  const y1 = await p.ev(() => scrollY); ok("El botón atrás devuelve al mismo punto", Math.abs(y1 - y0) < 60, { antes: y0, despues: y1 });

  /* Compra: color, talla, carrito y mensaje de WhatsApp */
  const conColores = E.venta.find((x) => { const g = E.venta.filter((y) => y.grupo === x.grupo); return g.length > 1 && g.every((y) => y.variantes.some((v) => v.disponible)); });
  await p.ev((id) => { location.hash = `#p-${id}`; }, conColores.id); await p.hasta(() => document.querySelector("#ficha").open && document.querySelectorAll("#ficha-colores input").length > 1, "abrir la ficha");
  const antes = await p.ev(() => ({ foto: document.querySelector("#galeria img").src, hash: location.hash }));
  await p.tocar("#ficha-colores label:has(input:not(:checked))"); await espera(300);
  const tras = await p.ev(() => ({ foto: document.querySelector("#galeria img").src, hash: location.hash, tallas: [...document.querySelectorAll("#ficha-tallas input:not(:disabled)")].map((i) => i.value), nombre: document.querySelector("#ficha-titulo, #ficha h2").textContent }));
  const prod = E.venta.find((x) => `#p-${x.id}` === tras.hash), vars = (prod?.variantes || []).filter((v) => v.disponible);
  ok("Cambiar de color cambia la foto y el producto", !!prod && prod.grupo === conColores.grupo && tras.foto !== antes.foto && tras.hash !== antes.hash, { antes, tras });
  ok("Las tallas que ofrece son las de ese color", tras.tallas.length === new Set(vars.map((v) => v.talla)).size && tras.tallas.every((t) => vars.some((v) => v.talla.split(/\s*\/\s*/).includes(t) || v.talla.includes(t))), { tallas: tras.tallas, variantes: vars.map((v) => v.talla) });
  const elegida = tras.tallas.at(-1), variante = vars.find((v) => v.talla.split(/\s*\/\s*/).includes(elegida) || v.talla === elegida);
  await p.tocar("#ficha-tallas label:has(input:not(:disabled))", -1);
  const precio = await p.ev(() => document.querySelector("#ficha-precio").textContent.replace(/\s/g, "")); ok("El precio de la ficha es el del catálogo", precio === cop(variante.precio_venta), { ficha: precio, catalogo: cop(variante.precio_venta) });
  await p.tocar("#ficha-agregar"); await espera(400);
  const guardado = await p.ev(() => Object.values(localStorage).map((v) => { try { return JSON.parse(v); } catch { return null; } }).find((v) => Array.isArray(v) && v[0]?.pid));
  ok("El carrito guarda el id de producto y de variante originales", guardado?.length === 1 && guardado[0].pid === prod.id && guardado[0].vid === variante.id, guardado);
  if (!(await p.ev(() => document.querySelector("#carrito").open))) { await p.tocar("#ficha [data-cerrar], #ficha .cerrar"); await espera(400); await p.tocar("#btn-carrito"); }
  await p.hasta(() => document.querySelector("#carrito").open, "abrir el carrito"); await espera(500); await p.tocar("#ir-datos");
  await p.ev(() => {
    window.open = (u) => { window.__wa = u; return null; };
    const d = { nombre: "Ana Prueba", cedula: "1020304050", telefono: "3001234567", departamento: "Magdalena", ciudad: "Santa Marta", direccion: "Calle 10 # 20-30" };
    for (const [k, v] of Object.entries(d)) document.querySelector(`#c-${k}`).value = v;
  });
  await p.tocar("#c-acepto"); await p.tocar("#confirmar-datos");
  await p.hasta(() => !document.querySelector("#paso-pago").hidden, "llegar al pago"); await espera(200); await p.tocar("#pedir-wa");
  const wa = await p.ev(() => window.__wa || ""), texto = decodeURIComponent(wa.split("?text=")[1] || "").replace(/\u00a0/g, " "), sinEsp = texto.replace(/\$\s+/g, "$");
  const envio = variante.precio_venta >= 200000 ? 0 : 16000;
  ok("El mensaje de WhatsApp lleva el producto, la talla, el color y el precio correctos", /^https:\/\/wa\.me\/57\d{10}\?/.test(wa) && texto.includes(prod.nombre) && texto.includes(elegida) && (!prod.color || new RegExp(prod.color, "i").test(texto)) && texto.includes(`#p-${prod.id}`) && sinEsp.includes(cop(variante.precio_venta)) && sinEsp.includes(`Total: ${cop(variante.precio_venta + envio)}`), texto.slice(0, 400));

  ok("No hay scroll horizontal en ninguna página", !desbordes.length, desbordes);
  ok("No hay imágenes rotas", !rotas.length, rotas.slice(0, 5));
  ok("No hay errores en consola", !p.errores.length, p.errores.slice(0, 5));
}

/* ---------- Datos: lo que no se ve en pantalla ---------- */
function revisarDatos(dir) {
  const { arbol, venta } = esperado(dir), r = leer(path.join(dir, "data/revision.json")), { existe, estaFuera, cargarReglas } = require("../jarvis/categorias.js"), reglas = cargarReglas(dir), ok = (n, c, d) => ver("datos", n, c, d);
  ok("Todo producto a la venta tiene una categoría de la tabla y ninguno está sin clasificar", venta.every((p) => p.cat && existe(arbol, p.cat, p.subcat) && (p.subcat || !arbol.find((c) => c.id === p.cat).sub?.length)), venta.filter((p) => !p.cat || !p.subcat).map((p) => p.id).slice(0, 8));
  ok("El catálogo tiene las categorías y subcategorías de la tabla, en ese orden", igual(Object.fromEntries(arbol.map((c) => [c.id, (c.sub || []).map((s) => s.id)])), TABLA), arbol.map((c) => c.id));
  ok("Ni lisas ni blanks a la venta", !venta.some((p) => estaFuera(p, reglas)), venta.filter((p) => estaFuera(p, reglas)).map((p) => p.titulo));
  ok("Nada marcado como no publicable o en revisión está a la venta", !venta.some((p) => r.no_publicable[p.id] !== undefined || (r.a_revision[p.id] && r.decisiones[p.id]?.estado !== "aprobado")));
}

/* ---------- Panel: lo que cambia el dueño sobrevive al scraper ---------- */
async function revisarPanel(nav, puerto, dir, prenda) {
  const ok = (n, c, d) => ver("panel", n, c, d), p = await nav.pestana(1440, 900), U = `http://localhost:${puerto}`, dato = (f) => leer(path.join(dir, f));
  await p.ir(`${U}/admin`); await p.hasta(() => document.querySelector("#login") && !document.querySelector("#login").hidden, "ver el ingreso");
  await p.ev((c) => { document.querySelector("#clave").value = c; document.querySelector("#form-login").requestSubmit(); }, CLAVE); await p.hasta(() => !document.querySelector("#app").hidden, "entrar al panel");
  const vista = async (v, sel) => { await p.ev((x) => document.querySelector(`[data-vista="${x}"]`).click(), v); await p.hasta((s) => document.querySelectorAll(s).length > 0, `abrir ${v}`, sel); };
  await vista("catalogo", ".prenda");
  const gorras = dato("catalogo.json").productos.filter((x) => x.subcat === "agropecuarias").slice(0, 2);
  const enTendencia = () => Number(/Tendencia \((\d+)\)/.exec(document.querySelector("#c-cat").textContent)[1]), habia = await p.ev(enTendencia);
  await p.ev(() => { const s = document.querySelector("#c-cat"); s.value = "gorras/agropecuarias"; s.dispatchEvent(new Event("change")); });
  await p.ev((gs) => { for (const g of gs) document.querySelector(`[data-grupo="${g}"] input`).click(); document.querySelector("#c-destino").value = "gorras/tendencia"; document.querySelector("#c-lote .primario").click(); }, gorras.map((g) => g.grupo));
  await p.hasta((n) => Number(/Tendencia \((\d+)\)/.exec(document.querySelector("#c-cat").textContent)[1]) === n, "mover dos gorras", habia + 2);
  ok("Cambiar de categoría varias prendas a la vez", gorras.every((g) => dato("data/categorias-manual.json").grupos[g.grupo]?.subcat === "tendencia"));
  await vista("revision", ".diseno");
  const enRev = await p.ev(async () => { for (let i = 0; i < 60; i++) { const b = document.querySelector("#r-mas"); if (b.hidden) break; b.click(); } return [...document.querySelectorAll(".diseno")].flatMap((d) => [...d.querySelectorAll(".color")].map((c) => ({ id: c.dataset.id, no: !!c.querySelector(".no-publicable"), aprobar: !!c.querySelector(".primario"), fotos: c.querySelectorAll("img").length, sub: d.querySelector(".det-cab .sutil").textContent }))); });
  const r = dato("data/revision.json"), pausa = new Map(dato("data/catalogo-pausado.json").productos.map((x) => [x.id, x]));
  ok("En revisión solo trae lo pendiente o en duda, sin lisas ni blanks", enRev.length > 0 && enRev.every((x) => /pendiente de revisión visual|duda/i.test(pausa.get(x.id).motivo)) && enRev.length === [...pausa.values()].filter((x) => /pendiente de revisión visual|duda/i.test(x.motivo)).length, String(enRev.length));
  ok("Las estampadas van primero y todas muestran sus fotos", /estampada/i.test(enRev[0].sub) && enRev.every((x) => x.fotos > 0));
  ok("Lo que tiene marcas de terceros no ofrece aprobar", enRev.every((x) => (r.no_publicable[x.id] !== undefined) === x.no && x.no !== x.aprobar));
  const [aprobar, descartar] = [prenda.id, enRev.find((x) => x.aprobar && x.id !== prenda.id).id];
  const tocar = async (id, boton) => { await p.ev((i, b) => [...document.querySelectorAll(`[data-id="${i}"] button`)].find((x) => x.textContent === b).click(), id, boton); await p.hasta((i) => { const c = document.querySelector(`[data-id="${i}"]`); return !c; }, `${boton} ${id}`, id); };
  await tocar(aprobar, "Aprobar"); await p.ev(async () => { for (let i = 0; i < 60; i++) { const b = document.querySelector("#r-mas"); if (b.hidden) break; b.click(); } }); await tocar(descartar, "Descartar");
  const enVenta = (id) => dato("catalogo.json").productos.find((x) => x.id === id);
  ok("Lo aprobado sale a la venta con precio y categoría", enVenta(aprobar)?.precio_desde > 0 && enVenta(aprobar)?.cat === prenda.cat, JSON.stringify(enVenta(aprobar) || pausa.get(aprobar)?.motivo).slice(0, 200));
  const antes = { manual: dato("data/categorias-manual.json"), dec: dato("data/revision.json").decisiones, precio: enVenta(aprobar)?.precio_desde };
  const sim = await proveedorSimulado(dir); let act; try { act = await correrActualizacion(dir, sim.env); } finally { await sim.cerrar(); }
  ok("El scraper corre bien después de los cambios", act.ok, act.salida.slice(-400));
  ok("Las categorías puestas a mano siguen igual después del scraper", igual(antes.manual, dato("data/categorias-manual.json")) && gorras.every((g) => enVenta(g.id)?.subcat === "tendencia"));
  ok("Lo aprobado sigue a la venta y lo descartado sigue fuera después del scraper", igual(antes.dec, dato("data/revision.json").decisiones) && enVenta(aprobar)?.precio_desde === antes.precio && !enVenta(descartar));
  await p.ir(`http://${HOST}:${puerto}/#gorras/tendencia`); await p.hasta(() => document.querySelectorAll("#grid .tarjeta").length === 2, "ver Tendencia en la tienda").then(() => ok("La tienda muestra el cambio en su categoría", true), () => ok("La tienda muestra el cambio en su categoría", false));
}

(async () => {
  const pausados = leer(path.join(raiz, "data/catalogo-pausado.json")).productos, nop = leer(path.join(raiz, "data/revision.json")).no_publicable;
  const prenda = pausados.find((x) => /duda/i.test(x.motivo) && nop[x.id] === undefined && x.producto.variantes.some((v) => v.disponible)).producto;
  const [hoy, lleno, panel, nav] = await Promise.all([levantar(8793), levantar(8794, llenar),
    levantar(8795, (d) => { // costos inventados: solo para comprobar que aprobar calcula precio y publica
      escribir(path.join(d, "catalogo.privado.json"), { productos: { [prenda.id]: { costos: Object.fromEntries(prenda.variantes.map((v) => [v.id, 30000])) } } });
      fs.writeFileSync(path.join(d, ".env"), "CPA_OBJETIVO=10000\nGANANCIA_MINIMA=10000\n");
    }, true), abrirNavegador(process.argv[4], [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--proxy-bypass-list=${HOST};localhost;127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${[8793, 8794, 8795].map((x) => `http://${HOST}:${x}`)}` /* como con https */])]);
  limpiar.push(() => nav.cerrar());
  revisarDatos(hoy);
  const seguro = (donde, x) => x.catch((e) => ver(donde, "La prueba terminó", false, e.message));
  await Promise.all([seguro("hoy 1440", revisarTienda(nav, "hoy", 8793, hoy, 1440, 900)), seguro("hoy 390", revisarTienda(nav, "hoy", 8793, hoy, 390, 844)),
    seguro("panel", revisarPanel(nav, 8795, panel, prenda))]);
  await Promise.all([seguro("lleno 1440", revisarTienda(nav, "lleno", 8794, lleno, 1440, 900)), seguro("lleno 390", revisarTienda(nav, "lleno", 8794, lleno, 390, 844))]);
})().catch((e) => ver("orden", "La prueba terminó", false, e.stack)).finally(async () => {
  for (const f of limpiar.reverse()) { try { await f(); } catch (e) { console.warn("Limpieza:", e.message); } }
  console.log(`\nRESULTADO ORDEN: ${bien}/${bien + fallas.length}${fallas.length ? `\nFallas:\n- ${fallas.join("\n- ")}` : ""}`); process.exit(fallas.length ? 1 : 0);
});
