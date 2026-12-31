"use strict";
/**
 * Servidor de pedidos y Panel Admin privado de Samarian Jelly.
 * Sin dependencias (Node 20+). Ejecutar: node server/server.js
 * Configuración: variables de entorno o server/.env (ver server/.env.ejemplo).
 */
const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");

function cargarEnv(ruta) {
  if (!fs.existsSync(ruta)) return;
  for (const linea of fs.readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const l = linea.trim();
    if (!l || l.startsWith("#") || !l.includes("=")) continue;
    const i = l.indexOf("=");
    const clave = l.slice(0, i).trim();
    if (!(clave in process.env)) process.env[clave] = l.slice(i + 1).trim();
  }
}
cargarEnv(path.join(__dirname, ".env"));
// Rutas relativas del .env se resuelven desde server/, sin importar desde dónde se ejecute
const ruta = (v, porDefecto) => (!v ? porDefecto : /^https?:\/\//.test(v) || path.isAbsolute(v) ? v : path.resolve(__dirname, v));

const CFG = {
  puerto: Number(process.env.PORT || 8787),
  hashAdmin: process.env.ADMIN_PASSWORD_HASH || "",
  origenesTienda: (process.env.ORIGEN_TIENDA || "").split(",").map((s) => s.trim()).filter(Boolean),
  catalogo: ruta(process.env.CATALOGO_URL, path.join(__dirname, "..", "catalogo.json")),
  catalogoPrivado: ruta(process.env.CATALOGO_PRIVADO, path.join(__dirname, "..", "catalogo.privado.json")),
  dirDatos: ruta(process.env.DATA_DIR, path.join(__dirname, "data")),
  servirTienda: process.env.SERVIR_TIENDA === "1", // solo local: sirve index.html, catalogo.json e img/g/ en "/"
  wompiEventos: process.env.WOMPI_EVENTS_SECRET || "",
  wompiIntegridad: process.env.WOMPI_INTEGRITY_SECRET || "",
  cookieSegura: process.env.COOKIE_SECURE !== "0",
  confiarProxy: process.env.TRUST_PROXY === "1",
  promoEnvioGratis: process.env.PROMO_ENVIO_GRATIS === "1",
  envioBase: 16000,
  envioGratisDesde: 200000, // envío gratis en compras desde este valor
};
if (!/^scrypt\$/.test(CFG.hashAdmin)) {
  console.error("Falta ADMIN_PASSWORD_HASH. Genéralo con: node server/crear-hash.js");
  process.exit(1);
}

const ESTADOS = {
  pendiente: "Pendiente",
  pagado: "Pagado / Por pedir a proveedor",
  en_camino: "En camino",
  entregado: "Entregado",
  cancelado: "Cancelado",
};
const DEPARTAMENTOS = ["Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá", "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca", "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño", "Norte de Santander", "Putumayo", "Quindío", "Risaralda", "San Andrés y Providencia", "Santander", "Sucre", "Tolima", "Valle del Cauca", "Vaupés", "Vichada"];

class ErrorCliente extends Error {
  constructor(mensaje, codigo = 400) { super(mensaje); this.codigo = codigo; }
}

/* ===================== Utilidades ===================== */
const sha256 = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ahoraIso = () => new Date().toISOString();
function igualSeguro(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
// Texto plano: sin caracteres de control ni de marcado (<, >, `), espacios normalizados y longitud máxima.
const texto = (v, max) => (typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, " ").replace(/[<>`]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

function verificarClave(clave, guardado) {
  const partes = guardado.split("$");
  if (partes.length !== 6) return false;
  const [, N, r, p, sal, hash] = partes;
  const esperado = Buffer.from(hash, "base64");
  const calculado = crypto.scryptSync(String(clave), Buffer.from(sal, "base64"), esperado.length, { N: +N, r: +r, p: +p, maxmem: 128 * 1024 * 1024 });
  return crypto.timingSafeEqual(calculado, esperado);
}

function limitador(maximo, ventanaMs) {
  const registros = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of registros) if (t > v.reinicio) registros.delete(k); }, 60_000).unref();
  return (clave) => {
    const t = Date.now(), r = registros.get(clave);
    if (!r || t > r.reinicio) { registros.set(clave, { n: 1, reinicio: t + ventanaMs }); return true; }
    return ++r.n <= maximo;
  };
}
const limTienda = limitador(3000, 60_000);         // archivos de la tienda en modo local: una página pide decenas de fotos
const limGlobal = limitador(240, 60_000);          // toda petición, por IP: frena floods
const limPedidos = limitador(30, 60 * 60_000);     // holgado: muchos celulares comparten IP (CGNAT)
const limPedidosRafaga = limitador(Number(process.env.PEDIDOS_POR_MINUTO) || 10, 60_000); // ráfagas por IP
const limFirma = limitador(20, 60 * 60_000);
const limWebhook = limitador(120, 60_000);

// Fuerza bruta en el login: 5 fallos en 15 min bloquean la IP; cada bloqueo nuevo dura el doble (máx. 24 h).
const MIN = 60_000;
const fallosLogin = new Map();
setInterval(() => { const t = Date.now(); for (const [k, v] of fallosLogin) if (t > v.hasta && t > v.reinicio + 24 * 60 * MIN) fallosLogin.delete(k); }, 10 * MIN).unref();
function loginBloqueado(clave) {
  const r = fallosLogin.get(clave);
  return r && Date.now() < r.hasta ? Math.ceil((r.hasta - Date.now()) / MIN) : 0;
}
function registrarFalloLogin(clave) {
  const t = Date.now();
  let r = fallosLogin.get(clave);
  if (!r) { r = { n: 0, reinicio: t + 15 * MIN, hasta: 0, bloqueos: 0 }; fallosLogin.set(clave, r); }
  if (t > r.reinicio) { r.n = 0; r.reinicio = t + 15 * MIN; }
  if (++r.n >= 5) {
    r.bloqueos += 1; r.n = 0;
    r.hasta = t + Math.min(15 * MIN * 2 ** (r.bloqueos - 1), 24 * 60 * MIN);
    console.warn(`Login bloqueado ${Math.round((r.hasta - t) / MIN)} min para ${clave} (bloqueo #${r.bloqueos})`);
  }
}
const limLoginGlobal = limitador(60, 15 * MIN);   // tope total de intentos (ataque distribuido)

const ip = (req) => (CFG.confiarProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "";
const esHttps = (req) => req.socket.encrypted || (CFG.confiarProxy && String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https");

// Cabeceras en toda respuesta (las rutas HTML reemplazan la CSP por la suya).
const CSP_API = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// La misma política va en la etiqueta <meta> de index.html (Pages no manda cabeceras). La huella sha256 es la de su único script en línea.
const CSP_TIENDA = "default-src 'self'; script-src 'self' 'sha256-8P7NgeWs6SbW1SQR4Asm5d/Ft/eq0+DM71MaAxSXIkI=' https://checkout.wompi.co https://connect.facebook.net https://analytics.tiktok.com; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https:; connect-src 'self' https: http://localhost:8787 http://127.0.0.1:8787; frame-src https://checkout.wompi.co; object-src 'none'; base-uri 'none'; form-action 'self' https://checkout.wompi.co; frame-ancestors 'none'";
const SEGURIDAD = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.wompi.co\"), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none",
};
function cabecerasBase(req, res) {
  for (const [k, v] of Object.entries(SEGURIDAD)) res.setHeader(k, v);
  res.setHeader("Content-Security-Policy", CSP_API);
  if (esHttps(req) || CFG.cookieSegura) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}
function enviar(res, codigo, cuerpo, extra = {}) {
  if (res.headersSent) return res.end();
  res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SEGURIDAD, ...extra });
  res.end(JSON.stringify(cuerpo));
}

function cors(req) {
  const o = req.headers.origin;
  return o && CFG.origenesTienda.includes(o) ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : {};
}
function exigirOrigenTienda(req) {
  const o = req.headers.origin;
  if (o && !CFG.origenesTienda.includes(o)) throw new ErrorCliente("Origen no permitido", 403);
}

const MAX_CUERPO = 32 * 1024; // 32 KB: un pedido real pesa ~2 KB
function leerCuerpo(req, maximo = MAX_CUERPO) {
  if (Number(req.headers["content-length"] || 0) > maximo) return Promise.reject(new ErrorCliente("Solicitud demasiado grande", 413));
  return new Promise((ok, mal) => {
    const partes = [];
    let tam = 0;
    req.on("data", (c) => {
      tam += c.length;
      if (tam > maximo) { mal(new ErrorCliente("Solicitud demasiado grande", 413)); req.destroy(); } else partes.push(c);
    });
    req.on("end", () => ok(Buffer.concat(partes)));
    req.on("error", mal);
  });
}
async function leerJson(req) {
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) throw new ErrorCliente("Se esperaba JSON", 415);
  const crudo = await leerCuerpo(req);
  try {
    const d = JSON.parse(crudo.toString("utf8") || "{}");
    if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error();
    return d;
  } catch { throw new ErrorCliente("JSON inválido"); }
}

/* ===================== Catálogo (fuente de precios) ===================== */
const rutasCatalogo = require("./panel-catalogo.js")({ raiz: path.join(__dirname, ".."), recargar: () => cargarCatalogo(), ErrorCliente });
const { calcular: calcularCombos } = require(path.join(__dirname, "..", "assets", "js", "combos.js"));
let catalogo = { porId: new Map(), reglas: {}, combo: { 1: 62900, 2: 114900, 3: 159900 } };
let privado = {};

async function cargarCatalogo() {
  try {
    const txt = /^https?:/.test(CFG.catalogo)
      ? await (await fetch(CFG.catalogo, { signal: AbortSignal.timeout(20_000) })).text()
      : await fsp.readFile(CFG.catalogo, "utf8");
    const d = JSON.parse(txt);
    const g = d.reglas_combo?.gorras;
    catalogo = {
      reglas: d.reglas_combo || {},
      porId: new Map((d.productos || []).map((p) => [p.id, p])),
      combo: g ? { 1: g.unitario, 2: g.pack_2, 3: g.pack_3 } : catalogo.combo,
    };
  } catch (e) { console.error("No se pudo cargar el catálogo:", e.message); }
  try { privado = JSON.parse(await fsp.readFile(CFG.catalogoPrivado, "utf8")).productos || {}; } catch { privado = {}; }
}

// Misma regla que index.html: el servidor es quien decide el total.
function cotizar(items) {
  if (!catalogo.porId.size) throw new ErrorCliente("La tienda se está actualizando. Intenta en un minuto.", 503);
  const lineas = items.map((it) => {
    const p = catalogo.porId.get(it.pid);
    const v = p?.variantes?.find((x) => x.id === it.vid && x.disponible !== false);
    if (!p || !v || p.precio_confirmado !== true || !Number.isFinite(v.precio_venta)) throw new ErrorCliente("Uno de los productos ya no está disponible. Revisa tu carrito.", 409);
    const pv = privado[p.id] || {};
    return {
      pid: p.id, vid: v.id, titulo: p.titulo, talla: v.talla, categoria: p.categoria, vertical: p.vertical || "samarian",
      combo: p.combo === true, rol: p.combo === true ? "gorra" : p.combo_rol || null, cantidad: it.cantidad, precio: v.precio_venta,
      proveedor: pv.proveedor || null, costo: pv.costos?.[v.id] ?? null,
    };
  });
  const subtotal = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
  // Gorras 2x/3x, Outfit Calle y Set Stay Fit: misma función que la tienda (assets/js/combos.js).
  const c = catalogo.combo, combos = calcularCombos(lineas.map((l) => ({ rol: l.rol, cantidad: l.cantidad })), { ...(catalogo.reglas || {}), gorras: { unitario: c[1], pack_2: c[2], pack_3: c[3] } });
  const ahorro = Math.min(subtotal, Math.max(0, combos.ahorro));
  const neto = subtotal - ahorro;
  const motivoEnvio = combos.porCombo ? "combo" : neto >= CFG.envioGratisDesde ? `compra desde $${CFG.envioGratisDesde.toLocaleString("es-CO")}` : CFG.promoEnvioGratis ? "promoción" : null;
  const envio = motivoEnvio ? 0 : CFG.envioBase;
  return { lineas, subtotal, ahorro, envio, motivoEnvio, total: neto + envio };
}

function validarCliente(c) {
  let telefono = String(c.telefono || "").replace(/\D/g, "");
  if (telefono.length === 12 && telefono.startsWith("57")) telefono = telefono.slice(2);
  const cliente = {
    nombre: texto(c.nombre, 80),
    cedula: String(c.cedula || "").replace(/\D/g, "").slice(0, 12),
    telefono,
    departamento: texto(c.departamento, 40),
    ciudad: texto(c.ciudad, 60),
    direccion: texto(c.direccion, 120),
    referencias: texto(c.referencias, 200),
    correo: texto(c.correo, 100).toLowerCase(),
  };
  if (cliente.nombre.length < 5 || !cliente.nombre.includes(" ") || !/^[\p{L}\p{M} .'-]+$/u.test(cliente.nombre)) throw new ErrorCliente("Escribe nombre y apellido.");
  if (cliente.correo && !/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(cliente.correo)) throw new ErrorCliente("Correo inválido.");
  if (!/^\d{5,12}$/.test(cliente.cedula)) throw new ErrorCliente("Cédula inválida.");
  if (!/^3\d{9}$/.test(cliente.telefono)) throw new ErrorCliente("Celular inválido.");
  if (!DEPARTAMENTOS.includes(cliente.departamento)) throw new ErrorCliente("Departamento inválido.");
  if (cliente.ciudad.length < 3) throw new ErrorCliente("Ciudad inválida.");
  if (cliente.direccion.length < 6) throw new ErrorCliente("Dirección inválida.");
  return cliente;
}

/* ===================== Almacenamiento de pedidos ===================== */
fs.mkdirSync(CFG.dirDatos, { recursive: true, mode: 0o700 });
const archivoPedidos = path.join(CFG.dirDatos, "pedidos.json");
let pedidos = [];
try { pedidos = JSON.parse(fs.readFileSync(archivoPedidos, "utf8")); } catch { pedidos = []; }
let colaEscritura = Promise.resolve();
function guardar() {
  colaEscritura = colaEscritura.then(async () => {
    const tmp = `${archivoPedidos}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(pedidos, null, 2), { mode: 0o600 });
    await fsp.rename(tmp, archivoPedidos);
  }).catch((e) => console.error("Error guardando pedidos:", e));
  return colaEscritura;
}
function nuevoId() {
  const f = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10).replace(/-/g, ""); // fecha Colombia
  let id;
  do { id = `SJ-${f}-${crypto.randomBytes(4).toString("hex").slice(0, 5).toUpperCase()}`; } while (pedidos.some((p) => p.id === id));
  return id;
}
function cambiarEstado(p, nuevo, por, nota = "") {
  p.historial.push({ fecha: ahoraIso(), de: p.estado, a: nuevo, por, nota });
  p.estado = nuevo;
}
const buscarPorReferencia = (ref) => pedidos.find((p) => p.id === String(ref).split("-").slice(0, 3).join("-"));

/* ===================== Rutas públicas (tienda) ===================== */
async function crearPedido(req, res) {
  exigirOrigenTienda(req);
  if (!limPedidosRafaga(ip(req)) || !limPedidos(ip(req))) throw new ErrorCliente("Demasiados pedidos seguidos. Intenta en un rato o escríbenos por WhatsApp.", 429);
  const d = await leerJson(req);
  // Esquema estricto: del navegador solo se aceptan ids y cantidades. Precios, combos y envío los calcula el servidor.
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 30) throw new ErrorCliente("Carrito vacío o inválido.");
  const ID = /^[A-Za-z0-9_-]{1,40}$/;
  const items = d.items.map((x) => ({ pid: String(x?.pid ?? ""), vid: String(x?.vid ?? ""), cantidad: Number(x?.cantidad) }));
  if (items.some((x) => !ID.test(x.pid) || !ID.test(x.vid))) throw new ErrorCliente("Producto inválido.");
  if (items.some((x) => !Number.isInteger(x.cantidad) || x.cantidad < 1 || x.cantidad > 10)) throw new ErrorCliente("Cantidad inválida.");
  if (new Set(items.map((x) => `${x.pid}|${x.vid}`)).size !== items.length) throw new ErrorCliente("Carrito inválido.");
  if (!d.cliente || typeof d.cliente !== "object" || Array.isArray(d.cliente)) throw new ErrorCliente("Faltan los datos de envío.");
  const cliente = validarCliente(d.cliente);
  // Ley 1581 de 2012 y Ley 1480 de 2011: sin aceptación expresa no se registra el pedido.
  const cons = d.consentimiento;
  if (!cons || cons.terminos !== true || cons.datos !== true) throw new ErrorCliente("Debes aceptar los Términos y la autorización de tratamiento de datos.");
  const c = cotizar(items);
  const fecha = ahoraIso();
  const pedido = {
    // Único valor aceptado del navegador además de ids y cantidades: el método elegido (lista cerrada).
    id: nuevoId(), creado: fecha, actualizado: fecha, estado: "pendiente", metodo: d.pago === "contraentrega" ? "contraentrega" : null,
    cliente, consentimiento: { terminos: true, datos: true, version: texto(String(cons.version || ""), 20), fecha },
    items: c.lineas, subtotal: c.subtotal, ahorro: c.ahorro, envio: c.envio, motivoEnvio: c.motivoEnvio, total: c.total,
    pagos: [], intentosPago: 0, guia: null, notas: "",
    historial: [{ fecha, de: null, a: "pendiente", por: "tienda", nota: "Pedido creado en la web" }],
  };
  pedidos.push(pedido);
  await guardar();
  enviar(res, 201, { id: pedido.id, subtotal: c.subtotal, ahorro: c.ahorro, envio: c.envio, motivoEnvio: c.motivoEnvio, total: c.total }, cors(req));
}

// Firma de integridad para el widget de Wompi: el monto sale del pedido guardado, nunca del navegador.
async function firmarWompi(req, res) {
  exigirOrigenTienda(req);
  if (!CFG.wompiIntegridad) throw new ErrorCliente("Pago en línea no disponible por ahora.", 503);
  if (!limFirma(ip(req))) throw new ErrorCliente("Demasiados intentos.", 429);
  const d = await leerJson(req);
  const p = pedidos.find((x) => x.id === String(d.id || ""));
  if (!p || p.estado !== "pendiente") throw new ErrorCliente("Este pedido no está disponible para pago.", 404);
  p.intentosPago += 1;
  p.metodo = "wompi";
  const referencia = `${p.id}-${p.intentosPago}`; // Wompi exige referencia única por intento
  const montoCentavos = p.total * 100;
  await guardar();
  enviar(res, 200, { referencia, montoCentavos, firma: sha256(`${referencia}${montoCentavos}COP${CFG.wompiIntegridad}`) }, cors(req));
}

// Webhook de eventos de Wompi: verifica checksum, monto y moneda; idempotente.
async function webhookWompi(req, res) {
  if (!limWebhook(ip(req))) throw new ErrorCliente("Demasiadas solicitudes", 429);
  if (!CFG.wompiEventos) throw new ErrorCliente("Webhook no configurado", 503);
  const crudo = await leerCuerpo(req);
  let ev;
  try { ev = JSON.parse(crudo.toString("utf8")); } catch { throw new ErrorCliente("JSON inválido"); }
  const firma = ev?.signature, props = firma?.properties;
  const propsValidas = Array.isArray(props) && props.length > 0 && props.length <= 20 && props.every((p) => typeof p === "string" && /^[a-z0-9_.]+$/i.test(p));
  if (!propsValidas || typeof firma.checksum !== "string" || ev.timestamp == null) throw new ErrorCliente("Firma ausente", 401);
  const valores = props.map((p) => p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), ev.data));
  const calculado = sha256(valores.map((v) => String(v ?? "")).join("") + String(ev.timestamp) + CFG.wompiEventos);
  const cabecera = req.headers["x-event-checksum"];
  if (!igualSeguro(calculado, firma.checksum.toLowerCase()) || (cabecera && !igualSeguro(calculado, String(cabecera).toLowerCase()))) {
    console.warn("Webhook Wompi con firma inválida desde", ip(req));
    throw new ErrorCliente("Firma inválida", 401);
  }
  if (ev.event !== "transaction.updated") return enviar(res, 200, { ok: true });

  const tx = ev.data?.transaction || {};
  const p = buscarPorReferencia(tx.reference || "");
  if (!p) return enviar(res, 200, { ok: true, ignorado: "referencia desconocida" });
  const clave = `${tx.id}|${tx.status}`;
  if (p.pagos.some((x) => x.clave === clave)) return enviar(res, 200, { ok: true, repetido: true });

  const montoOk = tx.currency === "COP" && Number(tx.amount_in_cents) === p.total * 100;
  const fecha = ahoraIso();
  p.pagos.push({ clave, transaccion: String(tx.id), referencia: String(tx.reference), estado: String(tx.status), metodo: String(tx.payment_method_type || ""), monto: Number(tx.amount_in_cents) / 100, montoOk, fecha });
  if (tx.status === "APPROVED" && montoOk && p.estado === "pendiente") cambiarEstado(p, "pagado", "wompi", `Pago aprobado (transacción ${tx.id})`);
  else if (tx.status === "APPROVED" && !montoOk) p.historial.push({ fecha, de: p.estado, a: p.estado, por: "wompi", nota: "ALERTA: pago aprobado con monto o moneda distintos al pedido. Revisar antes de despachar." });
  p.actualizado = fecha;
  await guardar();
  enviar(res, 200, { ok: true });
}

/* ===================== Panel Admin ===================== */
const sesiones = new Map();
const HORAS = 3600_000;
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((c) => c.length === 2));
}
// Sesión: 2 h de inactividad, 12 h máximo, token nuevo cada 30 min. El token se guarda solo como hash.
const INACTIVIDAD = 2 * HORAS, MAXIMA = 12 * HORAS, ROTAR = 30 * 60_000;
const hashToken = (t) => sha256(`sesion:${t}`);
function nuevaSesion(creada = Date.now()) {
  const token = crypto.randomBytes(32).toString("base64url");
  if (sesiones.size >= 50) sesiones.delete(sesiones.keys().next().value); // tope de memoria
  sesiones.set(hashToken(token), { creada, emitida: Date.now(), expira: Date.now() + INACTIVIDAD });
  return token;
}
setInterval(() => { const t = Date.now(); for (const [k, s] of sesiones) if (t > s.expira || t > s.creada + MAXIMA) sesiones.delete(k); }, 10 * 60_000).unref();
function sesionValida(req, res) {
  const token = cookies(req).ola_admin;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const clave = hashToken(token), s = sesiones.get(clave);
  if (!s) return null;
  const t = Date.now();
  if (t > s.expira || t > s.creada + MAXIMA) { sesiones.delete(clave); return null; }
  s.expira = t + INACTIVIDAD;
  if (t - s.emitida > ROTAR) { // rotación: el token viejo deja de servir
    sesiones.delete(clave);
    const nuevo = nuevaSesion(s.creada);
    res.setHeader("Set-Cookie", cookieSesion(req, nuevo, Math.ceil((s.creada + MAXIMA - t) / 1000)));
    return hashToken(nuevo);
  }
  return clave;
}
const cookieSesion = (req, token, edad) => `ola_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${edad}${CFG.cookieSegura || esHttps(req) ? "; Secure" : ""}`;
function verificarCsrf(req) {
  if (req.headers["x-ola-admin"] !== "1") throw new ErrorCliente("Solicitud no permitida", 403);
  const o = req.headers.origin;
  if (o) { let host = ""; try { host = new URL(o).host; } catch { /* inválido */ } if (host !== req.headers.host) throw new ErrorCliente("Origen no permitido", 403); }
}

async function rutasAdmin(req, res, url) {
  if (url.pathname === "/api/admin/login" && req.method === "POST") {
    verificarCsrf(req);
    const quien = ip(req), espera = loginBloqueado(quien);
    if (espera) throw new ErrorCliente(`Demasiados intentos fallidos. Espera ${espera} min.`, 429);
    if (!limLoginGlobal("todos")) throw new ErrorCliente("Acceso pausado por seguridad. Intenta más tarde.", 429);
    const d = await leerJson(req);
    const ok = typeof d.clave === "string" && d.clave.length > 0 && d.clave.length <= 200 && verificarClave(d.clave, CFG.hashAdmin);
    if (!ok) { registrarFalloLogin(quien); await esperar(400 + crypto.randomInt(300)); throw new ErrorCliente("Contraseña incorrecta", 401); }
    fallosLogin.delete(quien);
    const previa = cookies(req).ola_admin; if (previa) sesiones.delete(hashToken(previa)); // anti fijación de sesión
    return enviar(res, 200, { ok: true }, { "Set-Cookie": cookieSesion(req, nuevaSesion(), MAXIMA / 1000) });
  }

  const sesion = sesionValida(req, res);
  if (!sesion) throw new ErrorCliente("Sesión requerida", 401);
  if (req.method !== "GET") verificarCsrf(req);

  if (url.pathname === "/api/admin/logout" && req.method === "POST") {
    sesiones.delete(sesion);
    return enviar(res, 200, { ok: true }, { "Set-Cookie": cookieSesion(req, "", 0) });
  }
  if (url.pathname === "/api/admin/pedidos" && req.method === "GET") {
    return enviar(res, 200, { pedidos, estados: ESTADOS, wompi: { firma: !!CFG.wompiIntegridad, webhook: !!CFG.wompiEventos } });
  }
  const m = url.pathname.match(/^\/api\/admin\/pedidos\/((?:SJ|JAL|OLA)-\d{8}-[A-F0-9]{5})$/);
  if (m && req.method === "PATCH") {
    const p = pedidos.find((x) => x.id === m[1]);
    if (!p) throw new ErrorCliente("Pedido no encontrado", 404);
    const d = await leerJson(req);
    const fecha = ahoraIso();
    if (d.guia !== undefined) {
      const transportadora = texto(d.guia?.transportadora, 40), numero = texto(d.guia?.numero, 40);
      if (!/^[A-Za-z0-9 -]{4,40}$/.test(numero)) throw new ErrorCliente("Número de guía inválido.");
      p.guia = { transportadora, numero, fecha };
      p.historial.push({ fecha, de: p.estado, a: p.estado, por: "admin", nota: `Guía ${transportadora} ${numero}`.trim() });
      if (p.estado === "pagado") cambiarEstado(p, "en_camino", "admin", "Guía registrada");
    }
    if (d.estado !== undefined) {
      if (!ESTADOS[d.estado]) throw new ErrorCliente("Estado inválido.");
      if (d.estado !== p.estado) cambiarEstado(p, d.estado, "admin", texto(d.nota, 200));
    }
    if (d.notas !== undefined) p.notas = texto(d.notas, 1000);
    p.actualizado = fecha;
    await guardar();
    return enviar(res, 200, { pedido: p });
  }
  const r = await rutasCatalogo(req.method, url.pathname, () => leerJson(req)); // Organizar catálogo y En revisión
  if (r) return enviar(res, 200, r);
  throw new ErrorCliente("No encontrado", 404);
}

const ESTATICOS = {
  "/admin": ["admin.html", "text/html; charset=utf-8"],
  "/admin/": ["admin.html", "text/html; charset=utf-8"],
  "/admin/admin.js": ["admin.js", "text/javascript; charset=utf-8"],
  "/admin/admin.css": ["admin.css", "text/css; charset=utf-8"],
  "/admin/catalogo.js": ["catalogo.js", "text/javascript; charset=utf-8"],
};
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
async function servirEstatico(res, [archivo, tipo]) {
  const datos = await fsp.readFile(path.join(__dirname, "admin", archivo));
  res.writeHead(200, { "Content-Type": tipo, "Cache-Control": "no-store", "Content-Security-Policy": CSP, "X-Robots-Tag": "noindex, nofollow", ...SEGURIDAD });
  res.end(datos);
}

// Tienda pública en local (SERVIR_TIENDA=1): lista cerrada de archivos, nunca el catálogo privado ni .env
const RAIZ_TIENDA = path.join(__dirname, "..");
// Lista cerrada: solo salen los archivos que la tienda usa. Nunca data/, server/ ni nada que no esté aquí.
const TIPOS_TIENDA = { css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", woff2: "font/woff2", webp: "image/webp", jpg: "image/jpeg" };
const ASSETS_TIENDA = new Set(["css/tienda.css", "css/extras.css", "js/tienda.js", "js/legales.js", "js/visor-gorras.js", "js/escenario.js", "js/combos.js", "js/three.min.js",
  "fuentes/anybody.woff2", "fuentes/onest.woff2", "img/banner-320.webp", "img/banner-480.webp", "img/banner-800.webp", "compartir.jpg"]);
function archivoTienda(p) {
  if (p === "/" || p === "/index.html") return ["index.html", "text/html; charset=utf-8"];
  if (p === "/catalogo.json") return ["catalogo.json", "application/json; charset=utf-8"];
  if (/^\/img\/(g\/[a-f0-9]{16}\.jpg|[fms]\/[a-f0-9]{16}\.webp)$/.test(p) || (p.startsWith("/assets/") && ASSETS_TIENDA.has(p.slice(8)))) return [p.slice(1), TIPOS_TIENDA[p.split(".").pop()]];
  return null;
}
async function servirTienda(req, res, [archivo, tipo]) {
  let datos;
  try { datos = await fsp.readFile(path.join(RAIZ_TIENDA, archivo)); } catch { return enviar(res, 404, { error: "No encontrado" }); }
  const cab = { "Content-Type": tipo, "Cache-Control": "no-store", ...(tipo.startsWith("text/html") ? { "Content-Security-Policy": CSP_TIENDA } : {}) };
  if (/utf-8/.test(tipo) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) { datos = zlib.gzipSync(datos); cab["Content-Encoding"] = "gzip"; cab.Vary = "Accept-Encoding"; } // igual que GitHub Pages
  res.writeHead(200, cab);
  res.end(datos);
}

/* ===================== Servidor ===================== */
const METODOS = new Set(["GET", "HEAD", "POST", "PATCH", "OPTIONS"]);
const servidor = http.createServer(async (req, res) => {
  cabecerasBase(req, res);
  try {
    if (!METODOS.has(req.method)) throw new ErrorCliente("Método no permitido", 405);
    if (req.url.length > 2048) throw new ErrorCliente("URL demasiado larga", 414);
    const url = new URL(req.url, "http://localhost"), deTienda = req.method === "GET" && (CFG.servirTienda || url.pathname.startsWith("/img/")) ? archivoTienda(url.pathname) : null; // las fotos también las usa el panel
    if (!(deTienda ? limTienda : limGlobal)(ip(req))) throw new ErrorCliente("Demasiadas solicitudes. Intenta en un minuto.", 429);
    if (req.method === "OPTIONS" && ["/api/pedidos", "/api/wompi/firma"].includes(url.pathname)) {
      res.writeHead(204, { ...cors(req), "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" });
      return res.end();
    }
    if (url.pathname === "/api/pedidos" && req.method === "POST") return await crearPedido(req, res);
    if (url.pathname === "/api/wompi/firma" && req.method === "POST") return await firmarWompi(req, res);
    if (url.pathname === "/api/wompi/webhook" && req.method === "POST") return await webhookWompi(req, res);
    if (url.pathname.startsWith("/api/admin/")) return await rutasAdmin(req, res, url);
    if (ESTATICOS[url.pathname] && req.method === "GET") return await servirEstatico(res, ESTATICOS[url.pathname]);
    if (deTienda) return await servirTienda(req, res, deTienda);
    if (url.pathname === "/salud") return enviar(res, 200, { ok: catalogo.porId.size > 0 });
    if (url.pathname === "/robots.txt") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("User-agent: *\nDisallow: /\n"); }
    enviar(res, 404, { error: "No encontrado" });
  } catch (e) {
    if (e instanceof ErrorCliente) return enviar(res, e.codigo, { error: e.message }, cors(req));
    console.error(e); // el detalle queda solo en el log del servidor, nunca en la respuesta
    enviar(res, 500, { error: "Error interno" });
  }
});
// Anti slowloris y peticiones mal formadas: tiempos cortos y respuesta sin detalles.
servidor.requestTimeout = 30_000;
servidor.headersTimeout = 20_000;
servidor.keepAliveTimeout = 5_000;
servidor.maxHeadersCount = 60;
servidor.on("clientError", (err, socket) => {
  if (!socket.writable || err.code === "ECONNRESET") return socket.destroy();
  const linea = err.code === "ERR_HTTP_REQUEST_TIMEOUT" ? "408 Request Timeout" : err.code === "HPE_HEADER_OVERFLOW" ? "431 Request Header Fields Too Large" : "400 Bad Request";
  socket.end(`HTTP/1.1 ${linea}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
});
process.on("unhandledRejection", (e) => console.error("Promesa sin manejar:", e));

cargarCatalogo().then(() => {
  setInterval(cargarCatalogo, 10 * 60_000).unref();
  servidor.listen(CFG.puerto, () => console.log(`Samarian Jelly pedidos escuchando en :${CFG.puerto} (${catalogo.porId.size} productos)`));
});
