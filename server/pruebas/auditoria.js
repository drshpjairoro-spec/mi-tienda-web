// Auditoría de seguridad automatizada del servidor (tienda + API + panel).
// Uso, desde la raíz del proyecto: node server/pruebas/auditoria.js . %TEMP%
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), crypto = require("crypto"), net = require("net");
const [raiz, dir] = process.argv.slice(2);
const CLAVE = "Clave-Auditoria-2026!";
const sal = crypto.randomBytes(16);
const HASH = `scrypt$32768$8$1$${sal.toString("base64")}$${crypto.scryptSync(CLAVE, sal, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }).toString("base64")}`;
const datos = path.join(dir, "datos-auditoria"); fs.rmSync(datos, { recursive: true, force: true });
const PUERTO = 8791, B = `http://127.0.0.1:${PUERTO}`, ORI = `http://localhost:${PUERTO}`;
const srv = spawn(process.execPath, [path.join(raiz, "server", "server.js")], { env: { ...process.env, PORT: String(PUERTO), ADMIN_PASSWORD_HASH: HASH, COOKIE_SECURE: "0", DATA_DIR: datos, ORIGEN_TIENDA: ORI, SERVIR_TIENDA: "1", PEDIDOS_POR_MINUTO: "20" }, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));
let fallos = 0, total = 0;
const ok = (c, m) => { total++; console.log(`${c ? "OK  " : "FALLA"} ${m}`); if (!c) fallos++; };
const cliente = { nombre: "Ana Pérez", cedula: "1020304050", telefono: "3001234567", departamento: "Antioquia", ciudad: "Medellín", direccion: "Calle 10 # 20-30", referencias: "Laureles" };
const CONS = { terminos: true, datos: true, version: "2026-12-15" };
const pedir = (cuerpo) => fetch(`${B}/api/pedidos`, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORI }, body: JSON.stringify(cuerpo) });
const crudo = (texto) => new Promise((r) => { const s = net.connect(PUERTO, "127.0.0.1", () => s.write(texto)); let d = ""; s.on("data", (c) => (d += c)); s.on("close", () => r(d)); s.on("error", () => r(d)); setTimeout(() => { s.destroy(); r(d); }, 3000); });

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(`${B}/salud`); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  const cat = JSON.parse(fs.readFileSync(path.join(raiz, "catalogo.json"), "utf8"));
  const gorra = cat.productos.find((p) => p.combo && p.precio_confirmado), vg = gorra.variantes[0];
  // Producto sin precio: del catálogo o, si ya solo hay publicados, uno pausado (data/catalogo-pausado.json): el servidor debe rechazarlo.
