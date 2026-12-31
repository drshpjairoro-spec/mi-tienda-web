"use strict";
/* Chrome o Edge sin dependencias, por el protocolo de depuración. Cada pestaña va en su propia sesión limpia (sin carrito ni favoritos). */
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process");
const RUTAS = ["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ...["ProgramFiles(x86)", "ProgramFiles", "LocalAppData"].flatMap((v) => (process.env[v] ? [`${process.env[v]}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env[v]}\\Google\\Chrome\\Application\\chrome.exe`] : []))];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function abrirNavegador(ruta, argumentos = []) {
  const exe = ruta || RUTAS.find((r) => fs.existsSync(r));
  if (!exe) throw new Error("No encontré Chrome ni Edge. Pasa la ruta como último dato del comando.");
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "sj-navegador-"));
  const proceso = spawn(exe, ["--headless=new", `--user-data-dir=${perfil}`, "--remote-debugging-port=0", "--hide-scrollbars", "--no-first-run", ...(process.platform === "linux" ? ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] : []), ...argumentos, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((ok, mal) => { let t = ""; proceso.stderr.on("data", (d) => { t += d; const m = /ws:\/\/\S+/.exec(t); if (m) ok(m[0]); }); proceso.on("exit", () => mal(new Error(`El navegador no abrió: ${t.slice(-300)}`))); setTimeout(() => mal(new Error("El navegador tardó demasiado en abrir")), 20_000).unref(); });
  const ws = new WebSocket(url); await new Promise((r) => ws.addEventListener("open", r));
  let n = 0; const pend = new Map(), oyentes = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.mal(new Error(m.error.message)) : p.ok(m.result); } else oyentes.get(m.sessionId)?.(m); });
  const cdp = (method, params = {}, sessionId) => new Promise((ok, mal) => { const id = ++n; pend.set(id, { ok, mal }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  async function pestana(ancho, alto) {
    const { browserContextId } = await cdp("Target.createBrowserContext"), { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId, width: ancho, height: alto });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true }), c = (m, p) => cdp(m, p, sessionId), errores = [];
    oyentes.set(sessionId, (m) => {
      if (m.method === "Runtime.exceptionThrown") errores.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errores.push(m.params.args.map((a) => a.value || a.description).join(" "));
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errores.push(`${m.params.entry.text} ${m.params.entry.url || ""}`);
    });
    for (const d of ["Runtime", "Log", "Page"]) await c(`${d}.enable`);
    const p = {
      errores, cdp: c,
      vista: (w, h) => c("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 760 }),
      async ev(fn, ...datos) { const r = await c("Runtime.evaluate", { expression: typeof fn === "function" ? `(${fn})(...${JSON.stringify(datos)})` : fn, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
      async hasta(fn, que, ...datos) { for (let i = 0; i < 160; i++) { let r; try { r = await p.ev(fn, ...datos); } catch { /* la página está cambiando */ } if (r) return r; await espera(75); } throw new Error(`No pasó a tiempo: ${que}`); },
      // Clic de verdad, con el ratón en el centro del elemento: falla si algo lo tapa.
      async tocar(sel, n = 0) {
        const r = await p.ev(async (s, k) => {
          const e = [...document.querySelectorAll(s)].filter((x) => x.checkVisibility()).at(k); if (!e) return null;
          e.scrollIntoView({ block: "center", behavior: "instant" }); await new Promise((ok) => setTimeout(ok, 60));
          const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, t = document.elementFromPoint(x, y);
          return { x, y, tapa: t && (e === t || e.contains(t)) ? "" : t ? t.id || t.className || t.tagName : "nada" };
        }, sel, n);
        if (!r) throw new Error(`No está a la vista: ${sel}`);
        if (r.tapa) throw new Error(`${sel} está tapado por ${r.tapa}`);
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await c("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
      },
      async ir(url) { await c("Page.navigate", { url }); },
      async captura(archivo) { const r = await c("Page.captureScreenshot", { format: "jpeg", quality: 72 }); fs.writeFileSync(archivo, Buffer.from(r.data, "base64")); },
    };
    await p.vista(ancho, alto); return p;
  }
  async function cerrar() { const fin = new Promise((r) => proceso.once("exit", r)); cdp("Browser.close").catch(() => {}); await Promise.race([fin, espera(4000)]); proceso.kill(); try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows suelta el perfil después */ } }
  return { pestana, cerrar };
}
module.exports = { abrirNavegador, espera };
