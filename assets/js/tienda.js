/* Tienda Samarian Jelly. Todo sale de catalogo.json: el menú, la portada, las categorías y los enlaces.
   El árbol de categorías (catalogo.categorias) fija el orden; una categoría sin productos a la venta no aparece en ninguna parte. */

/* ================= Configuración ================= */
const NOMBRE_TIENDA = "Samarian Jelly";
const NOMBRE_GORRAS = "Visaje";
const NOMBRE_MARCA = { visaje: NOMBRE_GORRAS, stayfit: "Stay Fit", escarlata: "Escarlata" };
const WHATSAPP = "573216209406";
const ENVIO_BASE = 16000;                      // COP, se cobra aparte salvo combo o promo
const PROMO_ENVIO_GRATIS = false;              // true = envío gratis en todo pedido (promoción activa)
const ENVIO_GRATIS_DESDE = 200000;             // envío gratis en compras desde este valor (igual en server/server.js y en el aviso de index.html)
const API_PRODUCCION = "";                     // URL pública del servidor de pedidos (carpeta server/). Vacío = pedidos solo por WhatsApp
const ES_LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const API_URL = ES_LOCAL ? `http://${location.hostname}:8787` : API_PRODUCCION;
// Píxeles: vacíos = no se carga nada ni se dispara ningún evento.
const PIXEL_META_ID = "";      // ej. "123456789012345"
const PIXEL_TIKTOK_ID = "";    // ej. "C1ABCDEF2GHIJK3LMNOP"
// Sellos de venta: SOLO con dato real (ventas, stock o curaduría documentada). Ley 1480: nada de escasez inventada.
const MAS_VENDIDOS = [];        // ids de producto, ej. ["esc-4226"]
const TENDENCIA_TIKTOK = [];    // ids con tendencia comprobada
const STOCK_LIMITADO = [];      // ids con pocas unidades reales
const WOMPI_PUBLIC_KEY = "";                   // pub_prod_... (requiere API_URL para firmar el pago)
const PAGO_EN_LINEA = Boolean(WOMPI_PUBLIC_KEY && API_URL); // la tienda solo ofrece pago en línea cuando de verdad funciona
const DEPARTAMENTOS = ["Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá", "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca", "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño", "Norte de Santander", "Putumayo", "Quindío", "Risaralda", "San Andrés y Providencia", "Santander", "Sucre", "Tolima", "Valle del Cauca", "Vaupés", "Vichada"];
const CAMPOS = [
  { id: "nombre", label: "Nombre completo", auto: "name", max: 80 },
  { id: "cedula", label: "Cédula", auto: "off", max: 12, modo: "numeric" },
  { id: "telefono", label: "Celular (WhatsApp)", auto: "tel-national", max: 13, modo: "numeric", tipo: "tel" },
  { id: "correo", label: "Correo (opcional, para tu comprobante)", auto: "email", max: 100, modo: "email", tipo: "email", opcional: true },
  { id: "departamento", label: "Departamento", auto: "address-level1", select: true },
  { id: "ciudad", label: "Ciudad o municipio", auto: "address-level2", max: 60 },
  { id: "direccion", label: "Dirección", auto: "address-line1", max: 120, ph: "Ej.: Calle 10 # 20-30, apto 501" },
  { id: "referencias", label: "Barrio y referencias (opcional)", auto: "address-line2", max: 200, ph: "Barrio, conjunto, torre o cómo llegar", area: true, opcional: true },
];
const POR_FILA = 8;                            // productos por fila en la portada
const POR_PAGINA = 24;                         // productos por tanda en una categoría
const MIN_FILA = 3;                            // una categoría con menos diseños no tiene fila propia en la portada
// Foto que representa a cada categoría en la portada (id de producto). Si ya no está a la venta, se usa la más nueva.
const FOTO_CATEGORIA = { gorras: "esc-7398" };
const CLAVE_CARRITO = "olaole_carrito_v1";      // se conserva para no vaciar carritos existentes
const CLAVE_ANTOJOS = "sj_antojos_v1";
// Datos del responsable para los documentos legales (Ley 1581 exige identificarlo). Completar antes de vender.
const LEGAL = { responsable: NOMBRE_TIENDA, documento: "", correo: "", domicilio: "Colombia" };
const LEGAL_VERSION = "2026-12-31";
let COMBO = { 1: 62900, 2: 114900, 3: 159900 };
let REGLAS_COMBO = {};

