// Prueba E2E de la tienda (servida por server.js con CSP real) + auditoría de diseño anti-cliché de 24 puntos.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const [raiz, dir, edge] = process.argv.slice(2);
const sal = crypto.randomBytes(16);
const HASH = `scrypt$32768$8$1$${sal.toString("base64")}$${crypto.scryptSync("x".repeat(14), sal, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }).toString("base64")}`;
const datos = path.join(dir, "datos-e2e"); fs.rmSync(datos, { recursive: true, force: true });
const P = 8787, shots = path.join(dir, "capturas"); fs.mkdirSync(shots, { recursive: true });
fs.rmSync(path.join(dir, "edge-e2e"), { recursive: true, force: true }); // perfil limpio: antojos y carrito vacíos
const hijos = [
  spawn(process.execPath, [path.join(raiz, "server", "server.js")], { env: { ...process.env, PORT: String(P), ADMIN_PASSWORD_HASH: HASH, COOKIE_SECURE: "0", DATA_DIR: datos, ORIGEN_TIENDA: `http://localhost:${P}`, SERVIR_TIENDA: "1" }, stdio: "ignore" }),
  spawn(edge, ["--headless=new", `--user-data-dir=${path.join(dir, "edge-e2e")}`, "--remote-debugging-port=9336", "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: "ignore" }),
];
const fin = (c) => { hijos.forEach((h) => { try { h.kill(); } catch {} }); process.exit(c); };
setTimeout(() => { console.log("TIMEOUT"); fin(1); }, 240000);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let ws;
  for (let i = 0; i < 60 && !ws; i++) { try { const t = await (await fetch("http://127.0.0.1:9336/json/new?about:blank", { method: "PUT" })).json(); ws = new WebSocket(t.webSocketDebuggerUrl); } catch { await espera(250); } }
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0; const pend = new Map(), errores = [], fallidas = [], urls = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errores.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === "Log.entryAdded" && ["error"].includes(m.params.entry.level)) errores.push(`LOG[${m.params.entry.source}] ${m.params.entry.text} ${m.params.entry.url || ""}`);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errores.push("CONSOLE " + m.params.args.map((a) => a.value || a.description).join(" "));
    if (m.method === "Network.loadingFailed" && m.params.errorText !== "net::ERR_ABORTED") fallidas.push(`${m.params.blockedReason || m.params.errorText} ${m.params.requestId}`);
    if (m.method === "Network.requestWillBeSent") urls.set(m.params.requestId, m.params.request.url);
  });
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? "EXC " + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) : r.result?.result?.value; };
  const foto = async (n, full = false) => { const r = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: full }); fs.writeFileSync(path.join(shots, n), Buffer.from(r.result.data, "base64")); };
  const vista = (w, h, movil) => cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: movil });
  await cdp("Runtime.enable"); await cdp("Log.enable"); await cdp("Page.enable"); await cdp("Network.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI))` });

  /* ---------- Escritorio ---------- */
  await vista(1440, 900, false);
  await cdp("Page.navigate", { url: `http://localhost:${P}/#todo` }); await espera(6000);
  await foto("d1-portada.jpg");
  console.log("logo:", await ev(`JSON.stringify({texto: document.querySelector('.logo').innerText.replace(/\\s+/g,' '), aguamalas: document.querySelectorAll('svg.aguamala').length, animaciones: document.querySelector('.logo .aguamala').getAnimations({subtree: true}).map(a => a.animationName).filter((v,i,a)=>a.indexOf(v)===i)})`));
  console.log("portada:", await ev(`JSON.stringify({menu: [...document.querySelectorAll('.vert')].map(a => a.textContent), bloques: [...document.querySelectorAll('[data-bloque]')].filter(e => !e.hidden).map(e => e.dataset.bloque + (e.dataset.cat ? ':' + e.dataset.cat : '')), titulo: document.querySelector('#banner-titulo').innerText.replace(/\\n/g, ' '), banner: document.querySelector('#banner-img').naturalWidth > 0, fuentes: [...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family).filter((v,i,a)=>a.indexOf(v)===i), three: !!window.THREE})`));
  await ev(`window.scrollTo(0, document.querySelector('#b-nuevo').offsetTop - 80)`); await espera(1500);
  await foto("d2-nuevo.jpg");
  await ev(`window.scrollTo(0, document.querySelector('#b-combos').offsetTop - 200)`); await espera(1200);
  await foto("d3-combos-confianza.jpg");
  // Ficha con color y talla: el primer producto que tenga las dos cosas
  await ev(`location.hash = 'deportivo'`); await espera(2500);
  console.log("deportivo:", await ev(`JSON.stringify({marca: document.documentElement.dataset.marca, migas: document.querySelector('#migas').innerText.replace(/\\s+/g, ' '), titulo: document.querySelector('#pag-titulo').textContent, cuenta: document.querySelector('#pag-cuenta').textContent, tarjetas: document.querySelectorAll('#grid .tarjeta').length})`));
  await ev(`document.querySelector('#grid .t-titulo a').click()`); await espera(2000);
  console.log("ficha:", await ev(`JSON.stringify({abierta: ficha.open, fotos: document.querySelectorAll('#galeria .g-item').length, colores: document.querySelectorAll('#ficha-colores input').length, tallas: [...document.querySelectorAll('#ficha-tallas input')].map(i => i.value + (i.disabled ? '(x)' : '')), guia: !document.querySelector('#abrir-guia').hidden, precio: document.querySelector('#ficha-precio').textContent, boton: document.querySelector('#ficha-agregar').textContent, orden: [...document.querySelectorAll('#ficha .galeria, #ficha-titulo, #ficha-precio, #ficha-colores, #ficha-tallas, #ficha-agregar, #ficha-notas, #ficha-desc, #ficha-cambios-t, #outfit')].map(e => e.id).join(' ')})`));
  await foto("d4-ficha.jpg");
  const antesColor = await ev(`document.querySelector('.g-item img').src + ' ' + location.hash`);
  await ev(`document.querySelectorAll('#ficha-colores input')[1]?.click()`); await espera(500);
  console.log("tallas tras color:", await ev(`JSON.stringify({cambio: document.querySelector('.g-item img').src + ' ' + location.hash !== ${JSON.stringify(antesColor)}, color: document.querySelector('#ficha-colores output').textContent, tallas: [...document.querySelectorAll('#ficha-tallas input')].map(i => i.value + (i.disabled ? '(x)' : ''))})`));
  // Lupa con ratón
  await ev(`(() => { const it = document.querySelector('.g-item'); const r = it.getBoundingClientRect(); it.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, pointerType: 'mouse', clientX: r.left + r.width * 0.6, clientY: r.top + r.height * 0.4})); })()`); await espera(900);
  console.log("lupa:", await ev(`document.querySelector('.g-item img').style.transform`));
  await foto("d5-lupa.jpg");
  // Zoom a pantalla completa
  await ev(`document.querySelector('.g-item').click()`); await espera(1200);
  await ev(`document.querySelector('[data-z=mas]').click(); document.querySelector('[data-z=mas]').click()`); await espera(500);
  console.log("zoom:", await ev(`document.querySelector('#zoom').open + ' ' + document.querySelector('#zoom-nivel').textContent`));
  await foto("d6-zoom.jpg");
  await ev(`document.querySelector('#zoom').close()`);
  // Guía de tallas
  await ev(`document.querySelector('#abrir-guia').click()`); await espera(500);
  await ev(`document.querySelector('[data-horma=oversize]').click()`); await espera(200);
  console.log("guía:", await ev(`document.querySelector('#guia').open + ' · ' + document.querySelector('.reco output')?.textContent`));
  await foto("d7-guia.jpg");
  await ev(`document.querySelector('#guia').close(); ficha.close()`);
  // Antojos: guardar desde la grilla
  await espera(500); await ev(`document.querySelector('#grid .tarjeta .btn-antojo').click()`); await espera(300);
  await ev(`document.querySelector('#btn-antojos').click()`); await espera(500);
  console.log("antojos:", await ev(`JSON.stringify({abierto: document.querySelector('#antojos').open, items: document.querySelectorAll('#lista-antojos li').length, contador: document.querySelector('#contador-antojos').textContent})`));
  await foto("d7b-antojos.jpg");
  await ev(`document.querySelector('#antojos').close()`);
  // Categorías: cada enlace abre su página, sin repetir una referencia por color y sin páginas vacías
  const revisar = `(() => { const t = [...document.querySelectorAll('#grid .tarjeta')], g = t.map(x => x.dataset.grupo); return JSON.stringify({ok: t.length > 0 && new Set(g).size === g.length, marca: document.documentElement.dataset.marca, hash: location.hash, tarjetas: t.length, repetidas: g.length - new Set(g).size, menu: document.querySelector('.vert[aria-current]')?.textContent}); })()`;
  const enlaces = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.menu a')].map(a => a.hash.slice(1)).filter(h => h !== 'combos'))`));
  for (const ruta of [...enlaces, "gorras/agropecuarias", "gorras/beliconas-y-placas"]) { await ev(`location.hash = '${ruta}'`); await espera(1200); console.log(`categoría ${ruta}:`, await ev(revisar)); }
  // Enlaces viejos que la gente ya guardó: nunca una página vacía
  for (const viejo of ["ropa", "brim", "escarlata", "stayfit", "combos", "visaje", "elegante", "deportiva"]) {
    await ev(`location.hash = 'todo'`); await espera(500); await ev(`location.hash = '${viejo}'`); await espera(700);
    console.log(`enlace viejo #${viejo}:`, await ev(`JSON.stringify({va: location.hash, vista: document.documentElement.dataset.vista, visibles: [...document.querySelectorAll('.tarjeta, .pack-card')].filter(e => e.checkVisibility()).length, aviso: document.querySelector('#toast').classList.contains('visible') ? document.querySelector('#toast-txt').textContent : ''})`));
  }
  // Escenario de perfumes (solo si hay frascos a la venta)
  if (enlaces.includes("perfumes")) {
    await ev(`location.hash = 'perfumes'`); await espera(1500);
    await ev(`document.querySelector('#extra').scrollIntoView()`); await espera(2500);
    const p0 = await ev(`document.querySelector('#esc-info h3').textContent`);
    await ev(`document.querySelector('#esc-sig').click()`); await espera(900);
    console.log("escenario:", await ev(`JSON.stringify({frascos: document.querySelectorAll('.frasco').length, pos: document.querySelector('#esc-pos').textContent, cambio: document.querySelector('#esc-info h3').textContent !== ${JSON.stringify(p0)}})`));
    await foto("d8-escenario.jpg");
  }
  // Transición con telón y vitrina 3D: solo dentro de Gorras y debajo de los productos
  await ev(`location.hash = 'todo'`); await espera(800);
  await ev(`location.hash = 'gorras'`); await espera(120);
  await foto("d8b-telon.jpg"); await espera(1500);
  await foto("d9-gorras.jpg");
  console.log("vitrina antes de bajar:", await ev(`String(!!window.THREE)`));
  await ev(`document.querySelector('#extra').scrollIntoView()`); await espera(3500);
  await ev(`document.querySelector('[data-b3-entrar]').click()`); await espera(1500);
  await ev(`document.querySelector('#b3-sig').click()`); await espera(900);
  console.log("vitrina 3D:", await ev(`JSON.stringify({three: !!window.THREE, pos: document.querySelector('#b3-pos').textContent, gorra: document.querySelector('#b3-info h3').textContent, debajo: document.querySelector('#extra').offsetTop > document.querySelector('#grid').offsetTop})`));
  await foto("d10-vitrina.jpg");
  // Ficha de gorra y combo de 2 desde su página
  await ev(`window.scrollTo(0, 0); document.querySelector('#grid .t-titulo a').click()`); await espera(1500);
  console.log("ficha gorra:", await ev(`JSON.stringify({opciones: [...document.querySelectorAll('#ficha-tallas .op span')].map(s=>s.textContent), precio: document.querySelector('#ficha-precio').textContent, outfit: document.querySelectorAll('#g-outfit .tarjeta').length})`));
  await foto("d10b-ficha-gorra.jpg");
  await ev(`ficha.close()`); await espera(500);
  await ev(`location.hash = 'combos'`); await espera(1200); await foto("d9b-combos.jpg");
  await ev(`document.querySelector('.pack-card[data-n="2"] [data-agregar-combo]').click()`); await espera(900);
  console.log("carrito:", await ev(`JSON.stringify({lineas: document.querySelectorAll('.linea').length, cant: document.querySelector('.linea output')?.textContent, envio: document.querySelector('#r-envio').textContent, total: document.querySelector('#r-total').textContent, meta: document.querySelector('#meta-txt').textContent, talla: document.querySelector('.linea .det')?.textContent})`));
  await foto("d11-carrito.jpg");
  await ev(`document.querySelector('#ir-datos').click()`); await espera(300);
  await ev(`(() => { const s = (id, v) => { const el = document.querySelector('#c-' + id); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
    s('nombre', 'Ana Pérez Gómez'); s('cedula', '1020304050'); s('telefono', '3001234567'); s('departamento', 'Antioquia'); s('ciudad', 'Medellín'); s('direccion', 'Calle 10 # 20-30'); })()`);
  await ev(`document.querySelector('#confirmar-datos').click()`); await espera(500);
  console.log("sin casilla:", await ev(`document.querySelector('#e-acepto').textContent`));
  await ev(`document.querySelector('#c-acepto').click(); document.querySelector('#confirmar-datos').click()`); await espera(2500);
  console.log("pedido:", await ev(`JSON.stringify({pago: !document.querySelector('#paso-pago').hidden, ref: document.querySelector('#pago-ref').textContent, total: document.querySelector('#p-total').textContent, envio: document.querySelector('#p-envio').textContent, error: document.querySelector('#datos-error').textContent})`));
  await foto("d12-pago.jpg");
  await ev(`document.querySelector('#carrito').close()`);
  for (const t of ["terminos", "privacidad", "cambios", "pqrs"]) {
    await ev(`document.querySelector('.pie [data-legal="${t}"]').click()`); await espera(300);
    console.log(`legal ${t}:`, await ev(`document.querySelector('#legal').open + ' · ' + document.querySelector('#legal-titulo')?.textContent`));
    await ev(`document.querySelector('#legal').close()`);
  }
  await ev(`window.scrollTo(0, document.body.scrollHeight)`); await espera(1800);
  await foto("d13-pie.jpg");

  /* ---------- Auditoría de diseño anti-cliché (24 puntos) ---------- */
  await ev(`window.scrollTo(0, 0); location.hash = 'todo'`); await espera(2000);
  await ev(`window.scrollTo(0, document.querySelector('#b-nuevo').offsetTop)`); await espera(2500); // fotos de la grilla cargadas y encuadradas
  const auditoria = await ev(`(() => {
    const R = [], ok = (n, c, d = '') => R.push([n, !!c, d]);
    const todos = [...document.querySelectorAll('body *')];
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const texto = document.body.innerText + ' ' + document.title;
    ok('01 Cero emojis en la interfaz', !/\\p{Extended_Pictographic}/u.test(texto.replace(/[©®™]/g, '')));
    ok('02 Iconos SVG de línea (sin fuentes de iconos)', document.querySelectorAll('svg use').length > 5 && ![...document.styleSheets].some(s => /font-?awesome|material-icons/i.test(s.href || '')));
    const fam = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).filter((v,i,a)=>a.indexOf(v)===i);
    ok('03 Máximo 2 familias tipográficas', fam.length <= 2, fam.join(', '));
    const grad = todos.filter(e => /gradient/.test(getComputedStyle(e).backgroundImage) && e.tagName !== 'SELECT');
    ok('04 Sin degradados decorativos', grad.length === 0, grad.length + ' elementos');
    const vidrio = todos.filter(e => { const b = getComputedStyle(e).backdropFilter; return b && b !== 'none'; }).filter(e => !e.matches('.cabecera'));
    ok('05 Sin glassmorphism (solo cabecera fija)', vidrio.length === 0, vidrio.map(e => e.className).join(' '));
    // Sistema Jalea: píldora (999px), círculo (50%) y dos radios de tarjeta (12px y 20-24px). Nada fuera de esa escala.
    const radios = todos.filter(e => !e.matches('input[type=radio], input[type=checkbox]')).map(e => getComputedStyle(e).borderTopLeftRadius).filter(r => r !== '0px');
    const fuera = radios.filter(r => !/^(999px|50%|10px|12px|20px|24px)$/.test(r));
    ok('06 Radios solo de la escala del sistema', fuera.length === 0, [...new Set(fuera)].join(' '));
    const sombras = todos.filter(e => { const s = getComputedStyle(e).boxShadow; return s !== 'none' && !/0px 0px 0px/.test(s); });
    ok('07 Sin sombras difusas genéricas', sombras.length === 0, sombras.slice(0,3).map(e => e.className).join(' '));
    ok('08 Sin frases vacías de plantilla', !/eleva tu estilo|descubre la experiencia|experiencia única|calidad premium|lo mejor de lo mejor|no te lo pierdas|increíble/i.test(texto));
    ok('09 Sin urgencia falsa, reseñas o stock inventado', !/solo quedan|últimas unidades|★|reseñas|disp\\.|\\b1\\.1\\b|réplica|cuenta regresiva/i.test(texto));
    const centrados = [...document.querySelectorAll('main p, main h1, main h2, main h3')].filter(e => vis(e) && getComputedStyle(e).textAlign === 'center');
    ok('10 Composición no centrada por defecto', centrados.length <= 2, centrados.length + ' bloques centrados');
    const marcos = [...document.querySelectorAll('.tarjeta .marco')].filter(vis).slice(0, 24).map(m => { const r = m.getBoundingClientRect(); return Math.round(r.width / r.height * 100) / 100; });
    const fotosGrid = [...document.querySelectorAll('.tarjeta .marco img')].filter(i => i.complete && i.naturalWidth);
    const sinEncuadre = fotosGrid.filter(i => !i.dataset.fit);
    ok('11 Fotos 4:5 uniformes y encuadradas una por una', marcos.length > 0 && marcos.every(x => Math.abs(x - 0.8) < 0.02) && fotosGrid.length > 0 && sinEncuadre.length === 0, marcos.slice(0,3).join(' ') + ' · encuadradas ' + (fotosGrid.length - sinEncuadre.length) + '/' + fotosGrid.length);
    const tarjetas = [...document.querySelectorAll('.tarjeta')];
    ok('12 Cada tarjeta muestra precio o "Precio por confirmar"', tarjetas.length > 0 && tarjetas.every(t => /\\$|Precio por confirmar/.test(t.querySelector('.t-precio')?.textContent || '')));
    ok('13 Tallas visibles desde la grilla', tarjetas.filter(t => t.querySelector('.t-tallas')).length / Math.max(1, tarjetas.length) > 0.8);
    const chicos = [...document.querySelectorAll('header a, header button, .chip, .btn, .ver-todo, .tarjeta .t-titulo a, .tarjeta button, .pie a, .pie li button')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); return r.height < 44; });
    ok('14 Zonas táctiles de 44px o más', chicos.length === 0, chicos.slice(0,4).map(e => e.textContent.trim().slice(0,20)).join(' | '));
    ok('15 Texto base de 18px', getComputedStyle(document.documentElement).fontSize === '18px');
    const lum = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g).slice(0,3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126*m[0] + 0.7152*m[1] + 0.0722*m[2]; };
    const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const fondo = getComputedStyle(document.body).backgroundColor;
    const gris = contraste(getComputedStyle(document.querySelector('.t-tallas')).color, fondo), precio = contraste(getComputedStyle(document.querySelector('.t-precio')).color, fondo);
    ok('16 Contraste: texto secundario ≥ 4.5:1 y precio ≥ 7:1', gris >= 4.5 && precio >= 7, gris.toFixed(1) + ' / ' + precio.toFixed(1));
    ok('17 Foco visible definido', [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => /focus-visible/.test(r.selectorText || '')); } catch { return false; } }));
    ok('18 Respeta movimiento reducido', [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => /prefers-reduced-motion/.test(r.conditionText || r.media?.mediaText || '')); } catch { return false; } }));
    ok('19 Imágenes de producto con texto alternativo', [...document.querySelectorAll('.tarjeta img')].every(i => i.alt.length > 3));
    // Regla del dueño: WebGL solo en la vitrina Visaje (Three.js local, tarjetas planas, foto sin deformar).
    ok('20 Sin 3D falso (WebGL solo en la vitrina Visaje, Three.js local)', [...document.querySelectorAll('canvas')].every(c => c.closest('.visaje3d')) && [...document.scripts].filter(s => /three/.test(s.src)).every(s => new URL(s.src).pathname.endsWith('/assets/js/three.min.js')));
    const anchos = todos.filter(e => vis(e) && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.subcats, dialog, .cortina, .toast'));
    ok('21 Sin desbordamiento horizontal', document.documentElement.scrollWidth <= innerWidth, anchos.slice(0, 4).map(e => e.tagName + '.' + (e.getAttribute('class') || '') + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | '));
    // Color de acento = fondo con color propio (ni blanco, ni gris, ni tinta). Cuentan todos los bloques de la portada menos fotos y muestras de color.
    const conColor = todos.filter(e => vis(e) && !e.closest('.wa-flota, dialog, .cortina, .toast, svg, .cuerpo')).map(e => getComputedStyle(e).backgroundColor).filter(c => { const m = (c.match(/[\\d.]+/g) || []).map(Number); return m.length >= 3 && m[3] !== 0 && Math.max(...m.slice(0, 3)) - Math.min(...m.slice(0, 3)) > 60; });
    ok('22 Un solo acento en toda la portada', document.documentElement.dataset.marca === 'todo' && new Set(conColor).size === 1, [...new Set(conColor)].join(' '));
    // El dueño pidió dejar visible la referencia de las gorras ("California · Ref. 62"): es el único código permitido, y solo así escrito.
    ok('23 Títulos sin códigos de mayorista (salvo la referencia corta de la gorra)', tarjetas.every(t => !/Ref\\.|\\b\\d{4,}\\b/.test(t.querySelector('.t-titulo').textContent.replace(/ · Ref\\.\\s\\d{1,3}$/, ''))));
    ok('24 Sin costos ni proveedores en la página', !/precio_costo|_proveedor|gorra_fuera_combo|multiplicador/i.test(document.documentElement.outerHTML.replace(/<script[\\s\\S]*?<\\/script>/g, '').replace(/<style[\\s\\S]*?<\\/style>/g, '')));
    return JSON.stringify(R);
  })()`);
  let puntaje = 0;
  try {
    const R = JSON.parse(auditoria);
    console.log("\nAUDITORÍA DE DISEÑO (escritorio)");
    for (const [n, b, d] of R) { if (b) puntaje++; console.log(`${b ? "OK  " : "FALLA"} ${n}${d ? "  [" + d + "]" : ""}`); }
    console.log(`PUNTAJE: ${puntaje}/24`);
  } catch { console.log("auditoría:", auditoria); }

  /* ---------- Celular ---------- */
  await vista(390, 844, true);
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp("Page.navigate", { url: `http://localhost:${P}/?m=1#todo` }); await espera(4000);
  await foto("m1-portada.jpg");
  const medir = async (n) => console.log("móvil " + n + ":", await ev(`JSON.stringify({desborde: document.documentElement.scrollWidth - innerWidth, tarjetas: [...document.querySelectorAll('.tarjeta')].filter(e => e.checkVisibility()).length, fuera: [...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest('.subcats, dialog, .cortina, .toast')).slice(0, 8).map(e => e.tagName + '.' + (e.getAttribute('class')||'') + ' ' + Math.round(e.getBoundingClientRect().right))})`));
  await medir("portada");
  await ev(`document.querySelector('#btn-menu').click(); document.querySelector('#menu-movil summary').click()`); await espera(600);
  console.log("menú lateral:", await ev(`JSON.stringify({abierto: document.querySelector('#menu-lateral').open, enlaces: [...document.querySelectorAll('#menu-movil > *')].map(e => (e.querySelector('summary') || e).textContent)})`));
  await foto("m1b-menu.jpg");
  await ev(`document.querySelector('#menu-movil details[open] a').click()`); await espera(1200);
  await medir("categoría");
  await ev(`document.querySelector('#abrir-filtros').click()`); await espera(500);
  console.log("panel de filtros:", await ev(`JSON.stringify({abierto: document.querySelector('#panel-filtros').open, filtros: [...document.querySelectorAll('#panel-filtros select')].map(s => s.name)})`));
  await foto("m1c-filtros.jpg");
  await ev(`document.querySelector('#panel-filtros').close()`);
  await foto("m2-categoria.jpg");
  await ev(`document.querySelector('#grid .t-titulo a').click()`); await espera(1500);
  await foto("m3-ficha.jpg");
  await ev(`document.querySelector('#ficha').scrollTo(0, 600)`); await espera(500);
  await foto("m4-ficha-info.jpg");
  await ev(`ficha.close()`); await espera(500);
  await ev(`location.hash = 'gorras'`); await espera(2000);
  await medir("gorras"); await foto("m5-gorras.jpg");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp("Page.reload"); await espera(3000);
  await ev(`location.hash = 'deportivo'`); await espera(60);
  console.log("movimiento reducido:", await ev(`JSON.stringify({telon: document.querySelector('#cortina').getAnimations().length, entrada: parseFloat(getComputedStyle(document.querySelector('#grid')).animationDuration) < 0.02, logo: getComputedStyle(document.querySelector('.logo .tent path')).animationIterationCount})`));

  console.log("\nCSP:", await ev(`JSON.stringify(window.__csp)`));
  const bloqueadas = fallidas.map((f) => { const i = f.lastIndexOf(" "); return `${f.slice(0, i)} ${urls.get(f.slice(i + 1)) || ""}`; });
  console.log("Recursos fallidos:", bloqueadas.length ? "\n" + [...new Set(bloqueadas)].join("\n") : "ninguno");
  console.log("Errores:", errores.length ? "\n" + [...new Set(errores)].join("\n") : "ninguno");
  // Un corte de red con el sitio de las fotos no es culpa de la tienda: se avisa, pero no cuenta como falla.
  const deRed = (x) => /ERR_(CONNECTION|NETWORK|NAME|TIMED|TUNNEL|PROXY|INTERNET)/.test(x) && !/localhost/.test(x), malos = [...bloqueadas, ...errores].filter((x) => !deRed(x));

  /* ---------- Panel Admin: login, pedido recién creado y cambio de estado ---------- */
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await vista(1280, 860, false);
  await cdp("Page.navigate", { url: `http://localhost:${P}/admin` }); await espera(2000);
  await ev(`(() => { const i = document.querySelector('input[type=password]'); i.value = ${JSON.stringify("x".repeat(14))}; i.dispatchEvent(new Event('input', {bubbles: true})); i.form.requestSubmit(); })()`); await espera(2500);
  console.log("admin:", await ev(`JSON.stringify({titulo: document.title, pedidos: document.querySelectorAll('#lista li, #lista tr, [data-id]').length, texto: document.body.innerText.match(/SJ-\\d{8}-[A-F0-9]{5}/)?.[0] || null, filtro: [...document.querySelectorAll('#f-vertical option')].map(o => o.textContent)})`));
  await foto("a1-admin.jpg");
  const limpio = puntaje === 24 && !malos.length; if (bloqueadas.some(deRed)) console.log("Aviso: hubo cortes de red con fotos externas; vuelve a correr la prueba.");
  console.log(limpio ? "\nRESULTADO: todo bien" : "\nRESULTADO: hay fallas"); fin(limpio ? 0 : 1); // si baja el puntaje, la prueba falla
})().catch((e) => { console.log("FALLO", e); fin(1); });