const sinPrecio = cat.productos.find((p) => !p.precio_confirmado) || (() => { try { return JSON.parse(fs.readFileSync(path.join(raiz, "data", "catalogo-pausado.json"), "utf8")).productos.map((x) => x.producto).find((p) => p && p.variantes?.length); } catch { return undefined; } })();

  console.log("— Cabeceras —");
  for (const [ruta, tipo] of [["/salud", "API"], ["/admin", "Panel"], ["/", "Tienda"], ["/no-existe", "404"]]) {
    const r = await fetch(`${B}${ruta}`), h = r.headers;
    ok(h.get("content-security-policy") && /frame-ancestors 'none'/.test(h.get("content-security-policy")) && h.get("x-frame-options") === "DENY" && h.get("x-content-type-options") === "nosniff"
      && h.get("referrer-policy") === "strict-origin-when-cross-origin" && /camera=\(\)/.test(h.get("permissions-policy") || "") && !h.get("x-powered-by") && !h.get("server"),
      `${tipo} (${ruta}): CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; sin X-Powered-By/Server`);
  }
  ok(/script-src 'self';/.test((await fetch(`${B}/admin`)).headers.get("content-security-policy")), "Panel: CSP sin scripts inline");
  const hsts = await fetch(`${B}/salud`, { headers: {} }); ok(!hsts.headers.get("strict-transport-security"), "HSTS ausente en HTTP local (se activa con HTTPS/COOKIE_SECURE=1)");

  console.log("— Archivos sensibles —");
  for (const r of ["/.env", "/server/.env", "/catalogo.privado.json", "/server/data/pedidos.json", "/data/pedidos.json", "/server/server.js", "/scraper.py", "/CLAUDE.md", "/.claude/skills/motor-promos/SKILL.md", "/img/g/..%2f..%2fcatalogo.privado.json", "/%2e%2e/catalogo.privado.json", "/admin/../server.js", "/.git/config"]) {
    const res = await fetch(`${B}${r}`); const t = await res.text();
    ok(res.status === 404 && !/scrypt|costo|proveedor|gorra_fuera_combo|ADMIN_PASSWORD/i.test(t), `bloqueado ${r} → ${res.status}`);
  }

  console.log("— Manipulación de precios y esquema —");
  let res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 2, precio: 1, precio_venta: 1 }], cliente, consentimiento: CONS, total: 1, envio: 0, subtotal: 1 });
  let d = await res.json(); ok(res.status === 201 && d.total === cat.reglas_combo.gorras.pack_2, `precios enviados por el navegador ignorados: total real ${d.total} (se mandó 1)`);
  res = await pedir({ items: [{ pid: sinPrecio.id, vid: sinPrecio.variantes[0].id, cantidad: 1 }], cliente, consentimiento: CONS }); ok(res.status === 409, `producto sin precio confirmado → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: -3 }], cliente, consentimiento: CONS }); ok(res.status === 400, `cantidad negativa → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1.5 }], cliente, consentimiento: CONS }); ok(res.status === 400, `cantidad decimal → ${res.status}`);
  res = await pedir({ items: [{ pid: { $ne: null }, vid: vg.id, cantidad: 1 }], cliente, consentimiento: CONS }); ok(res.status === 400, `inyección de objeto en id → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }, { pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente, consentimiento: CONS }); ok(res.status === 400, `líneas duplicadas para evadir el tope → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente }); ok(res.status === 400, `sin aceptar Términos y tratamiento de datos → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente: { ...cliente, nombre: "<script>alert(1)</script> X" }, consentimiento: CONS }); ok(res.status === 400, `XSS en nombre → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente: { ...cliente, correo: "no-es-correo" }, consentimiento: CONS }); ok(res.status === 400, `correo inválido → ${res.status}`);
  res = await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente: { ...cliente, correo: "Ana@Correo.co", referencias: 'Casa <img src=x onerror=alert(1)> `rm`' }, consentimiento: CONS });
  d = await res.json(); ok(res.status === 201, "pedido con referencias maliciosas se acepta saneado");
  res = await fetch(`${B}/api/pedidos`, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORI }, body: JSON.stringify({ items: [], relleno: "x".repeat(40 * 1024) }) }); ok(res.status === 413, `payload de 40 KB (máx. 32 KB) → ${res.status}`);
  res = await fetch(`${B}/api/pedidos`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://atacante.com" }, body: "{}" }); ok(res.status === 403, `origen ajeno → ${res.status}`);
  res = await fetch(`${B}/api/pedidos`, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORI }, body: "{malformado" }); d = await res.json();
  ok(res.status === 400 && !/at |\\|\/server\//.test(JSON.stringify(d)), `JSON malformado → ${res.status} sin stack ni rutas (${d.error})`);
  res = await fetch(`${B}/api/pedidos`, { method: "DELETE" }); ok(res.status === 405, `método DELETE → ${res.status}`);
  const r400 = await crudo("GET / HTTP/1.1\r\nHost: x\r\nBad Header\r\n\r\n"); ok(/^HTTP\/1\.1 400/.test(r400) && !/Error|at /.test(r400.split("\r\n\r\n")[1] || ""), "petición HTTP mal formada → 400 sin detalles");

  console.log("— Rate limiting —");
  const estados = [];
  for (let i = 0; i < 10; i++) estados.push((await pedir({ items: [{ pid: gorra.id, vid: vg.id, cantidad: 1 }], cliente, consentimiento: CONS })).status);
  ok(estados.includes(429), `ráfaga de pedidos por IP (límite 20/min en prueba) → ${estados.join(",")}`);
  const wh = []; for (let i = 0; i < 125; i++) wh.push((await fetch(`${B}/api/wompi/webhook`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status);
  ok(wh.includes(429), `flood al webhook (120/min) → bloqueado tras ${wh.indexOf(429)} intentos`);

  console.log("— Panel Admin —");
  const login = (clave, cab = { "X-Ola-Admin": "1" }, cookie) => fetch(`${B}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json", ...cab, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ clave }) });
  res = await login(CLAVE); const sc = res.headers.get("set-cookie") || ""; const cookie = sc.split(";")[0];
  ok(res.status === 200 && /HttpOnly/.test(sc) && /SameSite=Strict/.test(sc) && /Max-Age=43200/.test(sc), "login correcto: cookie HttpOnly, SameSite=Strict, máx. 12 h");
  ok(!/Secure/.test(sc), "sin Secure en HTTP local (COOKIE_SECURE=0); con HTTPS se agrega solo");
  res = await fetch(`${B}/api/admin/pedidos`, { headers: { Cookie: cookie } }); d = await res.json();
  const malicioso = d.pedidos.find((p) => p.cliente.correo === "ana@correo.co");
  ok(malicioso && !/[<>`]/.test(malicioso.cliente.referencias), `referencias guardadas sin marcado: "${malicioso?.cliente.referencias}"`);
  ok(d.pedidos.every((p) => p.consentimiento?.terminos && p.consentimiento?.datos), "cada pedido guarda la prueba de aceptación (fecha y versión)");
  const pid = d.pedidos[0].id;
  res = await fetch(`${B}/api/admin/pedidos/${pid}`, { method: "PATCH", headers: { "Content-Type": "application/json", Cookie: cookie }, body: '{"estado":"pagado"}' }); ok(res.status === 403, `PATCH sin cabecera anti-CSRF → ${res.status}`);
  res = await fetch(`${B}/api/admin/pedidos/${pid}`, { method: "PATCH", headers: { "Content-Type": "application/json", Cookie: cookie, "X-Ola-Admin": "1", Origin: "https://atacante.com" }, body: '{"estado":"pagado"}' }); ok(res.status === 403, `PATCH desde otro origen → ${res.status}`);
  // Vistas "Organizar catálogo" y "En revisión": aquí solo peticiones que deben rechazarse (no escriben nada).
  const revision = JSON.parse(fs.readFileSync(path.join(raiz, "data", "revision.json"), "utf8")), prohibido = Object.keys(revision.no_publicable)[0];
  const admin = (ruta, cuerpo, cab = { "X-Ola-Admin": "1", Cookie: cookie }) => fetch(`${B}/api/admin/${ruta}`, { method: cuerpo ? "POST" : "GET", headers: { "Content-Type": "application/json", ...cab }, body: cuerpo && JSON.stringify(cuerpo) });
  const sinSesion = [(await admin("catalogo", null, {})).status, (await admin("revision", null, {})).status, (await admin("catalogo", { grupos: ["x"] }, { "X-Ola-Admin": "1" })).status, (await admin("revision", { ids: ["x"] }, { "X-Ola-Admin": "1" })).status];
  ok(sinSesion.every((s) => s === 401), `catálogo y revisión sin sesión → ${sinSesion.join(",")}`);
  const sinCsrf = [(await admin("catalogo", { grupos: [gorra.grupo], cat: "gorras" }, { Cookie: cookie })).status, (await admin("revision", { ids: [prohibido], decision: "aprobar" }, { Cookie: cookie })).status];
  ok(sinCsrf.every((s) => s === 403), `catálogo y revisión sin cabecera anti-CSRF → ${sinCsrf.join(",")}`);
  const malos = [(await admin("catalogo", { grupos: ["__proto__"], cat: "ropa", subcat: "jeans" })).status, (await admin("catalogo", { grupos: [gorra.grupo], cat: "../ropa" })).status, (await admin("catalogo", { grupos: { $ne: null }, cat: "ropa" })).status, (await admin("revision", { ids: [gorra.id], decision: "aprobar" })).status];
  ok(malos.every((s) => s === 400 || s === 404 || s === 409), `diseño, categoría o lista inventados → ${malos.join(",")}`);
  res = await admin("revision", { ids: [prohibido], decision: "aprobar" }); d = await res.json(); ok(res.status === 409 && /No se puede publicar/.test(d.error), `aprobar una prenda no publicable → ${res.status}`);
  d = await (await admin("catalogo")).text(); ok(!/costo|proveedor|https?:\/\/(?!cdn\.shopify\.com)/i.test(d.replace(/Agotado en el proveedor/g, "")), "la vista de catálogo no manda costos ni datos del proveedor");
  res = await fetch(`${B}/api/admin/logout`, { method: "POST", headers: { Cookie: cookie } }); ok(res.status === 403, `logout sin cabecera anti-CSRF → ${res.status}`);
  res = await fetch(`${B}/api/admin/logout`, { method: "POST", headers: { Cookie: cookie, "X-Ola-Admin": "1" } }); ok(res.status === 200, "logout");
  res = await fetch(`${B}/api/admin/pedidos`, { headers: { Cookie: cookie } }); ok(res.status === 401, `cookie anterior tras logout → ${res.status}`);
  res = await fetch(`${B}/api/admin/pedidos`, { headers: { Cookie: "ola_admin=" + "A".repeat(43) } }); ok(res.status === 401, `cookie inventada → ${res.status}`);

  console.log("— Fuerza bruta —");
  const intentos = []; for (let i = 0; i < 6; i++) intentos.push((await login("incorrecta-" + i)).status);
  ok(intentos.slice(0, 5).every((s) => s === 401) && intentos[5] === 429, `5 fallos → bloqueo: ${intentos.join(",")}`);
  res = await login(CLAVE); d = await res.json(); ok(res.status === 429, `contraseña CORRECTA durante el bloqueo también se rechaza → ${res.status} (${d.error})`);
  const t0 = Date.now(); await fetch(`${B}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json", "X-Ola-Admin": "1" }, body: JSON.stringify({ clave: "x" }) });
  ok(/bloqueado 15 min/.test(log), "bloqueo de 15 min registrado en el log (se duplica en cada reincidencia)");

  console.log(`\n${total - fallos}/${total} pruebas OK${fallos ? `\n${log}` : ""}`);
  srv.kill(); fs.rmSync(datos, { recursive: true, force: true }); process.exit(fallos ? 1 : 0);
})().catch((e) => { console.log("ERROR", e, log); srv.kill(); process.exit(1); });