/* ================= Utilidades ================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const titulo = (s) => esc(s).replace(/ · Ref\. /, " · Ref.&nbsp;"); // la referencia nunca se parte en dos líneas
const formatoCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const cop = (v) => formatoCop.format(v).replace(/\s/g, "");
const reduceMov = matchMedia("(prefers-reduced-motion: reduce)");
const enCelular = matchMedia("(max-width: 759px)");
const waLink = (texto) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;
const icono = (id) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const normalizar = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function urlImg(u) {
  if (!u) return "";
  try { const x = new URL(u, document.baseURI); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; }
}
function img(u, ancho = 800) {
  const x = urlImg(u);
  if (!x.includes("cdn.shopify.com")) return x;
  const limpio = x.split("?")[0].replace(/(_\d+x\d+|_small|_medium|_large|_grande|_master)(\.(jpe?g|png|webp))$/i, "$2");
  return `${limpio}?width=${ancho}`;
}
// Foto de tarjeta: las propias ya vienen en 4:5 desde img/m e img/s (encuadre.py); las demás se piden del ancho justo.
const liviana = (u) => (/^\/?img\/g\//.test(u || "") ? urlImg(u.replace("img/g/", "img/m/").replace(/\.jpg$/, ".webp")) : "");
const chica = (m) => m.replace("img/m/", "img/s/"), juego = (m) => `${chica(m)} 400w, ${m} 600w`;
const completa = (u) => liviana(u).replace("img/m/", "img/f/") || img(u, 1000); // la foto entera, para la ficha
const fotoChica = (u) => chica(liviana(u)) || img(u, 400);
function fuentes(u, sizes) {
  const m = liviana(u);
  return m ? `src="${esc(chica(m))}" srcset="${esc(juego(m))}" sizes="${sizes}" data-fit="cover"` : `src="${esc(img(u, 480))}" srcset="${[320, 480, 720, 1000].map((w) => `${esc(img(u, w))} ${w}w`).join(", ")}" sizes="${sizes}" crossorigin="anonymous" data-enc`;
}
const conPrecio = (p) => p.precio_confirmado === true && Number.isFinite(p.precio_desde);
const esCombo = (p) => p.combo === true && conPrecio(p);
const fotoPrincipal = (p) => p.imagen_modelo_ia || p.imagen_principal;
const fotosDe = (p) => [...new Set([fotoPrincipal(p), p.imagen_principal, ...(p.galeria || [])].filter(Boolean))];
// Código corto para pedir sin confusiones: hay muchas gorras con el mismo nombre.
function codigoDe(p) {
  const g = p.categoria === "Gorras" && /Ref\.?\s*(\d+)/i.exec(p.titulo)?.[1];
  if (g) return `${g}-${p.id.replace(/\D/g, "")}`;
  return /\b(\d{2,}[A-Z]\d{2,}(?:-\d+)?|[A-Z]{2,5}\d{2,}|\d{5,})\b/.exec(p.titulo)?.[1] || "";
}
function limpiarTalla(t) {
  const x = String(t || "").replace(/\s*\(\s*\d+\s*disp\.?\s*\)/gi, "").replace(/\b(Marcas\s*)?1\.1\b\s*·?\s*/gi, "").replace(/^\s*·\s*|\s*·\s*$/g, "").trim();
  return !x ? "Talla única" : /^perfumes?$/i.test(x) ? "Frasco" : x;
}
function sello(p) { // máximo uno por tarjeta, y solo con dato real
  const s = MAS_VENDIDOS.includes(p.id) ? "Más vendido" : TENDENCIA_TIKTOK.includes(p.id) ? "Tendencia" : STOCK_LIMITADO.includes(p.id) ? "Stock limitado" : "";
  return s ? `<span class="sello">${s}</span>` : "";
}
// Píxeles de Meta y TikTok: solo si hay ID configurado. Lleva los UTM de la visita.
const UTM = (() => { try { const q = new URLSearchParams(location.search), u = {}; ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach((k) => { if (q.get(k)) u[k] = q.get(k).slice(0, 80); }); if (Object.keys(u).length) sessionStorage.setItem("sj_utm", JSON.stringify(u)); return JSON.parse(sessionStorage.getItem("sj_utm") || "{}"); } catch { return {}; } })();
function cargarPixeles() {
  if (/^\d{6,20}$/.test(PIXEL_META_ID)) {
    const f = (window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); }); f.push = f; f.loaded = true; f.version = "2.0"; f.queue = []; window._fbq = f;
    const s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js"; document.head.append(s);
    fbq("init", PIXEL_META_ID); fbq("track", "PageView", UTM);
  }
  if (/^[A-Z0-9]{10,30}$/.test(PIXEL_TIKTOK_ID)) {
    const q = []; window.ttq = { _q: q, track: (...a) => q.push(["track", ...a]), page: () => q.push(["page"]) };
    const s = document.createElement("script"); s.async = true; s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${PIXEL_TIKTOK_ID}&lib=ttq`; document.head.append(s);
    ttq.page();
  }
}
function medir(evento, datos = {}) {
  const d = { currency: "COP", ...datos, ...UTM };
  try { if (window.fbq && PIXEL_META_ID) fbq("track", evento, d); } catch { /* sin píxel */ }
  const tt = { ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout", Purchase: "CompletePayment" }[evento];
  try { if (window.ttq && PIXEL_TIKTOK_ID && tt) ttq.track(tt, d); } catch { /* sin píxel */ }
}
cargarPixeles();

let toastTimer;
function toast(texto, conBoton = false) {
  const t = $("#toast"), dialogos = document.querySelectorAll("dialog[open]");
  (dialogos[dialogos.length - 1] || document.body).append(t); // dentro del diálogo abierto; si no, quedaría tapado
  $("#toast-txt").textContent = texto;
  $("#toast-btn").hidden = !conBoton;
  requestAnimationFrame(() => t.classList.add("visible"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("visible"), 5000);
}

/* ================= Encuadre de fotos ================= */
// Foto de estudio con fondo claro y liso: se muestra completa sobre el fondo parejo de la tarjeta.
// Fondo liso de otro color: la tarjeta toma ese color. Foto de ambiente: llena el marco si es vertical o casi cuadrada; la horizontal va completa, para no cortar la prenda.
const cacheEncuadre = new Map();
function analizarFoto(im) {
  const w = im.naturalWidth, h = im.naturalHeight, r = { a: w / h, baja: Math.max(w, h) < 800, aclarar: 0, fondo: "" };
  try {
    const W = 48, H = Math.max(8, Math.round((48 * h) / w)), c = document.createElement("canvas"); c.width = W; c.height = H;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.drawImage(im, 0, 0, W, H);
    const d = cx.getImageData(0, 0, W, H).data, px = [], m = [0, 0, 0], s = [0, 0, 0];
    for (let x = 0; x < W; x++) px.push(x, x + (H - 1) * W);
    for (let y = 1; y < H - 1; y++) px.push(y * W, y * W + W - 1);
    for (const i of px) for (let k = 0; k < 3; k++) { const v = d[i * 4 + k]; m[k] += v; s[k] += v * v; }
    for (let k = 0; k < 3; k++) { m[k] /= px.length; s[k] = Math.sqrt(Math.max(0, s[k] / px.length - m[k] ** 2)); }
    const min = Math.min(...m);
    if ((s[0] + s[1] + s[2]) / 3 < 16) { if (min >= 222) r.aclarar = Math.min(1.15, 255 / min).toFixed(3); else r.fondo = `rgb(${m.map(Math.round).join(" ")})`; }
  } catch { /* foto de otro sitio sin permiso de lectura: se trata como foto de ambiente */ }
  return r;
}
function encuadrar(im) {
  if (!im.naturalWidth) return;
  const k = im.currentSrc || im.src;
  if (!cacheEncuadre.has(k)) cacheEncuadre.set(k, analizarFoto(im));
  const r = cacheEncuadre.get(k);
  if (r.baja) im.dataset.baja = "1";
  if (r.aclarar) { im.dataset.fondo = "parejo"; im.dataset.fit = "contain"; im.style.filter = `brightness(${r.aclarar})`; }
  else { delete im.dataset.fondo; im.style.filter = ""; im.dataset.fit = im.closest(".g-item") ? (r.a > 0.7 && r.a < 1.12 ? "cover" : "contain") : r.a < (r.fondo ? 0.96 : 1.12) ? "cover" : "contain"; }
  im.style.backgroundColor = im.dataset.fit === "contain" ? r.fondo : "";
  const pieza = im.closest(".g-item");
  if (pieza && pieza.parentElement.dataset.n === "1") { pieza.closest(".ficha-media").style.setProperty("--a", Math.min(1.8, Math.max(0.7, r.a)).toFixed(3)); im.dataset.fit = "contain"; } // una sola foto: el marco toma su forma
  if (Math.min(im.naturalWidth, im.naturalHeight) < 300) { const g = im.closest(".g-item"); if (g && g.parentElement.children.length > 1) g.remove(); }
}
document.addEventListener("load", (e) => { const t = e.target; if (t.tagName === "IMG" && t.hasAttribute("data-enc")) encuadrar(t); }, true);

/* ================= Diseños: una tarjeta por referencia, con sus colores ================= */
const ORDEN_TALLAS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "4XL"];
const ES_TALLA = /^(X{0,4}S|M|X{0,4}L|\dXL|\d{1,3}([.,]5)?(\s*(EUR?|COL|US|ML))?|[67](\s?\d\/\d)?|única.*|talla única.*)$/i;
const ordenTalla = (a, b) => { const ia = ORDEN_TALLAS.indexOf(a), ib = ORDEN_TALLAS.indexOf(b); if (ia >= 0 && ib >= 0) return ia - ib; const na = parseFloat(a), nb = parseFloat(b); return Number.isFinite(na) && Number.isFinite(nb) ? na - nb : a.localeCompare(b, "es"); };
const mismaTalla = (t) => (/^X{2,4}L$/.test(t) ? `${t.length - 1}XL` : t.replace(" · Ajustable", "")); // XXL y 2XL son la misma: un solo filtro
function partir(v) { // "Verde / M" → color Verde, talla M
  const t = v.talla.split(/\s+\/\s+/).map((s) => s.trim()).filter(Boolean), i = t.length > 1 ? t.findIndex((x) => !ES_TALLA.test(x)) : -1;
  return i < 0 ? { color: "", talla: v.talla } : { color: t[i].charAt(0).toUpperCase() + t[i].slice(1).toLowerCase(), talla: t.filter((_, k) => k !== i).join(" / ").toUpperCase() };
}
function armarDiseno(piezas) {
  const colores = [];
  for (const p of piezas) {
    const partes = p.variantes.map(partir), varios = new Set(partes.map((x) => x.color)).size > 1;
    p.variantes.forEach((v, i) => {
      const color = (varios ? partes[i].color : p.color || partes[i].color) || "", talla = partes[i].talla;
      let c = colores.find((x) => x.color === color);
      if (!c) colores.push(c = { color, p, tallas: [] });
      if (!c.tallas.some((x) => x.talla === talla)) c.tallas.push({ talla, p, v }); // cada talla conserva el id de producto y de variante originales
    });
  }
  colores.forEach((c) => c.tallas.sort((a, b) => ordenTalla(a.talla, b.talla)));
  const p = piezas[0];
  return { grupo: p.grupo, nombre: p.nombre, cat: p.cat, subcat: p.subcat || null, genero: p.genero, colores, ids: piezas.map((x) => x.id), alta: piezas.reduce((m, x) => ((x.alta || "") > m ? x.alta : m), "") };
}
const preciosDe = (c) => c.tallas.map((t) => t.v.precio_venta);
function textoPrecio(c) { const l = preciosDe(c), min = Math.min(...l); return new Set(l).size > 1 ? `Desde ${cop(min)}` : cop(min); }
function textoTallas(c) { const l = c.tallas.map((t) => t.talla.split(" · ")[0]); return l.length > 8 ? cuantos(l.length, "talla", "tallas") : l.join(" · "); }
const TONOS = { negro: "#17151A", blanco: "#FFFFFF", crema: "#EFE4CB", beige: "#D9C3A0", arena: "#D8C7A3", caqui: "#B9A16B", gris: "#9A9AA0", "gris claro": "#C9C9CE", "gris oscuro": "#55565C", "gris azulado": "#7D8A99", "gris cafe": "#8E8378", azul: "#2F55B5", "azul oscuro": "#1C2745", "azul claro": "#9CC3E6", "azul rey": "#1F3FBF", "azul crema": "#A9B9C9", "azul gris": "#6E7F93", "azul grisaceo": "#6E7F93",
  verde: "#3F6B45", "verde oscuro": "#1F3D2B", "verde claro": "#A9CFA3", "verde oliva": "#6B6B3A", "verde militar": "#4B5138", "verde grisaceo": "#7F8C7C", "te verde": "#B7C19A", menta: "#A8E0CB", rojo: "#C0202C", vinotinto: "#5E1626", rosado: "#F0B3C2", cafe: "#5C3B28", "cafe claro": "#A67B5B", "cafe oscuro": "#3B2519", marron: "#6B4430", amarillo: "#F2C230", limon: "#D9E04A", naranja: "#E8772E", durazno: "#F2B999", morado: "#6A3E9C" };
const tonoDe = (n) => TONOS[normalizar(n)] || "#B9B3C6";
function muestra(color) { const [a, b] = String(color).split(" y "); return `<svg viewBox="0 0 2 2" aria-hidden="true"><path fill="${tonoDe(a)}" d="M0 0h2v2H0z"/>${b ? `<path fill="${tonoDe(b)}" d="M1 0h1v2H1z"/>` : ""}</svg>`; }

/* ================= Estado ================= */
const SIN_FILTROS = () => ({ talla: "", color: "", precio: "", orden: "rec", texto: "" });
const estado = { productos: [], porId: new Map(), arbol: [], disenos: [], porGrupo: new Map(), ruta: { tipo: "portada" }, base: [], lista: [], mostrados: 0, f: SIN_FILTROS() };
async function cargarCatalogo() {
  const res = await fetch("catalogo.json");
  if (!res.ok) throw new Error("No se pudo cargar el catálogo");
  const data = await res.json();
  if (!Array.isArray(data.productos) || !Array.isArray(data.categorias)) throw new Error("Catálogo incompleto");
  return data;
}
const catDe = (id) => estado.arbol.find((c) => c.id === id);
const marcaDe = (d) => catDe(d.cat)?.marca || "todo";
const enCat = (cat, sub) => estado.disenos.filter((d) => d.cat === cat && (!sub || d.subcat === sub));
const catsConVenta = () => estado.arbol.filter((c) => enCat(c.id).length);
const subsConVenta = (c) => c.sub.filter((s) => enCat(c.id, s.id).length);
const rangoSub = (d) => { const i = estado.arbol.findIndex((c) => c.id === d.cat); return i * 100 + Math.max(0, estado.arbol[i].sub.findIndex((s) => s.id === d.subcat)); };
const numeroId = (d) => Math.max(...d.ids.map((x) => Number(String(x).replace(/\D/g, "")) || 0));
const masNuevo = (a, b) => b.alta.localeCompare(a.alta) || numeroId(b) - numeroId(a);
// Orden de una categoría: subcategorías como en la tabla, cada referencia junta y lo más nuevo primero.
function ordenar(lista) {
  const nuevoDe = new Map(); [...lista].sort(masNuevo).forEach((d, i) => { const k = `${d.subcat}|${d.nombre}`; if (!nuevoDe.has(k)) nuevoDe.set(k, i); });
  return [...lista].sort((a, b) => rangoSub(a) - rangoSub(b) || nuevoDe.get(`${a.subcat}|${a.nombre}`) - nuevoDe.get(`${b.subcat}|${b.nombre}`) || masNuevo(a, b));
}
// Muestra variada: lo más nuevo de cada subcategoría, por turnos y sin repetir nombre hasta que haga falta.
function variados(lista) {
  const grupos = new Map(); [...lista].sort((a, b) => rangoSub(a) - rangoSub(b) || masNuevo(a, b)).forEach((d) => { const k = rangoSub(d); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(d); });
  for (const [k, l] of grupos) { const porNombre = new Map(); l.forEach((d) => { if (!porNombre.has(d.nombre)) porNombre.set(d.nombre, []); porNombre.get(d.nombre).push(d); }); grupos.set(k, turnos([...porNombre.values()])); }
  return turnos([...grupos.values()]);
}
function turnos(listas) { const r = []; for (let i = 0; listas.some((l) => l[i]); i++) listas.forEach((l) => l[i] && r.push(l[i])); return r; }

/* ================= Favoritos ================= */
let antojos = (() => { try { const a = JSON.parse(localStorage.getItem(CLAVE_ANTOJOS) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(0, 60) : []; } catch { return []; } })();
const esAntojo = (d) => d.ids.some((id) => antojos.includes(id));
const colorDeId = (d, id) => Math.max(0, d.colores.findIndex((c) => c.tallas.some((t) => t.p.id === id)));
function alternarAntojo(d, id) {
  antojos = esAntojo(d) ? antojos.filter((x) => !d.ids.includes(x)) : [id, ...antojos].slice(0, 60);
  try { localStorage.setItem(CLAVE_ANTOJOS, JSON.stringify(antojos)); } catch { /* sin almacenamiento */ }
  document.querySelectorAll(`[data-antojo="${CSS.escape(d.grupo)}"]`).forEach((b) => b.setAttribute("aria-pressed", String(esAntojo(d))));
  pintarContadorAntojos();
  toast(esAntojo(d) ? "Guardado en tus favoritos." : "Quitado de tus favoritos.");
}
const antojosVigentes = () => antojos.map((id) => ({ id, d: estado.porId.has(id) && estado.porGrupo.get(estado.porId.get(id).grupo) })).filter((x) => x.d);
function pintarContadorAntojos() {
  const n = antojosVigentes().length;
  $("#contador-antojos").hidden = !n; $("#contador-antojos").textContent = n;
  $("#btn-antojos").setAttribute("aria-label", `Mis favoritos, ${cuantos(n, "guardado", "guardados")}`);
}
function abrirAntojos() {
  const lista = antojosVigentes();
  $("#antojos-intro").textContent = lista.length ? "Los precios se actualizan solos." : "Aún no tienes favoritos. Toca el corazón en cualquier producto para guardarlo aquí.";
  $("#lista-antojos").innerHTML = lista.map(({ id, d }) => { const c = d.colores[colorDeId(d, id)]; return `<li><img src="${esc(fotoChica(fotoPrincipal(c.p)))}" alt="" loading="lazy" width="72" height="90" /><div><h3>${esc(d.nombre)}</h3><p>${esc(textoPrecio(c))}</p></div>
    <div class="acc"><button type="button" data-ver="${esc(id)}">Ver</button><button type="button" data-quitar-antojo="${esc(id)}">Quitar</button></div></li>`; }).join("");
  const comp = $("#antojos-compartir");
  comp.hidden = !lista.length;
  if (lista.length) comp.href = waLink(`Mis favoritos de ${NOMBRE_TIENDA}:\n${lista.slice(0, 10).map(({ id, d }) => `• ${d.nombre} — ${location.origin}${location.pathname}#p-${id}`).join("\n")}`);
  if (!$("#antojos").open) $("#antojos").showModal();
}

/* ================= Tarjeta ================= */
const TAM_TARJETA = "(min-width: 1024px) 24vw, (min-width: 760px) 32vw, 48vw", MAX_CIRCULOS = 4; // con más colores se ven 3 círculos y "+N"
function tarjeta(d, { o = 0, pronto = false, nivel = 3 } = {}) {
  const c = d.colores[o], p = c.p, varios = d.colores.length > 1, orden = varios ? [o, ...d.colores.keys()].filter((x, i, a) => a.indexOf(x) === i).slice(0, d.colores.length > MAX_CIRCULOS ? MAX_CIRCULOS - 1 : MAX_CIRCULOS).sort((a, b) => a - b) : [];
  const circulo = (i) => `<button type="button" class="color" data-color="${i}" aria-pressed="${i === o}" aria-label="Color ${esc(d.colores[i].color || i + 1)}">${muestra(d.colores[i].color)}</button>`;
  return `<article class="tarjeta" data-grupo="${esc(d.grupo)}" data-o="${o}">
    <a class="t-foto" href="#p-${esc(p.id)}" tabindex="-1" aria-hidden="true"><span class="marco"><img ${fuentes(fotoPrincipal(p), TAM_TARJETA)} alt="${esc(altDe(d, c))}" ${pronto ? `fetchpriority="high"` : `loading="lazy"`} decoding="async" width="600" height="750" /></span></a>
    ${sello(p)}
    <button class="btn-antojo" type="button" data-antojo="${esc(d.grupo)}" aria-pressed="${esAntojo(d)}" aria-label="Guardar ${esc(d.nombre)} en mis favoritos">${icono("corazon")}</button>
    <div class="t-info">
      <h${nivel} class="t-titulo"><a href="#p-${esc(p.id)}">${titulo(d.nombre)}</a></h${nivel}>
      <p class="t-precio">${esc(textoPrecio(c))}</p>
      ${varios ? `<div class="t-colores" role="group" aria-label="Colores">${orden.map(circulo).join("")}${d.colores.length > orden.length ? `<span class="mas-colores">+${d.colores.length - orden.length}</span>` : ""}</div>` : ""}
      <p class="t-tallas">${esc(textoTallas(c))}</p>
    </div>
  </article>`;
}
const altDe = (d, c) => `${d.nombre}${c.color ? `, color ${c.color.toLowerCase()}` : ""}`;
// Tocar un color cambia la foto, el precio, las tallas y el enlace de esa misma tarjeta.
function cambiarColor(art, o) {
  const d = estado.porGrupo.get(art.dataset.grupo), c = d.colores[o], im = $("img", art), u = fotoPrincipal(c.p);
  art.dataset.o = o;
  art.querySelectorAll('a[href^="#p-"]').forEach((a) => a.setAttribute("href", `#p-${c.p.id}`));
  const t = document.createElement("template"); t.innerHTML = `<img ${fuentes(u, TAM_TARJETA)} alt="${esc(altDe(d, c))}" decoding="async" width="600" height="750" />`;
  im.replaceWith(t.content.firstChild);
  $(".t-precio", art).textContent = textoPrecio(c); $(".t-tallas", art).textContent = textoTallas(c);
  art.querySelectorAll(".color").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.color) === o)));
}

