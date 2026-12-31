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
  await foto("d1-hero-todo.jpg");
  console.log("logo:", await ev(`JSON.stringify({texto: document.querySelector('.logo').innerText.replace(/\\s+/g,' '), aguamalas: document.querySelectorAll('svg.aguamala').length, animaciones: document.querySelector('.logo .aguamala').getAnimations({subtree: true}).map(a => a.animationName).filter((v,i,a)=>a.indexOf(v)===i)})`));
  console.log("marcas:", await ev(`JSON.stringify({chips: document.querySelectorAll('.chip-marca').length, secciones: [...document.querySelectorAll('.marca-sec h3')].map(h => h.textContent).slice(0, 6), nav: [...document.querySelectorAll('.vert')].map(a => a.textContent)})`));
  await ev(`location.hash = 'samarian'`); await espera(3500);
  console.log("carga:", await ev(`JSON.stringify({tarjetas: document.querySelectorAll('.tarjeta').length, fuentes: [...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family).filter((v,i,a)=>a.indexOf(v)===i), heroImg: !!document.querySelector('#hero-img').currentSrc, titulo: document.querySelector('#hero-titulo').innerText.replace(/\\n/g,' / '), gigante: document.querySelector('#hero-gigante').style.fontSize})`));
  await ev(`window.scrollTo(0, document.querySelector('#catalogo').offsetTop - 80)`); await espera(1500);
  await foto("d2-catalogo.jpg");
  await ev(`window.scrollTo(0, document.querySelector('.compromisos').offsetTop - 60)`); await espera(1200);
  await foto("d3-compromisos.jpg");
  // Ficha con color y talla
  const idx = await ev(`(() => { const i = [...document.querySelectorAll('.tarjeta')].findIndex(t => / · /.test(t.querySelector('.t-tallas')?.textContent || '')); return i < 0 ? 0 : i; })()`);
  await ev(`document.querySelectorAll('.tarjeta')[${idx}].click()`); await espera(2000);
  console.log("ficha:", await ev(`JSON.stringify({abierta: ficha.open, fotos: document.querySelectorAll('#galeria .g-item').length, selectores: [...document.querySelectorAll('#ficha-selectores legend span')].map(x=>x.textContent), guia: !document.querySelector('#abrir-guia').hidden, precio: document.querySelector('#ficha-precio').textContent, boton: document.querySelector('#ficha-agregar').textContent})`));
  await foto("d4-ficha.jpg");
  await ev(`(() => { const c = document.querySelector('#ficha-selectores input[name=color]'); c && c.click(); })()`); await espera(300);
  console.log("medidas:", await ev(`JSON.stringify({filas: document.querySelectorAll('#ficha-fit tbody tr').length, fitRef: !!document.querySelector('.fit-ref')})`));
  console.log("tallas tras color:", await ev(`JSON.stringify([...document.querySelectorAll('#ficha-selectores input[name=talla]')].map(i => i.value + (i.disabled ? '(x)' : '')))`));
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
  await ev(`document.querySelector('.tarjeta .btn-antojo').click()`); await espera(300);
  await ev(`document.querySelector('#btn-antojos').click()`); await espera(500);
  console.log("antojos:", await ev(`JSON.stringify({abierto: document.querySelector('#antojos').open, items: document.querySelectorAll('#lista-antojos li').length, contador: document.querySelector('#contador-antojos').textContent})`));
  await foto("d7b-antojos.jpg");
  await ev(`document.querySelector('#antojos').close()`);
  // Tres casas: menú, estantes sin mezclar piezas, una tarjeta por modelo de gorra y ninguna página vacía
  await ev(`location.hash = 'todo'`); await espera(3000);
  console.log("casas:", await ev(`JSON.stringify({menu: [...document.querySelectorAll('.vert:not(.vert-movil)')].map(a => a.textContent), portada: [...document.querySelectorAll('.estante h3')].map(h => h.textContent), tarjetas: document.querySelectorAll('.tarjeta').length})`));
  for (const [ruta, casa] of [["urbana", "samarian"], ["deportiva", "stayfit"], ["elegante", "elegante"], ["gorras", "visaje"]]) {
    await ev(`location.hash = '${ruta}'`); await espera(2600);
    console.log(`casa ${ruta}:`, await ev(`(() => { let y0 = null, mezcla = 0; for (const e of document.querySelectorAll('#grid.estantes > *')) { const y = e.getBoundingClientRect().top; if (e.matches('.estante')) y0 = y; else if (e.offsetParent && y < y0) mezcla++; }
      const t = [...document.querySelectorAll('.tarjeta')], nombres = t.map(x => x.querySelector('.t-titulo').textContent.trim());
      return JSON.stringify({ok: document.documentElement.dataset.marca === '${casa}' && t.length > 0 && mezcla === 0 && new Set(nombres).size === nombres.length, tarjetas: t.length, mezcladas: mezcla, repetidas: nombres.length - new Set(nombres).size}); })()`));
  }
  const hayPerfumes = await ev(`[...document.querySelectorAll('#pie-verticales a')].some(a => a.hash === '#perfumes')`);
  if (!hayPerfumes) { await ev(`location.hash = 'escarlata'`); await espera(2600); console.log("escarlata sin frascos lleva a:", await ev(`document.documentElement.dataset.marca + ' · ' + document.querySelectorAll('.tarjeta').length + ' piezas'`)); }
  // Escenario de perfumes Escarlata (solo si hay frascos a la venta)
  if (hayPerfumes) {
  await ev(`location.hash = 'escarlata'`); await espera(3800);
  await ev(`document.querySelector('#escenario').scrollIntoView()`); await espera(1500);
  const p0 = await ev(`document.querySelector('#esc-info h3').textContent`);
  await ev(`document.querySelector('#esc-sig').click()`); await espera(900);
  await ev(`document.querySelector('#pista-frascos').dispatchEvent(new WheelEvent('wheel', {deltaY: 120, bubbles: true, cancelable: true}))`); await espera(900);
  console.log("escenario:", await ev(`JSON.stringify({visible: !document.querySelector('#escenario').hidden, frascos: document.querySelectorAll('.frasco').length, pos: document.querySelector('#esc-pos').textContent, cambio: document.querySelector('#esc-info h3').textContent !== ${JSON.stringify(p0)}, imgs: [...document.querySelectorAll('.frasco img')].filter(i => i.complete && i.naturalWidth).length})`));
  await foto("d8-escenario.jpg");
  const hombres = await ev(`document.querySelectorAll('.frasco').length`);
  await ev(`document.querySelector('.escenario .sw-genero[data-g=mujer]').click()`); await espera(2500);
  console.log("escarlata mujer:", await ev(`JSON.stringify({hombre: ${hombres}, mujer: document.querySelectorAll('.frasco').length, modo: document.querySelector('#escenario').dataset.modo, fondo: getComputedStyle(document.querySelector('#escenario')).backgroundColor, primero: document.querySelector('#esc-info h3').textContent, catalogo: document.querySelectorAll('.tarjeta').length})`));
  await foto("d8c-escarlata-mujer.jpg");
  await ev(`document.querySelector('.escenario .sw-genero[data-g=hombre]').click()`); await espera(600);
  }
  // Transición a Visaje (gorras) con telón
  await ev(`location.hash = 'visaje'`); await espera(400);
  await foto("d8b-telon.jpg");
  await espera(2600);
  await foto("d9-hero-brim.jpg");
  await ev(`document.querySelector('#combo').scrollIntoView()`); await espera(1200); await foto("d9b-packs.jpg");
  console.log("brim:", await ev(`JSON.stringify({marca: document.documentElement.dataset.marca, combo: !document.querySelector('#combo').hidden, escenario: !document.querySelector('#escenario').hidden, tarjetas: document.querySelectorAll('.tarjeta').length})`));
  // Combo desde ficha: 2 gorras, con visor de ángulos y zoom
  await ev(`(() => { const t = [...document.querySelectorAll('.tarjeta')].find(t => t.querySelector('.sello') && t.querySelector('.marco.doble')) || [...document.querySelectorAll('.tarjeta')].find(t => t.querySelector('.sello')); t.click(); })()`); await espera(1800);
  const ang0 = await ev(`document.querySelector('#visor-img').alt`);
  await ev(`document.querySelector('[data-v=der]').click()`); await espera(700);
  await ev(`document.querySelector('[data-v=mas]').click(); document.querySelector('[data-v=mas]').click()`); await espera(500);
  console.log("visor:", await ev(`JSON.stringify({visible: !document.querySelector('#visor-gorra').hidden, galeriaOculta: document.querySelector('#galeria').hidden, antes: ${JSON.stringify(ang0)}, ahora: document.querySelector('#visor-img').alt, zoom: document.querySelector('#visor-nivel').textContent, transform: document.querySelector('#visor-img').style.transform})`));
  await foto("d10-visor-gorra.jpg");
  await ev(`document.querySelector('[data-v=reset]').click()`);
  console.log("ficha gorra:", await ev(`JSON.stringify({combo: !document.querySelector('#combo-sel').hidden, opciones: [...document.querySelectorAll('#ficha-selectores .op span')].map(s=>s.textContent), precio: document.querySelector('#ficha-precio').textContent})`));
  await ev(`document.querySelector('#ficha-agregar').click()`); await espera(500);
  await ev(`ficha.close(); document.querySelector('#btn-carrito').click()`); await espera(900);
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
  await ev(`window.scrollTo(0, 0); location.hash = 'todo'`); await espera(3500);
  await ev(`window.scrollTo(0, document.querySelector('#catalogo').offsetTop)`); await espera(2500); // fotos de la grilla cargadas y encuadradas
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
    const radios = todos.filter(e => !e.matches('input[type=radio], input[type=checkbox], .hero-titulo span')).map(e => getComputedStyle(e).borderTopLeftRadius).filter(r => r !== '0px');
    const fuera = radios.filter(r => !/^(999px|50%|10px|12px|20px|24px)$/.test(r));
    ok('06 Radios solo de la escala del sistema', fuera.length === 0, [...new Set(fuera)].join(' '));
    const sombras = todos.filter(e => { const s = getComputedStyle(e).boxShadow; return s !== 'none' && !/0px 0px 0px/.test(s); });
    ok('07 Sin sombras difusas genéricas', sombras.length === 0, sombras.slice(0,3).map(e => e.className).join(' '));
    ok('08 Sin frases vacías de plantilla', !/eleva tu estilo|descubre la experiencia|experiencia única|calidad premium|lo mejor de lo mejor|no te lo pierdas|increíble/i.test(texto));
    ok('09 Sin urgencia falsa, reseñas o stock inventado', !/solo quedan|últimas unidades|★|reseñas|disp\\.|\\b1\\.1\\b|réplica|cuenta regresiva/i.test(texto));
    const centrados = [...document.querySelectorAll('main p, main h1, main h2, main h3')].filter(e => vis(e) && getComputedStyle(e).textAlign === 'center');
    ok('10 Composición no centrada por defecto', centrados.length <= 2, centrados.length + ' bloques centrados');
    const marcos = [...document.querySelectorAll('.tarjeta .marco')].slice(0, 24).map(m => { const r = m.getBoundingClientRect(); return Math.round(r.width / r.height * 100) / 100; });
    const fotosGrid = [...document.querySelectorAll('.tarjeta .marco img:not(.alt)')].filter(i => i.complete && i.naturalWidth);
    const sinEncuadre = fotosGrid.filter(i => !i.dataset.fit);
    ok('11 Fotos 4:5 uniformes y encuadradas una por una', marcos.length > 0 && marcos.every(x => Math.abs(x - 0.8) < 0.02) && fotosGrid.length > 0 && sinEncuadre.length === 0, marcos.slice(0,3).join(' ') + ' · encuadradas ' + (fotosGrid.length - sinEncuadre.length) + '/' + fotosGrid.length);
    const tarjetas = [...document.querySelectorAll('.tarjeta')];
    ok('12 Cada tarjeta muestra precio o "Precio por confirmar"', tarjetas.length > 0 && tarjetas.every(t => /\\$|Precio por confirmar/.test(t.querySelector('.t-precio')?.textContent || '')));
    ok('13 Tallas visibles desde la grilla', tarjetas.filter(t => t.querySelector('.t-tallas')).length / Math.max(1, tarjetas.length) > 0.8);
    const chicos = [...document.querySelectorAll('header a, header button, .chip, .btn, .tarjeta .t-titulo button')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); return r.height < 44; });
    ok('14 Zonas táctiles de 44px o más', chicos.length === 0, chicos.slice(0,4).map(e => e.textContent.trim().slice(0,20)).join(' | '));
    ok('15 Texto base de 18px', getComputedStyle(document.documentElement).fontSize === '18px');
    const lum = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g).slice(0,3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126*m[0] + 0.7152*m[1] + 0.0722*m[2]; };
    const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const fondo = getComputedStyle(document.body).backgroundColor;
    const gris = contraste(getComputedStyle(document.querySelector('.t-marca')).color, fondo), precio = contraste(getComputedStyle(document.querySelector('.t-precio:not(.por-confirmar)') || document.querySelector('.t-precio')).color, fondo);
    ok('16 Contraste: texto secundario ≥ 4.5:1 y precio ≥ 7:1', gris >= 4.5 && precio >= 7, gris.toFixed(1) + ' / ' + precio.toFixed(1));
    ok('17 Foco visible definido', [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => /focus-visible/.test(r.selectorText || '')); } catch { return false; } }));
    ok('18 Respeta movimiento reducido', [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => /prefers-reduced-motion/.test(r.conditionText || r.media?.mediaText || '')); } catch { return false; } }));
    ok('19 Imágenes de producto con texto alternativo', [...document.querySelectorAll('.tarjeta img:not(.alt)')].every(i => i.alt.length > 3));
    // Regla del dueño: WebGL solo en la vitrina Visaje (Three.js local, tarjetas planas, foto sin deformar).
    ok('20 Sin 3D falso (WebGL solo en la vitrina Visaje, Three.js local)', [...document.querySelectorAll('canvas')].every(c => c.closest('#visaje3d')) && [...document.scripts].filter(s => /three/.test(s.src)).every(s => new URL(s.src).pathname.endsWith('/assets/js/three.min.js')));
    const anchos = todos.filter(e => vis(e) && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.ticker, .verticales, .marcas-barra, .chips, .marco.doble, dialog, .cortina, .toast'));
    ok('21 Sin desbordamiento horizontal', document.documentElement.scrollWidth <= innerWidth, anchos.slice(0, 4).map(e => e.tagName + '.' + (e.getAttribute('class') || '') + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | '));
    ok('22 Un solo acento por casa', new Set([...document.querySelectorAll('.kicker b, .vert[aria-current] ')].map(e => getComputedStyle(e).color)).size <= 2);
    ok('23 Títulos sin códigos de mayorista', tarjetas.every(t => !/Ref\\.|\\b\\d{4,}\\b/.test(t.querySelector('.t-titulo').textContent)));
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
  await cdp("Page.navigate", { url: `http://localhost:${P}/#stayfit` }); await espera(5500);
  await foto("m1-hero-stayfit.jpg");
  await ev(`document.querySelector('#genero-cat .sw-genero[data-g=mujer]').click()`); await espera(2500);
  console.log("stayfit mujer:", await ev(`JSON.stringify({genero: document.documentElement.dataset.genero, tarjetas: document.querySelectorAll('.tarjeta').length, titulos: [...document.querySelectorAll('.t-titulo')].slice(0,3).map(t => t.textContent.trim()), acento: getComputedStyle(document.querySelector('.btn-primario')).backgroundColor, hero: getComputedStyle(document.querySelector('.hero')).backgroundColor})`));
  await foto("m1b-stayfit-mujer.jpg");
  await ev(`window.scrollTo(0, document.querySelector('#catalogo').offsetTop - 60)`); await espera(1500);
  await foto("m1c-stayfit-mujer-catalogo.jpg");
  await ev(`document.querySelector('#genero-cat .sw-genero[data-g=hombre]').click()`); await espera(1500);
  console.log("anchos:", await ev(`JSON.stringify({iw: innerWidth, cw: document.documentElement.clientWidth, vv: visualViewport.width, esc: visualViewport.scale, fuera: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest('.ticker, .verticales, .marco.doble, dialog, .cortina, .toast')).slice(0, 8).map(e => e.tagName + '.' + (e.getAttribute('class')||'') + ' ' + Math.round(e.getBoundingClientRect().right))})`));
  console.log("móvil:", await ev(`JSON.stringify({desborde: document.documentElement.scrollWidth - innerWidth, tarjetas: document.querySelectorAll('.tarjeta').length, nav: getComputedStyle(document.querySelector('.verticales')).overflowX})`));
  await ev(`window.scrollTo(0, document.querySelector('#catalogo').offsetTop - 60)`); await espera(1500);
  await foto("m2-catalogo.jpg");
  await ev(`document.querySelector('.tarjeta').click()`); await espera(1500);
  await foto("m3-ficha.jpg");
  await ev(`document.querySelector('#ficha').scrollTo(0, 600)`); await espera(500);
  await foto("m4-ficha-info.jpg");
  await ev(`ficha.close(); location.hash = 'escarlata'`); await espera(3500);
  await foto("m5-escarlata.jpg");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp("Page.reload"); await espera(4500);
  console.log("movimiento reducido:", await ev(`JSON.stringify({tituloVisible: getComputedStyle(document.querySelector('#hero-titulo .l > span')).transform, ticker: getComputedStyle(document.querySelector('.ticker-pista')).animationName})`));

  console.log("\nCSP:", await ev(`JSON.stringify(window.__csp)`));
  const bloqueadas = fallidas.map((f) => { const i = f.lastIndexOf(" "); return `${f.slice(0, i)} ${urls.get(f.slice(i + 1)) || ""}`; });
  console.log("Recursos fallidos:", bloqueadas.length ? "\n" + [...new Set(bloqueadas)].join("\n") : "ninguno");
  console.log("Errores:", errores.length ? "\n" + [...new Set(errores)].join("\n") : "ninguno");

  /* ---------- Panel Admin: login, pedido recién creado y cambio de estado ---------- */
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await vista(1280, 860, false);
  await cdp("Page.navigate", { url: `http://localhost:${P}/admin` }); await espera(2000);
  await ev(`(() => { const i = document.querySelector('input[type=password]'); i.value = ${JSON.stringify("x".repeat(14))}; i.dispatchEvent(new Event('input', {bubbles: true})); i.form.requestSubmit(); })()`); await espera(2500);
  console.log("admin:", await ev(`JSON.stringify({titulo: document.title, pedidos: document.querySelectorAll('#lista li, #lista tr, [data-id]').length, texto: document.body.innerText.match(/SJ-\\d{8}-[A-F0-9]{5}/)?.[0] || null, filtro: [...document.querySelectorAll('#f-vertical option')].map(o => o.textContent)})`));
  await foto("a1-admin.jpg");
  fin(0);
})().catch((e) => { console.log("FALLO", e); fin(1); });