/* ================= Menú ================= */
const RUTA_CAT = (c, s) => `#${c.id}${s ? `/${s.id}` : ""}`;
function entradasMenu() {
  const l = [];
  if (estado.disenos.length) l.push({ id: "nuevo", nombre: "Nuevo", href: "#nuevo" });
  catsConVenta().forEach((c) => l.push({ id: c.id, nombre: c.nombre, href: RUTA_CAT(c), subs: subsConVenta(c), c }));
  if (combosActivos().length) l.push({ id: "combos", nombre: "Combos", href: "#combos" });
  return l;
}
const actualMenu = () => (estado.ruta.tipo === "cat" ? estado.ruta.cat.id : estado.ruta.tipo);
function pintarMenu() {
  const l = entradasMenu(), hoy = actualMenu(), sub = estado.ruta.sub?.id, act = (x) => (x ? 'aria-current="page"' : "");
  // En computador, Ropa abre un panel con sus subcategorías en columnas; las demás van directo a su página.
  $("#menu").innerHTML = l.map((x) => x.id === "ropa" && x.subs.length
    ? `<button type="button" class="vert" data-panel="ropa" aria-expanded="false" aria-controls="panel-menu" ${act(hoy === "ropa")}>${esc(x.nombre)}${icono("abajo")}</button>`
    : `<a class="vert" href="${x.href}" ${act(x.id === hoy)}>${esc(x.nombre)}</a>`).join("");
  const ropa = l.find((x) => x.id === "ropa");
  if (ropa) {
    const cols = new Map(); ropa.subs.forEach((s) => { const k = s.grupo || ropa.nombre; if (!cols.has(k)) cols.set(k, []); cols.get(k).push(s); });
    $("#panel-menu").innerHTML = [...cols].map(([t, ss], i) => `<div><h3>${esc(t)}</h3><ul>${i === 0 ? `<li><a href="#ropa">Ver toda la ropa</a></li>` : ""}${ss.map((s) => `<li><a href="${RUTA_CAT(ropa.c, s)}" ${act(hoy === "ropa" && s.id === sub)}>${esc(s.nombre)}</a></li>`).join("")}</ul></div>`).join("");
  }
  abrirPanel(false);
  $("#menu-movil").innerHTML = l.map((x) => x.subs?.length
    ? `<details ${x.id === hoy ? "open" : ""}><summary>${esc(x.nombre)}${icono("abajo")}</summary><ul><li><a href="${x.href}" ${act(x.id === hoy && !sub)}>Ver todo</a></li>${x.subs.map((s) => `<li><a href="${RUTA_CAT(x.c, s)}" ${act(x.id === hoy && s.id === sub)}>${esc(s.nombre)}</a></li>`).join("")}</ul></details>`
    : `<a href="${x.href}" ${act(x.id === hoy)}>${esc(x.nombre)}</a>`).join("");
  $("#pie-menu").innerHTML = l.map((x) => `<li><a href="${x.href}">${esc(x.nombre)}</a></li>`).join("");
}
function abrirPanel(abrir) {
  const b = $('[data-panel="ropa"]'); $("#panel-menu").hidden = !abrir || !b;
  b?.setAttribute("aria-expanded", String(Boolean(abrir)));
}

/* ================= Portada ================= */
function pintarPortada() {
  const cats = catsConVenta(), n = Math.min(cats.length, 8);
  $("#b-categorias").hidden = !n;
  $("#cuadros").style.setProperty("--n", n); $("#cuadros").dataset.n = n;
  const tam = `(min-width: 760px) ${Math.round(94 / Math.min(4, Math.max(1, n)))}vw, 48vw`;
  $("#cuadros").innerHTML = cats.slice(0, 8).map((c) => {
    const l = enCat(c.id), d = l.find((x) => x.ids.includes(FOTO_CATEGORIA[c.id])) || [...l].sort(masNuevo)[0], p = estado.porId.get(FOTO_CATEGORIA[c.id]) || d.colores[0].p;
    const u = fotoPrincipal(p), m = liviana(u); // con menos de 4 cuadros son anchos en computador: ahí va la foto completa
    return `<li><a class="cuadro" href="${RUTA_CAT(c)}">${m && n < 4 ? `<picture><source media="(max-width: 759px)" srcset="${esc(juego(m))}" sizes="48vw" /><img src="${esc(img(u))}" alt="" loading="lazy" decoding="async" width="640" height="640" /></picture>` : `<img ${fuentes(u, tam)} alt="" loading="lazy" decoding="async" width="640" height="640" />`}<strong>${esc(c.nombre)}</strong></a></li>`;
  }).join("");
  const nuevos = variados(estado.disenos).slice(0, POR_FILA), vistos = new Set(nuevos.map((d) => d.grupo));
  $("#b-nuevo").hidden = !nuevos.length;
  $("#g-nuevo").innerHTML = nuevos.map((d) => tarjeta(d)).join("");
  document.querySelectorAll('[data-bloque="fila"]').forEach((x) => x.remove());
  $("#b-combos").insertAdjacentHTML("beforebegin", cats.filter((c) => enCat(c.id).length >= MIN_FILA).map((c) => {
    const l = variados(enCat(c.id)), m = [...l.filter((d) => !vistos.has(d.grupo)), ...l.filter((d) => vistos.has(d.grupo))].slice(0, POR_FILA);
    return `<section data-bloque="fila" data-cat="${c.id}" aria-labelledby="t-${c.id}"><div class="cab-bloque"><h2 class="tit" id="t-${c.id}">${esc(c.nombre)}</h2><a class="ver-todo" href="${RUTA_CAT(c)}" aria-label="Ver todo en ${esc(c.nombre)}">Ver todo</a></div><div class="grid">${m.map((d) => tarjeta(d)).join("")}</div></section>`;
  }).join(""));
  pintarFranjaCombos();
  // Si la gorra del banner deja de venderse, el banner muestra el producto más nuevo.
  const b = $("#banner-img");
  if (b.dataset.pid && !estado.porId.has(b.dataset.pid) && nuevos.length) { const c = nuevos[0].colores[0]; b.removeAttribute("srcset"); b.src = img(fotoPrincipal(c.p), 800); b.alt = altDe(nuevos[0], c); b.dataset.pid = c.p.id; }
}

/* ================= Página de categoría ================= */
function tituloRuta(r) {
  if (r.tipo === "cat") return r.sub ? r.sub.nombre : r.cat.nombre;
  return { nuevo: "Lo más nuevo", combos: "Combos", buscar: "Buscar" }[r.tipo] || NOMBRE_TIENDA;
}
function productosDe(r) {
  if (r.tipo === "cat") return ordenar(enCat(r.cat.id, r.sub?.id));
  if (r.tipo === "nuevo") return variados(estado.disenos).slice(0, POR_PAGINA);
  if (r.tipo === "buscar") return ordenar(estado.disenos);
  return [];
}
function pintarPagina({ mostrados = POR_PAGINA, f = null } = {}) {
  const r = estado.ruta, combos = r.tipo === "combos", buscar = r.tipo === "buscar", marca = r.tipo === "cat" && NOMBRE_MARCA[r.cat.marca];
  const migas = [["Inicio", "#todo"], ...(r.sub ? [[r.cat.nombre, RUTA_CAT(r.cat)]] : [])];
  $("#migas").innerHTML = migas.map(([t, h]) => `<li><a href="${h}">${esc(t)}</a></li>`).join("") + `<li><span aria-current="page">${esc(tituloRuta(r))}</span></li>`;
  $("#pag-titulo").textContent = marca && !r.sub ? `${r.cat.nombre} ${marca}` : tituloRuta(r);
  const subs = r.tipo === "cat" ? subsConVenta(r.cat) : [];
  $("#subcats").hidden = !subs.length;
  $("#subcats").innerHTML = !subs.length ? "" : `<a class="chip" href="${RUTA_CAT(r.cat)}" ${r.sub ? "" : 'aria-current="page"'}>Todo</a>` + subs.map((s) => `<a class="chip" href="${RUTA_CAT(r.cat, s)}" ${s.id === r.sub?.id ? 'aria-current="page"' : ""}>${esc(s.nombre)} <span>${enCat(r.cat.id, s.id).length}</span></a>`).join("");
  const elegida = $("#subcats [aria-current]"); $("#subcats").scrollLeft = elegida ? elegida.offsetLeft - $("#subcats").offsetLeft - 20 : 0; // en celular los botones se deslizan: el elegido queda a la vista
  $("#herramientas").hidden = combos; $("#campo-buscar").hidden = !buscar;
  $("#combo-ops").hidden = !combos; $("#grid").hidden = combos;
  estado.base = productosDe(r); estado.f = f ? { ...SIN_FILTROS(), ...f } : SIN_FILTROS();
  if (buscar) { if (!f) estado.f.texto = r.q || ""; $("#f-texto").value = estado.f.texto; }
  if (combos) { $("#pag-cuenta").textContent = cuantos(combosActivos().length, "combo", "combos"); $("#vacio").hidden = true; $("#btn-mas").hidden = true; $("#grid").innerHTML = ""; pintarCombos(); }
  else { pintarFiltros(); aplicarFiltros(mostrados); }
  prepararExtra(r);
}

/* ---- Filtros: talla, color y precio. Solo se ofrece un filtro si hay de dónde escoger ---- */
const RANGOS = [["0-60000", "Hasta $60.000", 0, 60000], ["60000-100000", "$60.000 a $100.000", 60000.01, 100000], ["100000-150000", "$100.000 a $150.000", 100000.01, 150000], ["150000-", "Más de $150.000", 150000.01, Infinity]];
const enRango = (precio, id) => { const r = RANGOS.find((x) => x[0] === id); return !r || (precio >= r[2] && precio <= r[3]); };
// ¿Qué color del diseño cumple todos los filtros a la vez? -1 = ninguno
const opcionQueCumple = (d, f) => d.colores.findIndex((c) => (!f.color || c.color === f.color) && c.tallas.some((t) => (!f.talla || mismaTalla(t.talla) === f.talla) && enRango(t.v.precio_venta, f.precio)));
function pintarFiltros() {
  // En la búsqueda los filtros salen de los resultados, no de todo el catálogo.
  const f = estado.f, cs = conTexto(estado.base, f.texto).flatMap((d) => d.colores), ts = cs.flatMap((c) => c.tallas);
  const tallas = [...new Set(ts.map((t) => mismaTalla(t.talla)))].sort(ordenTalla), colores = [...new Set(cs.map((c) => c.color).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const rangos = RANGOS.filter((r) => ts.some((t) => enRango(t.v.precio_venta, r[0]))), precios = new Set(ts.map((t) => t.v.precio_venta)).size;
  if (!tallas.includes(f.talla)) f.talla = ""; if (!colores.includes(f.color)) f.color = ""; if (!rangos.some((r) => r[0] === f.precio)) f.precio = "";
  const op = (v, t, x) => `<option value="${esc(v)}" ${v === x ? "selected" : ""}>${esc(t)}</option>`;
  const sel = (id, nombre, todos, l) => (l.length < 2 ? "" : `<label class="campo">${nombre}<select name="${id}">${op("", todos, f[id])}${l.map(([v, t]) => op(v, t, f[id])).join("")}</select></label>`);
  $("#filtros").innerHTML = sel("talla", "Talla", "Todas", tallas.map((t) => [t, t])) + sel("color", "Color", "Todos", colores.map((c) => [c, c])) + sel("precio", "Precio", "Todos", rangos.map((r) => [r[0], r[1]]))
    + `<button class="quitar-filtros" type="button" data-quitar-filtros hidden>Quitar filtros</button>`
    + `<label class="campo orden">Ordenar por<select name="orden">${[["rec", "Recomendado"], ["nuevo", "Lo más nuevo"], ...(precios > 1 ? [["menor", "Menor precio"], ["mayor", "Mayor precio"]] : [])].map(([v, t]) => op(v, t, f.orden)).join("")}</select></label>`;
}
const textoDe = (d) => (d.busqueda ??= normalizar([d.nombre, catDe(d.cat)?.nombre, catDe(d.cat)?.sub.find((s) => s.id === d.subcat)?.nombre, NOMBRE_MARCA[marcaDe(d)], ...d.colores.flatMap((c) => [c.color, c.p.titulo, codigoDe(c.p)])].join(" ")));
const palabrasDe = (t) => normalizar(t).split(/\s+/).filter(Boolean);
const conTexto = (l, t) => { const ws = palabrasDe(t); return ws.length ? l.filter((d) => ws.every((w) => textoDe(d).includes(w))) : l; };
function aplicarFiltros(mostrados = POR_PAGINA) {
  const f = estado.f, palabras = palabrasDe(f.texto), buscar = estado.ruta.tipo === "buscar";
  let l = conTexto(estado.base, f.texto).map((d) => ({ d, o: opcionQueCumple(d, f) })).filter((x) => x.o >= 0);
  if (buscar && !palabras.length) l = [];
  if (f.orden === "nuevo") l.sort((a, b) => masNuevo(a.d, b.d));
  if (f.orden === "menor" || f.orden === "mayor") l.sort((a, b) => (f.orden === "menor" ? 1 : -1) * (Math.min(...preciosDe(a.d.colores[a.o])) - Math.min(...preciosDe(b.d.colores[b.o]))));
  estado.lista = l; estado.mostrados = 0;
  const n = ["talla", "color", "precio"].filter((k) => f[k]).length;
  $("#abrir-filtros-txt").textContent = n ? `Filtros (${n})` : $("#filtros").children.length > 2 ? "Filtros y orden" : "Ordenar";
  $("#panel-filtros-titulo").textContent = $("#filtros").children.length > 2 ? "Filtros" : "Ordenar";
  const q = $("[data-quitar-filtros]"); if (q) q.hidden = !n;
  $("#ver-filtrados").textContent = `Ver ${cuantos(l.length, "diseño", "diseños")}`;
  $("#pag-cuenta").textContent = buscar && !palabras.length ? "" : cuantos(l.length, buscar ? "resultado" : "diseño", buscar ? "resultados" : "diseños");
  $("#abrir-filtros").hidden = !l.length && !n; $("#filtros").hidden = !l.length && !n;
  $("#vacio").hidden = l.length > 0;
  $("#vacio-txt").textContent = !buscar || (palabras.length && n) ? "Ningún diseño cumple con esos filtros." : palabras.length ? `No encontramos nada con “${f.texto}”. Prueba con otra palabra.` : "Escribe el nombre, el color o la referencia de lo que buscas.";
  $("#limpiar").hidden = !n;
  $("#grid").innerHTML = "";
  mostrarMas(Math.max(POR_PAGINA, mostrados));
}
function mostrarMas(n = POR_PAGINA) {
  const desde = estado.mostrados, lote = estado.lista.slice(desde, desde + n), nivel = 2;
  $("#grid").insertAdjacentHTML("beforeend", lote.map((x, i) => tarjeta(x.d, { o: x.o, pronto: !("espera" in document.documentElement.dataset) && desde + i < (enCelular.matches ? 2 : 4), nivel })).join(""));
  estado.mostrados += lote.length;
  $("#btn-mas").hidden = estado.mostrados >= estado.lista.length;
  $("#btn-mas").textContent = `Ver más (faltan ${estado.lista.length - estado.mostrados})`;
}
function quitarFiltros() { estado.f = { ...SIN_FILTROS(), orden: estado.f.orden, texto: estado.f.texto }; pintarFiltros(); aplicarFiltros(); }
// En celular el mismo formulario vive dentro de un panel.
function ubicarFiltros() { if (enCelular.matches) $("#hueco-filtros").append($("#filtros")); else { if ($("#panel-filtros").open) $("#panel-filtros").close(); $("#herramientas").append($("#filtros")); } }

/* ---- Visor 3D de gorras y escenario de perfumes: debajo de los productos y solo se cargan al acercarse ---- */
const EXTRAS = { gorras: ["./visor-gorras.js", "montarVisor"], perfumes: ["./escenario.js", "montarEscenario"] };
let extra = { id: "", obs: null, api: null };
function prepararExtra(r) {
  const id = r.tipo === "cat" && !r.sub && EXTRAS[r.cat.id] ? r.cat.id : "", hueco = $("#extra");
  extra.obs?.disconnect(); extra.api?.desmontar(); extra = { id, obs: null, api: null };
  hueco.innerHTML = ""; hueco.style.minHeight = id ? "560px" : "";
  if (!id) return;
  const cargar = async () => {
    extra.obs?.disconnect();
    try { const m = await import(EXTRAS[id][0]); if (extra.id === id && !extra.api) { extra.api = await m[EXTRAS[id][1]](hueco, contexto()); hueco.style.minHeight = ""; } }
    catch { hueco.style.minHeight = ""; } // sin visor, la página sigue completa
  };
  extra.obs = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) cargar(); }, { rootMargin: "400px 0px" });
  extra.obs.observe(hueco);
}
const contexto = () => ({ $, esc, cop, icono, img, reduceMov, waLink, COMBO, NOMBRE_TIENDA, disenos: ordenar(enCat(estado.ruta.cat.id)), subs: subsConVenta(estado.ruta.cat), fotoPrincipal, fotosDe, textoPrecio, agregar, abrir: (id) => ir(`#p-${id}`), cargarImagen });
function cargarImagen(src) {
  return new Promise((ok, mal) => { const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async"; im.onload = () => ok(im); im.onerror = () => mal(new Error("imagen")); im.src = src; });
}

/* ================= Ficha ================= */
const ficha = $("#ficha");
let actual = null; // { d: diseño, o: color elegido, talla }
function tipoGuia(d) { return d.cat === "gorras" ? "gorras" : d.cat === "zapatos" ? "calzado" : ["jeans", "pantalones", "bermudas", "pantalonetas", "sudaderas"].includes(d.subcat) ? "pantalones" : ["perfumes", "accesorios"].includes(d.cat) ? null : "superiores"; }
const elegida = () => actual.d.colores[actual.o].tallas.find((t) => t.talla === actual.talla) || null;
function pintarFicha(id) {
  const p = estado.porId.get(id), d = p && estado.porGrupo.get(p.grupo); if (!d) return false;
  medir("ViewContent", { value: p.precio_desde, content_ids: [p.id], content_name: d.nombre, content_type: "product" });
  actual = { d, o: colorDeId(d, id), talla: null };
  ficha.dataset.marca = marcaDe(d);
  $("#ficha-titulo").innerHTML = titulo(d.nombre); $(".ficha-media").style.removeProperty("--a");
  $("#ficha-antojo").dataset.antojo = d.grupo; $("#ficha-antojo").setAttribute("aria-pressed", String(esAntojo(d)));
  $("#abrir-guia").hidden = !tipoGuia(d);
  const gorra = d.cat === "gorras", envio = gorra
    ? `<strong>Envío ${cop(ENVIO_BASE)}</strong> a toda Colombia. Gratis si llevas 2 gorras (${cop(COMBO[2])}) o 3 (${cop(COMBO[3])}), o en compras desde ${cop(ENVIO_GRATIS_DESDE)}.`
    : `<strong>Envío ${cop(ENVIO_BASE)}</strong> a toda Colombia. Gratis en compras desde ${cop(ENVIO_GRATIS_DESDE)}.`;
  $("#ficha-notas").innerHTML = [["efectivo", "<strong>Pago contra entrega:</strong> pagas en efectivo cuando recibes."], ["camion", envio]].map(([i, t]) => `<li>${icono(i)}<span>${t}</span></li>`).join("");
  pintarColor(); pintarOutfit(d);
  ficha.scrollTop = 0; $("#galeria").scrollLeft = 0;
  return true;
}
// Descripción con lo que de verdad se sabe del producto: nada de materiales ni promesas sin confirmar.
function descripcion(d) {
  const c = catDe(d.cat), s = c?.sub.find((x) => x.id === d.subcat), cod = codigoDe(d.colores[actual.o].p), fin = cod ? ` Código para pedirla: ${cod}.` : "";
  if (d.cat === "gorras") return /^(portagorras|pava)/i.test(d.nombre) ? `${d.nombre.split(" · ")[0]} ${NOMBRE_GORRAS}. Talla única.${fin}` : `Gorra ${NOMBRE_GORRAS}, línea ${s?.nombre || c.nombre}. Talla única ajustable.${fin}`;
  const quien = { hombre: " para hombre", mujer: " para mujer" }[d.genero] || "", nc = d.colores.map((x) => x.color).filter(Boolean), marca = NOMBRE_MARCA[c?.marca];
  return `${d.nombre.split(" · ")[0]}${quien}${marca ? `, de ${marca}` : ""}.${nc.length > 1 ? ` Disponible en ${nc.length} colores: ${nc.map((x) => x.toLowerCase()).join(", ")}.` : nc.length ? ` Color ${nc[0].toLowerCase()}.` : ""}${fin}`;
}
function pintarColor() {
  const { d, o } = actual, c = d.colores[o], fotos = fotosDe(c.p), varios = d.colores.length > 1;
  if (!c.tallas.some((t) => t.talla === actual.talla)) actual.talla = c.tallas.length === 1 ? c.tallas[0].talla : null;
  $("#galeria").dataset.n = fotos.length;
  if (c.p.proporcion) $("#galeria").closest(".ficha-media").style.setProperty("--a", Math.min(1.8, Math.max(0.7, c.p.proporcion))); else $("#galeria").closest(".ficha-media").style.removeProperty("--a");
  $("#galeria").innerHTML = fotos.map((f, i) => `<button type="button" class="g-item" data-zoom="${esc(f)}" aria-label="Ampliar foto ${i + 1} de ${fotos.length}">
    <img src="${esc(completa(f))}" data-hi="${esc(img(f, 2000))}" alt="${i === 0 ? esc(altDe(d, c)) : ""}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" crossorigin="anonymous" data-enc draggable="false" width="800" height="1000" /><span class="pista-zoom">${icono("lupa")}Ampliar</span></button>`).join("");
  $("#galeria-cuenta").textContent = fotos.length > 1 ? `1 / ${fotos.length}` : "";
  $("#ficha-colores").hidden = !c.color;
  $("#ficha-colores").innerHTML = !c.color ? "" : `<legend>Color<output>${esc(c.color)}</output></legend>${varios ? `<div class="ops colores">${d.colores.map((x, i) => `<label class="color"><input type="radio" name="color" value="${i}" ${i === o ? "checked" : ""} aria-label="${esc(x.color)}" />${muestra(x.color)}</label>`).join("")}</div>` : ""}`;
  // Todas las tallas del diseño: las que no hay en este color se ven tachadas.
  const todas = [...new Set(d.colores.flatMap((x) => x.tallas.map((t) => t.talla)))].sort(ordenTalla), rotulo = d.cat === "perfumes" ? "Presentación" : "Talla";
  $("#ficha-tallas").innerHTML = `<legend>${rotulo}</legend><div class="ops">${todas.map((t) => { const hay = c.tallas.some((x) => x.talla === t); return `<label class="op"><input type="radio" name="talla" value="${esc(t)}" ${t === actual.talla ? "checked" : ""} ${hay ? "" : "disabled"} /><span>${esc(t)}</span></label>`; }).join("")}</div>`;
  $("#ficha-desc").textContent = descripcion(d);
  $("#ficha-error").textContent = "";
  pintarPrecio();
}
function pintarPrecio() { const t = elegida(); $("#ficha-precio").textContent = t ? cop(t.v.precio_venta) : textoPrecio(actual.d.colores[actual.o]); }
// Completa el outfit: primero otras categorías, después otra línea de la misma. Máximo 4.
function pintarOutfit(d) {
  const va = (x) => x !== d && (x.genero === d.genero || !["hombre", "mujer"].includes(x.genero) || !["hombre", "mujer"].includes(d.genero));
  const otras = turnos(catsConVenta().filter((c) => c.id !== d.cat).map((c) => variados(enCat(c.id).filter(va)))), misma = variados(enCat(d.cat).filter((x) => va(x) && x.subcat !== d.subcat)), resto = variados(enCat(d.cat).filter((x) => va(x) && x.subcat === d.subcat));
  const l = [...otras, ...misma, ...resto].slice(0, 4);
  $("#outfit").hidden = !l.length;
  $("#g-outfit").innerHTML = l.map((x) => tarjeta(x)).join("");
}

/* ================= Combos ================= */
// Reglas en catalogo.json → reglas_combo; el servidor recalcula con assets/js/combos.js. Un combo sin prendas a la venta no aparece.
const SETS = { outfit: ["camiseta", "pantaloneta", "gorra"], stayfit: ["top-deportivo", "pantaloneta"] };
const packs = { 2: [], 3: [] }, sets = { outfit: [], stayfit: [] }, tallaSet = { outfit: "M", stayfit: "M" };
const rolDe = (p) => (esCombo(p) ? "gorra" : p.combo_rol || null);
const conRol = (r) => estado.disenos.flatMap((d) => d.colores.map((c) => c.p)).filter((p, i, a) => rolDe(p) === r && a.indexOf(p) === i);
const tallaDe = (v) => (String(v.talla).split("/").map((x) => x.trim()).find((x) => /^(X{0,2}S|M|X{0,3}L|\dXL)$/i.test(x)) || "").toUpperCase();
const tallasSet = (k) => { const ts = sets[k].filter((p) => rolDe(p) !== "gorra").map((p) => new Set(p.variantes.map(tallaDe).filter(Boolean))); return ["XS", "S", "M", "L", "XL", "XXL", "3XL"].filter((t) => ts.every((s) => s.has(t))); };
const setActivo = (k) => REGLAS_COMBO[k]?.activo === true && REGLAS_COMBO[k].descuento > 0 && SETS[k].every((r) => conRol(r).length);
const combosActivos = () => [...Object.keys(SETS).filter(setActivo).map((k) => ({ k })), ...(conRol("gorra").length >= 3 ? [{ n: 2 }, { n: 3 }] : [])];
const gorrasPack = () => { const l = conRol("gorra"), g = l.filter((p) => p.subcat !== "pavas-y-portagorras"); return g.length >= 3 ? g : l; }; // un combo de gorras se muestra con gorras
const alAzar = (l) => l[Math.floor(Math.random() * l.length)];
function armarPack(n, primera = false) {
  if (primera) { const l = ((g) => variados(estado.disenos.filter((d) => g.includes(d.colores[0].p))).map((d) => d.colores[0].p))(gorrasPack()); packs[n] = n === 2 ? l.slice(0, 2) : l.slice(2, 5).length === 3 ? l.slice(2, 5) : l.slice(0, 3); return; }
  const l = gorrasPack(), r = []; while (r.length < n) { const p = alAzar(l); if (!r.includes(p)) r.push(p); } packs[n] = r;
}
function armarSet(k) {
  for (let t = 0; t < 40; t++) { sets[k] = SETS[k].map((r) => alAzar(conRol(r))); if (tallasSet(k).length) break; }
  const ts = tallasSet(k); if (!ts.includes(tallaSet[k])) tallaSet[k] = ts.includes("M") ? "M" : ts[0] || "";
}
const varianteSet = (p, k) => (rolDe(p) === "gorra" ? p.variantes[0] : p.variantes.find((v) => tallaDe(v) === tallaSet[k]));
function datosCombo({ k, n }) {
  if (k) {
    if (sets[k].length !== SETS[k].length) armarSet(k);
    const antes = sets[k].reduce((s, p) => s + (varianteSet(p, k)?.precio_venta || p.precio_desde), 0), d = REGLAS_COMBO[k].descuento;
    return { id: k, piezas: sets[k], nombre: REGLAS_COMBO[k].nombre || "Combo", antes, precio: antes - d };
  }
  if (packs[n].length !== n) armarPack(n, true);
  return { id: `gorras-${n}`, piezas: packs[n], nombre: `${n} gorras ${NOMBRE_GORRAS}`, antes: COMBO[1] * n, precio: COMBO[n] };
}
const precioCombo = (c) => `<p class="pack-precio"><s aria-label="Antes">${cop(c.antes)}</s><strong>${cop(c.precio)}</strong></p>`;
function pintarFranjaCombos() {
  const l = combosActivos().slice(0, 3).map(datosCombo);
  $("#b-combos").hidden = !l.length; $("#combos-fila").style.setProperty("--n", l.length);
  $("#combos-fila").innerHTML = l.map((c) => `<li><a class="combo-mini" href="#combos"><span class="fotos">${c.piezas.map((p) => `<img src="${esc(fotoChica(fotoPrincipal(p)))}" alt="" loading="lazy" decoding="async" width="160" height="200" />`).join("")}</span><span><h3>${esc(c.nombre)}</h3>${precioCombo(c)}<small>Ahorras ${cop(c.antes - c.precio)} y el envío es gratis</small></span></a></li>`).join("");
}
function pintarCombos() {
  $("#combo-ops").innerHTML = combosActivos().map((x) => {
    const c = datosCombo(x);
    return `<li class="pack-card" data-n="${x.n || ""}" data-set="${x.k || ""}">
      <div class="pack-fotos">${c.piezas.map((p, i) => `<button type="button" class="pack-foto" data-cambiar="${i}" aria-label="Cambiar ${esc(p.nombre)} por otra"><img src="${esc(fotoChica(fotoPrincipal(p)))}" alt="" width="200" height="250" decoding="async" /><span class="cambiar">Cambiar</span></button>`).join("")}</div>
      <h2>${esc(c.nombre)}</h2>${precioCombo(c)}
      <p class="pack-ahorro">Ahorras ${cop(c.antes - c.precio)} y el envío es gratis.</p>
      <p class="pack-nombres">${c.piezas.map((p) => titulo(p.nombre)).join(", ")}</p>
      ${x.k ? `<label class="pack-talla">Talla de la ropa <select data-talla-set="${x.k}">${tallasSet(x.k).map((t) => `<option ${t === tallaSet[x.k] ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}
      <div class="pack-acciones"><button type="button" class="btn btn-primario" data-agregar-combo>Agregar al carrito</button><button type="button" class="pack-otra" data-otro>Ver otra combinación</button></div>
    </li>`;
  }).join("");
}
function clicCombo(e) {
  const card = e.target.closest(".pack-card"); if (!card) return;
  const n = Number(card.dataset.n) || 0, k = card.dataset.set, cambiar = e.target.closest("[data-cambiar]"), foco = (s) => $(`.pack-card[data-n="${n || ""}"][data-set="${k}"] ${s}`)?.focus();
  if (cambiar) {
    const i = Number(cambiar.dataset.cambiar), l = k ? sets[k] : packs[n], base = k ? conRol(SETS[k][i]) : gorrasPack(), prev = l[i];
    for (let t = 0; t < 40; t++) { const o = alAzar(base); if (l.includes(o)) continue; l[i] = o; if (!k || tallasSet(k).length) break; l[i] = prev; }
    if (k && !tallasSet(k).includes(tallaSet[k])) tallaSet[k] = tallasSet(k)[0];
    pintarCombos(); foco(`[data-cambiar="${i}"]`);
  } else if (e.target.closest("[data-otro]")) { if (k) armarSet(k); else armarPack(n); pintarCombos(); foco("[data-otro]"); }
  else if (e.target.closest("[data-agregar-combo]")) {
    const vs = k ? sets[k].map((p) => [p, varianteSet(p, k)]) : packs[n].map((p) => [p, p.variantes[0]]);
    if (vs.some(([, v]) => !v)) return toast("Esa talla no está en todas las piezas. Elige otra.");
    vs.forEach(([p, v]) => sumar(p.id, v.id));
    medir("AddToCart", { value: datosCombo({ k, n }).precio, content_ids: vs.map(([p]) => p.id), content_type: "product_group" });
    if (pasoActual !== "carrito") irPaso("carrito");
    guardarCarrito(); pintarCarrito(); abrirCarrito();
  }
}

/* ---- Transformaciones con zoom y paneo (zoom a pantalla completa) ---- */
function crearLienzo(cont, imagen, salida) {
  const z = { s: 1, x: 0, y: 0, max: 4, punteros: new Map(), raf: 0 };
  const medida = () => cont.getBoundingClientRect();
  const limitar = () => {
    const r = medida();
    z.x = Math.min(0, Math.max(r.width - r.width * z.s, z.x));
    z.y = Math.min(0, Math.max(r.height - r.height * z.s, z.y));
  };
  const pintar = () => { z.raf = 0; imagen.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`; if (salida) salida.textContent = `${Math.round(z.s * 100)}%`; };
  const pedir = () => { if (!z.raf) z.raf = requestAnimationFrame(pintar); };
  const escalarEn = (f, px, py) => {
    const r = medida(), nuevo = Math.max(1, Math.min(z.max, z.s * f));
    const cx = px ?? r.width / 2, cy = py ?? r.height / 2;
    z.x = cx - ((cx - z.x) * nuevo) / z.s; z.y = cy - ((cy - z.y) * nuevo) / z.s; z.s = nuevo;
    if (z.s === 1) { z.x = 0; z.y = 0; }
    limitar(); pedir();
  };
  const reset = () => { z.s = 1; z.x = 0; z.y = 0; pedir(); };
  const fijarMax = () => {
    // no ampliar más allá de lo que la foto aguanta (evita pixelado): ~1,6x su resolución real
    const r = medida(), nat = imagen.naturalWidth || 1000;
    z.max = Math.max(2, Math.min(6, (nat / Math.max(1, r.width)) * 1.6));
  };
  imagen.addEventListener("load", fijarMax);
  cont.addEventListener("pointerdown", (e) => { cont.setPointerCapture(e.pointerId); const r = medida(); z.punteros.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top }); });
  cont.addEventListener("pointermove", (e) => {
    const prev = z.punteros.get(e.pointerId);
    if (!prev) return;
    const r = medida(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (z.punteros.size === 2) {
      const [a, b] = [...z.punteros.values()], antes = Math.hypot(a.x - b.x, a.y - b.y);
      prev.x = x; prev.y = y;
      const [c, d] = [...z.punteros.values()], ahora = Math.hypot(c.x - d.x, c.y - d.y);
      if (antes > 0) escalarEn(ahora / antes, (c.x + d.x) / 2, (c.y + d.y) / 2);
      return;
    }
    const dx = x - prev.x, dy = y - prev.y; prev.x = x; prev.y = y;
    if (z.s > 1) { z.x += dx; z.y += dy; limitar(); pedir(); }
  });
  const soltar = (e) => z.punteros.delete(e.pointerId);
  cont.addEventListener("pointerup", soltar); cont.addEventListener("pointercancel", soltar);
  cont.addEventListener("wheel", (e) => { e.preventDefault(); const r = medida(); escalarEn(e.deltaY > 0 ? 0.87 : 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  cont.addEventListener("dblclick", (e) => { const r = medida(); if (z.s > 1) reset(); else escalarEn(2.5, e.clientX - r.left, e.clientY - r.top); });
  return { escalar: (f) => escalarEn(f), reset, fijarMax };
}


/* ---- Lupa en la galería (ratón) ---- */
const galeria = $("#galeria");
galeria.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  const item = e.target.closest(".g-item"); if (!item) return;
  const im = item.querySelector("img"), r = item.getBoundingClientRect();
  if (im.dataset.hi && im.src !== im.dataset.hi) im.src = im.dataset.hi;
  item.classList.add("lupa");
  const max = im.dataset.baja ? 1.6 : 2.2;
  im.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  im.style.transform = `scale(${max})`;
});
galeria.addEventListener("pointerout", (e) => { const item = e.target.closest(".g-item"); if (!item || item.contains(e.relatedTarget)) return; item.classList.remove("lupa"); item.querySelector("img").style.transform = ""; });
galeria.addEventListener("scroll", () => { const n = galeria.children.length; if (n > 1) $("#galeria-cuenta").textContent = `${Math.round(galeria.scrollLeft / galeria.clientWidth) + 1} / ${n}`; }, { passive: true });
galeria.addEventListener("click", (e) => { const b = e.target.closest("[data-zoom]"); if (b) abrirZoom(b.dataset.zoom); });

/* ---- Zoom a pantalla completa ---- */
const zoom = $("#zoom");
const zoomLienzo = crearLienzo($("#zoom-lienzo"), $("#zoom-img"), $("#zoom-nivel"));
function abrirZoom(u) { const im = $("#zoom-img"); im.src = img(u, 2400); im.alt = actual ? `${actual.d.nombre}, detalle` : ""; zoomLienzo.reset(); if (!zoom.open) zoom.showModal(); }
document.querySelector(".zoom-ctrl").addEventListener("click", (e) => { const b = e.target.closest("[data-z]"); if (b) zoomLienzo.escalar(b.dataset.z === "mas" ? 1.5 : 1 / 1.5); });

/* ---- Guía de tallas y horma ---- */
const GUIAS = {
  superiores: { nombre: "Camisetas, polos y buzos", cols: ["Talla", "Ancho de pecho", "Largo"], filas: [["S", "50 cm", "70 cm"], ["M", "53 cm", "72 cm"], ["L", "56 cm", "74 cm"], ["XL", "59 cm", "76 cm"], ["2XL", "62 cm", "78 cm"]], horma: true, como: "Mide de axila a axila con la prenda estirada sobre una mesa, y el largo desde el punto más alto del hombro." },
  pantalones: { nombre: "Pantalones y jeans", cols: ["Talla", "Cintura", "Cadera"], filas: [["28", "72 cm", "90 cm"], ["30", "76 cm", "94 cm"], ["32", "81 cm", "99 cm"], ["34", "86 cm", "104 cm"], ["36", "91 cm", "109 cm"], ["38", "96 cm", "114 cm"]], horma: true, como: "Mide tu cintura donde normalmente usas el pantalón, sin apretar la cinta." },
  calzado: { nombre: "Calzado", cols: ["Colombia / EU", "US hombre", "Largo del pie"], filas: [["38", "6", "24 cm"], ["39", "6.5", "24.5 cm"], ["40", "7.5", "25.5 cm"], ["41", "8", "26 cm"], ["42", "9", "27 cm"], ["43", "10", "28 cm"], ["44", "10.5", "28.5 cm"]], horma: false, como: "Párate sobre una hoja, marca el talón y el dedo más largo, y mide la distancia." },
  gorras: { nombre: "Gorras", cols: ["Talla", "Contorno de cabeza"], filas: [["Ajustable / snapback", "55 a 60 cm"], ["7", "55,8 cm"], ["7 1/8", "56,8 cm"], ["7 1/4", "57,7 cm"], ["7 3/8", "58,7 cm"], ["7 1/2", "59,6 cm"], ["7 5/8", "60,6 cm"]], horma: false, como: "Pasa la cinta métrica por la frente, un dedo arriba de las cejas, y por encima de las orejas." },
};
const guiaEstado = { tipo: "superiores", horma: "regular", habitual: "M" };
function recomendar() { const g = GUIAS[guiaEstado.tipo], t = g.filas.map((f) => f[0]), i = t.indexOf(guiaEstado.habitual); if (i < 0) return null; return t[Math.min(t.length - 1, i + (guiaEstado.horma === "oversize" ? 1 : 0))]; }
function pintarGuia() {
  const g = GUIAS[guiaEstado.tipo];
  if (g.horma && !g.filas.some((f) => f[0] === guiaEstado.habitual)) guiaEstado.habitual = g.filas[Math.floor(g.filas.length / 2) - (g.filas.length > 5 ? 1 : 0)][0];
  const reco = g.horma ? recomendar() : null;
  const textoHorma = { ajustada: "Pide tu talla de siempre: la horma regular queda cerca del cuerpo sin apretar.", regular: "Pide tu talla de siempre.", oversize: guiaEstado.tipo === "pantalones" ? "Para que te quede suelto, sube una talla." : "Para el efecto oversize, sube una talla: hombros caídos y largo extra." }[guiaEstado.horma];
  $("#guia-cuerpo").innerHTML = `<p class="etiqueta">Guía de tallas y horma</p><h2 id="guia-titulo">${esc(g.nombre)}</h2>
    <div class="pestanas" role="tablist" aria-label="Tipo de producto">${Object.entries(GUIAS).map(([k, x]) => `<button type="button" role="tab" data-guia="${k}" aria-selected="${k === guiaEstado.tipo}">${esc(x.nombre.split(",")[0])}</button>`).join("")}</div>
    ${g.horma ? `<div><p class="etiqueta" style="margin-bottom:10px">¿Cómo te gusta que te quede?</p><div class="horma" role="group" aria-label="Horma">${["ajustada", "regular", "oversize"].map((h) => `<button type="button" data-horma="${h}" aria-pressed="${h === guiaEstado.horma}">${h[0].toUpperCase() + h.slice(1)}</button>`).join("")}</div></div>
      <div class="reco"><label for="guia-habitual">Tu talla habitual</label><select id="guia-habitual">${g.filas.map((f) => `<option ${f[0] === guiaEstado.habitual ? "selected" : ""}>${esc(f[0])}</option>`).join("")}</select>
      <output for="guia-habitual" aria-live="polite">Te recomendamos <strong>${esc(reco)}</strong>. ${esc(textoHorma)}</output></div>` : ""}
    <table class="tabla"><thead><tr>${g.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${g.filas.map((f) => `<tr class="${f[0] === reco ? "marcada" : ""}">${f.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="guia-nota"><strong>Cómo medir:</strong> ${esc(g.como)}</p>
    ${guiaEstado.letras ? `<p class="guia-nota"><strong>Esta prenda viene en letras (${esc(guiaEstado.letras)}).</strong> Escríbenos tu cintura por WhatsApp y te decimos cuál pedir.</p>` : ""}
    <p class="guia-nota">Medidas de referencia de horma regular; cada referencia puede variar ±2 cm. Si dudas entre dos tallas, escríbenos por WhatsApp con tu estatura y peso y te decimos cuál pedir.</p>`;
}
function abrirGuia(tipo, tallas = []) { if (tipo) guiaEstado.tipo = tipo; guiaEstado.letras = tipo === "pantalones" && tallas.some((t) => ORDEN_TALLAS.includes(t)) ? tallas.join(", ") : ""; pintarGuia(); if (!$("#guia").open) $("#guia").showModal(); }
$("#guia").addEventListener("click", (e) => {
  const t = e.target.closest("[data-guia]"), h = e.target.closest("[data-horma]");
  if (t) { guiaEstado.tipo = t.dataset.guia; guiaEstado.letras = ""; pintarGuia(); $(`[data-guia="${guiaEstado.tipo}"]`).focus(); }
  else if (h) { guiaEstado.horma = h.dataset.horma; pintarGuia(); $(`[data-horma="${guiaEstado.horma}"]`).focus(); }
});
$("#guia").addEventListener("change", (e) => { if (e.target.id === "guia-habitual") { guiaEstado.habitual = e.target.value; pintarGuia(); $("#guia-habitual").focus(); } });


/* ================= Carrito ================= */
let carrito = leerCarrito();
function leerCarrito() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE_CARRITO) || "[]");
    return Array.isArray(d) ? d.filter((x) => x && typeof x.pid === "string" && typeof x.vid === "string" && Number.isInteger(x.cantidad))
      .map((x) => ({ pid: x.pid, vid: x.vid, cantidad: Math.min(10, Math.max(1, x.cantidad)) })) : [];
  } catch { return []; }
}
const guardarCarrito = () => { try { localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito)); } catch { /* sin almacenamiento */ } };

// Precios siempre desde el catálogo vigente; se descarta lo que ya no exista o no tenga precio confirmado.
function lineas() {
  return carrito.map((it) => {
    const p = estado.porId.get(it.pid), v = p?.variantes.find((x) => x.id === it.vid);
    return p && v && conPrecio(p) && Number.isFinite(v.precio_venta) ? { ...it, p, v } : null;
  }).filter(Boolean);
}

function totales() {
  const ls = lineas();
  const subtotal = ls.reduce((s, l) => s + l.v.precio_venta * l.cantidad, 0);
  // Misma regla que el servidor (assets/js/combos.js): gorras 2x/3x, Outfit Calle y Set Stay Fit; gana la que más ahorra.
  const c = window.SJCombos ? SJCombos.calcular(ls.map((l) => ({ rol: rolDe(l.p), cantidad: l.cantidad })), { ...REGLAS_COMBO, gorras: { unitario: COMBO[1], pack_2: COMBO[2], pack_3: COMBO[3] } }) : { ahorro: 0, porCombo: false, gorras: 0 };
  const n = c.gorras, ahorro = Math.min(subtotal, c.ahorro);
  const neto = subtotal - ahorro;
  const porCombo = c.porCombo, porMonto = neto >= ENVIO_GRATIS_DESDE;
  const envioGratis = porCombo || porMonto || PROMO_ENVIO_GRATIS;
  const envio = ls.length && !envioGratis ? ENVIO_BASE : 0;
  return { ls, subtotal, ahorro, neto, envio, envioGratis, porCombo, porMonto, gorras: n, total: neto + envio };
}

function agregar(p, vid) {
  medir("AddToCart", { value: p.variantes.find((v) => v.id === vid)?.precio_venta || p.precio_desde, content_ids: [p.id], content_name: p.nombre, content_type: "product" });
  const it = carrito.find((x) => x.pid === p.id && x.vid === vid);
  if (it) it.cantidad = Math.min(10, it.cantidad + 1); else carrito.push({ pid: p.id, vid, cantidad: 1 });
  if (pasoActual !== "carrito") irPaso("carrito");
  guardarCarrito(); pintarCarrito();
  const t = totales();
  toast(esCombo(p) && t.gorras === 1 ? "Agregada. Suma otra gorra y el envío es gratis." : "Agregado al carrito", true);
}

/* ---- Checkout ---- */
let pasoActual = "carrito";
let pedidoActual = (() => { try { return JSON.parse(sessionStorage.getItem("sj_pedido") || "null"); } catch { return null; } })();

function pintarCarrito() {
  const t = totales();
  if (estado.productos.length) carrito = t.ls.map(({ pid, vid, cantidad }) => ({ pid, vid, cantidad }));
  const unidades = carrito.reduce((s, x) => s + x.cantidad, 0);
  $("#contador").textContent = unidades;
  $("#btn-carrito").setAttribute("aria-label", `Carrito, ${unidades} ${unidades === 1 ? "producto" : "productos"}`);
  $("#resumen").hidden = !t.ls.length;
  $("#lineas").innerHTML = t.ls.length ? t.ls.map((l, i) => `
    <div class="linea">
      <img src="${esc(fotoChica(fotoPrincipal(l.p)))}" alt="" width="88" height="110" />
      <div>
        <h3>${esc(l.p.nombre)}</h3>
        <p class="det">${esc(l.v.talla)}${codigoDe(l.p) ? ` · Cód. ${esc(codigoDe(l.p))}` : ""}</p>
        <div class="linea-pie">
          <div class="cantidad" role="group" aria-label="Cantidad">
            <button type="button" data-menos="${i}" aria-label="Quitar una unidad">−</button>
            <output>${l.cantidad}</output>
            <button type="button" data-mas="${i}" aria-label="Agregar una unidad">+</button>
          </div>
          <span class="precio">${cop(l.v.precio_venta * l.cantidad)}</span>
        </div>
        <button class="quitar" type="button" data-quitar="${i}">Quitar</button>
      </div>
    </div>`).join("")
    : `<div class="carrito-vacio">${pedidoActual
        ? `<p>Tu pedido <strong>${esc(pedidoActual.id)}</strong> ${pedidoActual.registrado ? "quedó registrado." : "está listo. Envíalo por WhatsApp para confirmarlo."}</p><button class="btn btn-primario" type="button" data-ver-pago>${pedidoActual.registrado ? "Ver cómo pagar" : "Terminar el pedido"}</button>`
        : "<p>Tu carrito está vacío.</p>"}<button class="btn btn-secundario" type="button" data-cerrar>Seguir viendo</button></div>`;
  $("#r-subtotal").textContent = cop(t.subtotal);
  $("#r-ahorro-fila").hidden = !t.ahorro;
  $("#r-ahorro").textContent = `−${cop(t.ahorro)}`;
  $("#r-envio").innerHTML = t.envioGratis ? `<span class="gratis">ENVÍO GRATIS</span>` : cop(t.envio);
  $("#r-total").textContent = cop(t.total);
  pintarMetaEnvio(t);
  const pista = $("#r-pista");
  pista.hidden = !(t.gorras === 1 && !t.envioGratis);
  if (!pista.hidden) pista.innerHTML = `Agrega 1 gorra ${NOMBRE_GORRAS} más: el par queda en ${cop(COMBO[2])} y el envío es gratis. <button type="button" id="ir-gorras">Ver gorras</button>`;
  guardarCarrito();
}

// Progreso hacia el envío gratis (compras desde ENVIO_GRATIS_DESDE).
function pintarMetaEnvio(t) {
  const pct = Math.min(1, t.neto / ENVIO_GRATIS_DESDE);
  let txt;
  if (t.porMonto) txt = "Tu envío es gratis";
  else if (t.porCombo) txt = "Envío gratis por tu combo";
  else if (PROMO_ENVIO_GRATIS) txt = "Envío gratis por promoción";
  else txt = `Te faltan ${cop(ENVIO_GRATIS_DESDE - t.neto)} para el envío gratis.`;
  $("#meta-txt").textContent = txt;
  $("#meta-envio").classList.toggle("logrado", t.envioGratis);
  $("#barra-relleno").style.transform = `scaleX(${t.envioGratis ? 1 : pct})`;
  $("#barra").setAttribute("aria-valuenow", String(Math.round((t.envioGratis ? 1 : pct) * 100)));
}

function irPaso(paso) {
  if (paso === "datos" && pasoActual !== "datos") { const t = totales(); medir("InitiateCheckout", { value: t.total, content_ids: t.ls.map((l) => l.p.id), num_items: t.ls.reduce((s, l) => s + l.cantidad, 0) }); }
  pasoActual = paso;
  for (const p of ["carrito", "datos", "pago"]) $(`#paso-${p}`).hidden = p !== paso;
  $("#pasos").textContent = { carrito: "Paso 1 de 3 · Productos", datos: "Paso 2 de 3 · Datos de envío", pago: "Paso 3 de 3 · Pago" }[paso];
  if (paso === "datos") { $("#d-total").textContent = cop(totales().total); $("#datos-error").textContent = ""; $("#c-nombre").focus(); }
  if (paso === "pago") pintarPago();
}


function pintarCampos() {
  $("#campos").innerHTML = CAMPOS.map((c) => {
    const comun = `id="c-${c.id}" name="${c.id}" autocomplete="${c.auto}" aria-describedby="e-${c.id}" ${c.opcional ? "" : "required"}`;
    const control = c.select
      ? `<select ${comun}><option value="">Elige el departamento</option>${DEPARTAMENTOS.map((d) => `<option>${esc(d)}</option>`).join("")}</select>`
      : c.area
        ? `<textarea ${comun} maxlength="${c.max}" rows="2" placeholder="${esc(c.ph || "")}"></textarea>`
        : `<input ${comun} type="${c.tipo || "text"}" maxlength="${c.max}" ${c.modo ? `inputmode="${c.modo}"` : ""} placeholder="${esc(c.ph || "")}" />`;
    return `<div class="campo-f"><label for="c-${c.id}">${esc(c.label)}</label>${control}<p class="err" id="e-${c.id}"></p></div>`;
  }).join("");
}
const limpiarTexto = (v, max) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
function leerCliente() {
  const v = (id) => $(`#c-${id}`).value;
  let telefono = v("telefono").replace(/\D/g, "");
  if (telefono.length === 12 && telefono.startsWith("57")) telefono = telefono.slice(2);
  return {
    nombre: limpiarTexto(v("nombre"), 80), cedula: v("cedula").replace(/\D/g, "").slice(0, 12), telefono,
    correo: limpiarTexto(v("correo"), 100).toLowerCase(),
    departamento: v("departamento"), ciudad: limpiarTexto(v("ciudad"), 60),
    direccion: limpiarTexto(v("direccion"), 120), referencias: limpiarTexto(v("referencias"), 200),
  };
}
// Mismas reglas que server/server.js
function validarCliente(c) {
  const e = {};
  if (c.nombre.length < 5 || !c.nombre.includes(" ") || !/^[\p{L}\p{M} .'-]+$/u.test(c.nombre)) e.nombre = "Escribe tu nombre y apellido, solo letras.";
  if (c.correo && !/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(c.correo)) e.correo = "Revisa el correo o déjalo vacío.";
  if (!/^\d{5,12}$/.test(c.cedula)) e.cedula = "Escribe tu número de cédula, solo números.";
  if (!/^3\d{9}$/.test(c.telefono)) e.telefono = "Escribe un celular de 10 dígitos que empiece por 3.";
  if (!DEPARTAMENTOS.includes(c.departamento)) e.departamento = "Elige el departamento.";
  if (c.ciudad.length < 3) e.ciudad = "Escribe la ciudad o municipio.";
  if (c.direccion.length < 6) e.direccion = "Escribe la dirección completa.";
  return e;
}
function mostrarErrores(e) {
  for (const c of CAMPOS) {
    $(`#e-${c.id}`).textContent = e[c.id] || "";
    $(`#c-${c.id}`).setAttribute("aria-invalid", e[c.id] ? "true" : "false");
  }
}
// Cada línea lleva código y enlace: así se sabe qué diseño exacto pidió el cliente.
const textoLineas = (t) => t.ls.map((l) => `• ${l.cantidad} x ${l.p.nombre} (${[l.v.talla, codigoDe(l.p) && `Cód. ${codigoDe(l.p)}`].filter(Boolean).join(" · ")}) - ${cop(l.v.precio_venta * l.cantidad)}${t.ls.length <= 12 ? `\n  ${location.origin}${location.pathname}#p-${l.p.id}` : ""}`).join("\n") + (t.ahorro ? `\n• Ahorro por combo: -${cop(t.ahorro)}` : "");

async function enviarDatos(e) {
  e.preventDefault();
  const cliente = leerCliente(), errores = validarCliente(cliente);
  const metodoPago = $("#paso-datos").querySelector('input[name="pago"]:checked')?.value === "anticipado" ? "anticipado" : "contraentrega";
  mostrarErrores(errores);
  const acepto = $("#c-acepto");
  $("#e-acepto").textContent = acepto.checked ? "" : "Para continuar, acepta los Términos y autoriza el tratamiento de tus datos.";
  acepto.setAttribute("aria-invalid", acepto.checked ? "false" : "true");
  const primero = CAMPOS.find((c) => errores[c.id]);
  if (primero) { $(`#c-${primero.id}`).focus(); return; }
  if (!acepto.checked) { acepto.focus(); return; }
  const t = totales();
  if (!t.ls.length) { irPaso("carrito"); return; }
  const boton = $("#confirmar-datos");
  boton.disabled = true; boton.textContent = API_URL ? "Registrando pedido…" : "Preparando pedido…"; $("#datos-error").textContent = "";
  try {
    let pedido;
    if (API_URL) {
      // El servidor recalcula precios, combo y envío con el catálogo vigente.
      const res = await fetch(`${API_URL}/api/pedidos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: carrito.map(({ pid, vid, cantidad }) => ({ pid, vid, cantidad })), cliente, consentimiento: { terminos: true, datos: true, version: LEGAL_VERSION }, pago: metodoPago }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "No pudimos registrar el pedido.");
      pedido = { id: d.id, subtotal: d.subtotal, ahorro: d.ahorro, envio: d.envio, total: d.total, lineas: textoLineas(t), registrado: true, pago: metodoPago };
    } else {
      pedido = { id: `SJ-W${Date.now().toString(36).toUpperCase()}`, subtotal: t.subtotal, ahorro: t.ahorro, envio: t.envio, total: t.total, lineas: textoLineas(t), registrado: false, pago: metodoPago };
    }
    try { sessionStorage.setItem("sj_pedido", JSON.stringify(pedido)); } catch { /* sin almacenamiento */ }
    pedidoActual = { ...pedido, cliente }; // los datos personales solo quedan en memoria
    medir("Purchase", { value: pedido.total, content_ids: t.ls.map((l) => l.p.id), content_type: "product", num_items: t.ls.reduce((s, l) => s + l.cantidad, 0) });
    carrito = []; guardarCarrito(); pintarCarrito();
    $("#paso-datos").reset();
    irPaso("pago");
  } catch (err) {
    $("#datos-error").textContent = `${err.message} Si sigue fallando, escríbenos por WhatsApp.`;
  } finally { boton.disabled = false; boton.textContent = "Confirmar pedido"; }
}

function pintarPago() {
  const p = pedidoActual;
  if (!p) return irPaso("carrito");
  $("#pago-ref").textContent = `Pedido ${p.id}`;
  $("#p-productos").textContent = cop(p.subtotal - p.ahorro);
  $("#p-envio").innerHTML = p.envio ? cop(p.envio) : `<span class="gratis">ENVÍO GRATIS</span>`;
  $("#p-total").textContent = cop(p.total);
  $("#caja-total").textContent = cop(p.total);
  $("#caja-ref").textContent = p.id;
  const cod = p.pago === "contraentrega";
  // Sin servidor de pedidos, el pedido solo existe cuando el cliente envía el mensaje: hay que decirlo claro.
  $("#pago-kicker").textContent = !p.registrado ? "Falta un paso: envíalo por WhatsApp" : cod ? "Pedido confirmado · Pago contra entrega" : "Pedido registrado";
  $("#pago-intro").textContent = cod
    ? `Pagas en efectivo cuando recibes. ${p.registrado ? "Confírmanos por WhatsApp y despachamos." : "Toca el botón y envía el mensaje: así nos llega tu pedido y lo despachamos."}`
    : `Elige cómo pagar${p.registrado ? "" : " y envíanos el pedido por WhatsApp; sin ese mensaje no nos llega"}. Despachamos apenas confirmemos el pago.`;
  $("#pagar-transf").hidden = cod; if (cod) $("#caja-pago").hidden = true;
  $("#pedir-wa").textContent = cod ? (p.registrado ? "Confirmar mi pedido por WhatsApp" : "Enviar mi pedido por WhatsApp") : "Coordinar el pago por WhatsApp";
  $("#pedir-wa").classList.toggle("btn-primario", cod);
  $("#pagar-linea").hidden = cod || !(PAGO_EN_LINEA && p.registrado);
}

function mensajePedido(yaPago) {
  const p = pedidoActual;
  if (!p) return "Hola Samarian Jelly, necesito ayuda con mi pedido.";
  const inicio = yaPago ? `Hola Samarian Jelly, ya pagué el pedido ${p.id}. Adjunto el comprobante.` : p.pago === "contraentrega" ? `Hola Samarian Jelly, confirmo mi pedido ${p.id} con *pago contra entrega*.` : `Hola Samarian Jelly, quiero coordinar el pago del pedido ${p.id}.`;
  const c = p.cliente;
  // Si el pedido no quedó en el servidor, los datos de envío van en el mensaje.
  const datos = !p.registrado && c ? `\n\nEnviar a:\n${c.nombre} · CC ${c.cedula}\nCel. ${c.telefono}\n${c.direccion}${c.referencias ? ` (${c.referencias})` : ""}\n${c.ciudad}, ${c.departamento}` : !p.registrado ? "\n\nEn el siguiente mensaje envío mis datos de entrega." : "";
  return `${inicio}\n\n${p.lineas}\n• Envío: ${p.envio ? cop(p.envio) : "GRATIS"}\n\n*Total: ${cop(p.total)}*\nPago: ${p.pago === "contraentrega" ? "contra entrega" : "anticipado"}${datos}`;
}

function terminarPedido() {
  pedidoActual = null;
  try { sessionStorage.removeItem("sj_pedido"); } catch { /* sin almacenamiento */ }
  irPaso("carrito"); pintarCarrito();
}

async function pagarEnLinea() {
  const p = pedidoActual, boton = $("#pagar-linea");
  if (!p?.registrado) return;
  boton.disabled = true;
  try {
    // El servidor firma con el monto del pedido guardado; el navegador no decide el valor.
    const res = await fetch(`${API_URL}/api/wompi/firma`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error);
    new WidgetCheckout({ currency: "COP", amountInCents: d.montoCentavos, reference: d.referencia, publicKey: WOMPI_PUBLIC_KEY, signature: { integrity: d.firma } })
      .open((r) => {
        if (r?.transaction?.status === "APPROVED") {
          terminarPedido(); $("#carrito").close();
          toast("Pago recibido. Te confirmamos el despacho por WhatsApp.");
        }
      });
  } catch {
    toast("No pudimos abrir el pago en línea. Paga por Nequi o escríbenos.");
  } finally { boton.disabled = false; }
}

$("#ir-datos").addEventListener("click", () => { if (totales().ls.length) irPaso("datos"); });
$("#volver-carrito").addEventListener("click", () => irPaso("carrito"));
$("#paso-datos").addEventListener("submit", enviarDatos);
$("#paso-datos").addEventListener("input", (e) => {
  const id = String(e.target.id || "").replace(/^c-/, ""), err = document.getElementById(`e-${id}`);
  if (err?.textContent) { err.textContent = ""; e.target.setAttribute("aria-invalid", "false"); }
});
pintarCampos();
irPaso("carrito");

/* ================= Textos legales ================= */
async function abrirLegal(tipo) {
  try {
    const { documentoLegal } = await import("./legales.js"), html = documentoLegal(tipo, { esc, cop, LEGAL, LEGAL_VERSION, WHATSAPP, PAGO_EN_LINEA, ENVIO_BASE, ENVIO_GRATIS_DESDE });
    if (!html) return;
    const d = $("#legal"), cuerpo = $("#legal-cuerpo");
    cuerpo.innerHTML = html;
    if (!d.open) d.showModal();
    d.scrollTop = 0; cuerpo.focus();
  } catch { toast("No pudimos abrir el documento. Revisa tu conexión."); }
}

/* ================= Rutas: cada categoría y subcategoría tiene su enlace ================= */
// Enlaces viejos que la gente ya tiene guardados.
const ALIAS = new Map(Object.entries({ todo: "", inicio: "", samarian: "ropa", olaole: "ropa", jalea: "ropa", urbana: "ropa", elegante: "ropa", brim: "gorras", visaje: "gorras", luciana: "perfumes", escarlata: "perfumes", stayfit: "deportivo", deportiva: "deportivo" }));
function leerRuta(hash) {
  let h = ""; try { h = decodeURIComponent(String(hash || "").replace(/^#/, "")); } catch { /* enlace mal escrito: portada */ }
  if (h.startsWith("p-")) return { tipo: "ficha", id: h.slice(2) };
  const [a, ...resto] = h.split("/"), x = ALIAS.has(a) ? ALIAS.get(a) : a, cat = catDe(x);
  if (x === "nuevo" || x === "combos") return { tipo: x };
  if (x === "buscar") return { tipo: "buscar", q: resto.join("/") };
  return cat ? { tipo: "cat", cat, sub: cat.sub.find((s) => s.id === resto[0]) || null } : { tipo: "portada" };
}
const dirRuta = (r) => (r.tipo === "cat" ? RUTA_CAT(r.cat, r.sub) : r.tipo === "portada" ? "#todo" : r.tipo === "buscar" ? `#buscar${r.q ? `/${encodeURIComponent(r.q)}` : ""}` : `#${r.tipo}`);
// Una página sin productos nunca se abre: la subcategoría lleva a su categoría y la categoría a la portada, con un aviso.
function resolver(r) {
  const vacia = r.tipo === "cat" ? !enCat(r.cat.id).length : r.tipo === "combos" ? !combosActivos().length : r.tipo === "nuevo" ? !estado.disenos.length : false;
  if (vacia) return { ruta: { tipo: "portada" }, aviso: `Ahora mismo no hay ${tituloRuta({ ...r, sub: null }).toLowerCase()} a la venta. Mira lo más nuevo.` };
  if (r.tipo === "cat" && r.sub && !enCat(r.cat.id, r.sub.id).length) return { ruta: { ...r, sub: null } };
  return { ruta: r };
}
// Cada página del historial recuerda dónde iba el cliente: posición, filtros y cuántos productos había abierto.
const memoria = (() => { try { return JSON.parse(sessionStorage.getItem("sj_vistas") || "{}"); } catch { return {}; } })();
const nuevaClave = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let clave = "";
function recordar() {
  if (!clave || ficha.open) return;
  memoria[clave] = { y: Math.round(scrollY), n: estado.mostrados, f: estado.f };
  const k = Object.keys(memoria); if (k.length > 40) delete memoria[k[0]];
  try { sessionStorage.setItem("sj_vistas", JSON.stringify(memoria)); } catch { /* sin almacenamiento */ }
}
function mostrarRuta(r, { vista = null, conTelon = false } = {}) {
  const antes = estado.ruta; estado.ruta = r;
  const html = document.documentElement, portada = r.tipo === "portada";
  html.dataset.marca = (r.tipo === "cat" && r.cat.marca) || "todo";
  html.dataset.vista = portada ? "portada" : "pagina";
  pintarMenu(); $("#toast").classList.remove("visible");
  if (portada) { prepararExtra(r); $("#grid").innerHTML = ""; } else pintarPagina({ mostrados: vista?.n, f: vista?.f });
  document.title = portada ? NOMBRE_TIENDA : `${tituloRuta(r)} · ${NOMBRE_TIENDA}`;
  if (conTelon && (antes.tipo !== r.tipo || antes.cat !== r.cat)) telon(portada ? NOMBRE_TIENDA : tituloRuta({ ...r, sub: null }));
  if (!portada) { const g = $(r.tipo === "combos" ? "#combo-ops" : "#grid"); g.style.animation = "none"; void g.offsetWidth; g.style.animation = ""; } // repite la entrada suave
  scrollTo({ top: vista?.y || 0, behavior: "instant" });
}
// Telón corto (340 ms) que solo se ve: la página ya cambió debajo y los clics pasan.
function telon(nombre) {
  const c = $("#cortina"); if (reduceMov.matches || !c.animate) return;
  c.getAnimations().forEach((a) => a.cancel());
  $("#cortina-txt").textContent = nombre;
  c.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 100% 0)" }], { duration: 340, easing: "cubic-bezier(0.77, 0, 0.175, 1)" });
}
function ir(hash) {
  const r = leerRuta(hash);
  if (r.tipo === "ficha") {
    if (!estado.porId.has(r.id)) return toast("Ese producto ya no está a la venta.");
    recordar();
    history.pushState({ k: clave, base: dirRuta(estado.ruta), ficha: (history.state?.ficha || 0) + 1 }, "", `#p-${r.id}`);
    abrirFicha(r.id); return;
  }
  const { ruta, aviso } = resolver(r), destino = dirRuta(ruta);
  document.querySelectorAll("dialog[open]").forEach((d) => { if (d === ficha) cerrarSinHistorial(); else d.close(); });
  if (destino === dirRuta(estado.ruta) && !history.state?.ficha) { if (aviso) toast(aviso); scrollTo({ top: 0, behavior: reduceMov.matches ? "auto" : "smooth" }); return; }
  recordar(); clave = nuevaClave();
  history.pushState({ k: clave }, "", destino);
  mostrarRuta(ruta, { conTelon: true }); if (aviso) toast(aviso);
  (ruta.tipo === "buscar" ? $("#f-texto") : ruta.tipo === "portada" ? $("#contenido") : $("#pag-titulo")).focus({ preventScroll: true });
}
function abrirFicha(id) { if (pintarFicha(id) && !ficha.open) ficha.showModal(); }
let cerrandoSolo = false;
function cerrarSinHistorial() { if (!ficha.open) return; cerrandoSolo = true; ficha.close(); }
ficha.addEventListener("close", () => {
  if (cerrandoSolo) { cerrandoSolo = false; return; }
  const n = history.state?.ficha || 0;
  if (n) history.go(-n); // vuelve al mismo punto de la lista
  else { const base = history.state?.base || "#todo"; history.replaceState({ k: clave }, "", base); }
});
addEventListener("popstate", () => {
  const st = history.state, r = leerRuta(location.hash);
  if (r.tipo === "ficha" && estado.porId.has(r.id)) {
    if (st?.k && st.k !== clave) { recordar(); clave = st.k; mostrarRuta(resolver(leerRuta(st.base)).ruta, { vista: memoria[clave] }); }
    if (!st?.k) history.replaceState({ k: clave, base: dirRuta(estado.ruta), ficha: 0 }, ""); // escribieron el enlace a mano
    abrirFicha(r.id); return;
  }
  cerrarSinHistorial();
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  if (st?.k && st.k === clave) return; // la misma página: sigue donde estaba
  const { ruta, aviso } = r.tipo === "ficha" ? { ruta: { tipo: "portada" }, aviso: "Ese producto ya no está a la venta." } : resolver(r);
  if (st?.k) { clave = st.k; mostrarRuta(ruta, { vista: memoria[clave] }); return; }
  clave = nuevaClave(); history.replaceState({ k: clave }, "", dirRuta(ruta)); mostrarRuta(ruta, { conTelon: true }); if (aviso) toast(aviso);
});

/* ================= Eventos ================= */
function sumar(pid, vid) { const it = carrito.find((x) => x.pid === pid && x.vid === vid); if (it) it.cantidad = Math.min(10, it.cantidad + 1); else carrito.push({ pid, vid, cantidad: 1 }); }
function abrirCarrito() { pintarCarrito(); if (pasoActual === "datos" && !carrito.length) irPaso("carrito"); if (!$("#carrito").open) $("#carrito").showModal(); }
$("#btn-carrito").addEventListener("click", abrirCarrito);
$("#btn-antojos").addEventListener("click", abrirAntojos);
$("#pie-antojos").addEventListener("click", abrirAntojos);
$("#pie-guia").addEventListener("click", () => abrirGuia("superiores"));
$("#btn-menu").addEventListener("click", () => $("#menu-lateral").showModal());
$("#toast-btn").addEventListener("click", () => { $("#toast").classList.remove("visible"); abrirCarrito(); });
$("#abrir-guia").addEventListener("click", () => actual && abrirGuia(tipoGuia(actual.d), [...new Set(actual.d.colores.flatMap((c) => c.tallas.map((t) => t.talla)))].sort(ordenTalla)));
$("#lista-antojos").addEventListener("click", (e) => {
  const v = e.target.closest("[data-ver]"), q = e.target.closest("[data-quitar-antojo]");
  if (v) { $("#antojos").close(); if (!ficha.open) ir(`#p-${v.dataset.ver}`); else { history.replaceState(history.state, "", `#p-${v.dataset.ver}`); abrirFicha(v.dataset.ver); } }
  if (q) { const id = q.dataset.quitarAntojo; alternarAntojo(estado.porGrupo.get(estado.porId.get(id).grupo), id); abrirAntojos(); }
});
document.addEventListener("click", (e) => {
  const t = e.target, ant = t.closest("[data-antojo]");
  if (ant) { const d = estado.porGrupo.get(ant.dataset.antojo), art = ant.closest(".tarjeta"); if (d) alternarAntojo(d, d.colores[art ? Number(art.dataset.o) : actual.o].p.id); return; }
  const color = t.closest("[data-color]"); if (color) { cambiarColor(color.closest(".tarjeta"), Number(color.dataset.color)); return; }
  const legal = t.closest("[data-legal]"); if (legal) { e.preventDefault(); abrirLegal(legal.dataset.legal); return; }
  const cerrar = t.closest("[data-cerrar]"); if (cerrar) { cerrar.closest("dialog")?.close(); return; }
  const panel = t.closest("[data-panel]"); if (panel) { abrirPanel(panel.getAttribute("aria-expanded") !== "true"); return; }
  if (!t.closest("#panel-menu")) abrirPanel(false);
  if (t.closest("[data-ver-pago]")) { irPaso("pago"); return; }
  if (t.id === "ir-gorras") { $("#carrito").close(); ir("#gorras"); return; }
  if (t.closest("[data-quitar-filtros]")) { quitarFiltros(); return; }
  const a = t.closest('a[href^="#"]');
  if (!a || a.target === "_blank" || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const h = a.getAttribute("href"); e.preventDefault();
  if (h === "#contenido") { $("#contenido").focus(); return; }
  ir(h);
});
for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#panel-menu").hidden) { abrirPanel(false); $('[data-panel="ropa"]')?.focus(); } });
$("#filtros").addEventListener("change", (e) => { estado.f[e.target.name] = e.target.value; aplicarFiltros(); recordar(); });
$("#filtros").addEventListener("submit", (e) => e.preventDefault());
$("#abrir-filtros").addEventListener("click", () => $("#panel-filtros").showModal());
$("#limpiar").addEventListener("click", quitarFiltros);
$("#btn-mas").addEventListener("click", () => { const n = estado.mostrados; mostrarMas(); $("#grid").children[n]?.querySelector(".t-titulo a")?.focus({ preventScroll: true }); recordar(); });
let busquedaTimer;
$("#f-texto").addEventListener("input", (e) => { clearTimeout(busquedaTimer); busquedaTimer = setTimeout(() => { if (estado.ruta.tipo !== "buscar") return; estado.f.texto = e.target.value.trim(); estado.ruta = { tipo: "buscar", q: estado.f.texto }; history.replaceState(history.state, "", dirRuta(estado.ruta)); pintarFiltros(); aplicarFiltros(); }, 180); });
enCelular.addEventListener("change", ubicarFiltros);
$("#combo-ops").addEventListener("click", clicCombo);
$("#combo-ops").addEventListener("change", (e) => { const s = e.target.closest("[data-talla-set]"); if (!s) return; tallaSet[s.dataset.tallaSet] = s.value; pintarCombos(); $(`[data-talla-set="${s.dataset.tallaSet}"]`)?.focus(); });
$("#ficha-colores").addEventListener("change", (e) => {
  actual.o = Number(e.target.value); pintarColor(); $("#galeria").scrollLeft = 0;
  history.replaceState(history.state, "", `#p-${actual.d.colores[actual.o].p.id}`);
  $(`#ficha-colores input[value="${actual.o}"]`)?.focus();
});
$("#ficha-tallas").addEventListener("change", (e) => { actual.talla = e.target.value; $("#ficha-error").textContent = ""; pintarPrecio(); });
$("#ficha-agregar").addEventListener("click", () => {
  const t = elegida();
  if (!t) { $("#ficha-error").textContent = "Elige tu talla para continuar."; $("#ficha-tallas input:not(:disabled)")?.focus(); return; }
  agregar(t.p, t.v.id);
});
$("#lineas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mas],[data-menos],[data-quitar]"); if (!b) return;
  const i = Number(b.dataset.mas ?? b.dataset.menos ?? b.dataset.quitar), it = carrito[i]; if (!it) return;
  if (b.dataset.mas !== undefined) it.cantidad = Math.min(10, it.cantidad + 1);
  else if (b.dataset.menos !== undefined) it.cantidad -= 1;
  if (b.dataset.quitar !== undefined || it.cantidad < 1) carrito.splice(i, 1);
  pintarCarrito();
});
$("#pagar-transf").addEventListener("click", () => { $("#caja-pago").hidden = !$("#caja-pago").hidden; });
$("#enviar-comprobante").addEventListener("click", () => window.open(waLink(mensajePedido(true)), "_blank", "noopener"));
$("#pedir-wa").addEventListener("click", () => window.open(waLink(mensajePedido(false)), "_blank", "noopener"));
$("#pagar-linea").addEventListener("click", pagarEnLinea);

// El botón de WhatsApp se aparta cuando quedaría encima de un precio, un nombre o un botón.
const wa = $("#wa-flota");
function apartarWa() {
  const r = wa.getBoundingClientRect(), tapa = [0, 1, 2, 3].some((i) => [0, 1, 2, 3].some((j) => document.elementsFromPoint(Math.min(innerWidth - 1, r.left + (r.width * i) / 3), Math.min(innerHeight - 1, r.top + (r.height * j) / 3))
    .some((el) => { if (wa.contains(el)) return false; const x = el.closest("a, button, input, select, summary, label, h1, h2, h3, .t-precio, .pack-precio"); return x && !x.matches(".t-foto, .cuadro"); })));
  wa.classList.toggle("aparte", tapa);
}
let cuadroScroll = 0, recuerdo;
addEventListener("scroll", () => {
  if (!cuadroScroll) cuadroScroll = requestAnimationFrame(() => { cuadroScroll = 0; apartarWa(); });
  clearTimeout(recuerdo); recuerdo = setTimeout(recordar, 150);
}, { passive: true });
new ResizeObserver(() => apartarWa()).observe(document.body);

/* ================= Inicio ================= */
const ayuda = waLink(`Hola ${NOMBRE_TIENDA}, necesito ayuda con una compra.`);
wa.href = ayuda; $("#pie-ayuda").href = ayuda;
$("#anio").textContent = new Date().getFullYear();
$("#caja-titular").textContent = LEGAL.responsable;
if (PAGO_EN_LINEA) {
  const w = document.createElement("script"); w.src = "https://checkout.wompi.co/widget.js"; w.async = true; document.head.append(w);
  $("#op-anticipado").textContent = "Nequi, transferencia o pago en línea.";
}
history.scrollRestoration = "manual";
ubicarFiltros();
try {
  const data = await cargarCatalogo(), g = data.reglas_combo?.gorras;
  if (g) COMBO = { 1: g.unitario, 2: g.pack_2, 3: g.pack_3 };
  REGLAS_COMBO = data.reglas_combo || {};
  estado.arbol = data.categorias.map((c) => ({ ...c, sub: c.sub || [] }));
  // Solo entra lo que se puede vender: precio confirmado, foto, talla disponible y categoría.
  estado.productos = data.productos.filter((p) => conPrecio(p) && p.imagen_principal && p.grupo && catDe(p.cat) && Array.isArray(p.variantes) && p.variantes.some((v) => v.disponible))
    .map((p) => ({ ...p, nombre: p.nombre || p.titulo, variantes: p.variantes.filter((v) => v.disponible).map((v) => ({ ...v, talla: limpiarTalla(/portagorras/i.test(p.titulo) ? "Talla única" : v.talla) })) })); // un portagorras no se ajusta
  estado.porId = new Map(estado.productos.map((p) => [p.id, p]));
  const grupos = new Map(); estado.productos.forEach((p) => { if (!grupos.has(p.grupo)) grupos.set(p.grupo, []); grupos.get(p.grupo).push(p); });
  estado.disenos = [...grupos.values()].map(armarDiseno);
  estado.porGrupo = new Map(estado.disenos.map((d) => [d.grupo, d]));
  pintarContadorAntojos(); pintarPortada();
  const st = history.state, pedida = leerRuta(location.hash), directa = pedida.tipo === "ficha" && estado.porId.has(pedida.id);
  const d = directa && estado.porGrupo.get(estado.porId.get(pedida.id).grupo);
  const { ruta, aviso } = d ? resolver(st?.base ? leerRuta(st.base) : { tipo: "cat", cat: catDe(d.cat), sub: null }) : pedida.tipo === "ficha" ? { ruta: { tipo: "portada" }, aviso: "Ese producto ya no está a la venta." } : resolver(pedida);
  clave = st?.k || nuevaClave();
  if (directa) { // enlace a un producto: primero su foto; las de la página de atrás esperan
    const raizHtml = document.documentElement, listo = () => { delete raizHtml.dataset.espera; };
    raizHtml.dataset.espera = ""; setTimeout(listo, 4000);
    for (const ev of ["load", "error"]) $("#galeria").addEventListener(ev, listo, { capture: true, once: true });
  }
  mostrarRuta(ruta, { vista: st?.k ? memoria[clave] : null });
  history.replaceState(directa ? { k: clave, base: dirRuta(ruta), ficha: st?.ficha || 0 } : { k: clave }, "", directa ? location.hash : ruta.tipo === "portada" && !location.hash ? location.pathname + location.search : dirRuta(ruta));
  if (directa) abrirFicha(pedida.id);
  if (aviso) toast(aviso);
  pintarCarrito();
} catch (err) {
  console.warn("Catálogo:", err.message);
  document.documentElement.dataset.vista = "portada";
  $("#b-nuevo").hidden = false; $("#g-nuevo").outerHTML = `<p class="vacio">No pudimos cargar los productos. Recarga la página o <a class="enlace" href="${ayuda}" target="_blank" rel="noopener">escríbenos por WhatsApp</a>.</p>`;
}
delete document.documentElement.dataset.cargando;
apartarWa();
