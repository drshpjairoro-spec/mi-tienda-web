/* Escenario de perfumes. Vive solo en la página de Perfumes, debajo de los productos, y se carga al acercarse. */
const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "assets/css/extras.css"; const cssLista = new Promise((ok) => { css.onload = css.onerror = ok; }); document.head.append(css);
const esc3 = { lista: [], activo: 0, recortes: new Map(), numero: new Map(), genero: "hombre" };
// Selva tropical (SVG plano, sin degradados): enredaderas colgantes arriba y monsteras/matas abajo.
const HOJAS = ["var(--hoja-1)", "var(--hoja-2)", "var(--hoja-3)", "var(--hoja-4)", "var(--hoja-5)"];
function hojaMonstera(id, color) {
  return `<svg viewBox="0 0 100 110" width="100%" height="100%"><defs><mask id="${id}"><path fill="#fff" d="M50 104C22 100 3 78 4 52 5 26 24 8 46 10c2 0 4 1 4 3 0-2 2-3 4-3 22-2 41 16 42 42 1 26-18 48-46 52Z"/><g fill="#000"><path d="M4 44 40 52 4 60Z"/><path d="M8 76 42 64 18 92Z"/><path d="M14 22 44 44 30 14Z"/><path d="M96 44 60 52 96 60Z"/><path d="M92 76 58 64 82 92Z"/><path d="M86 22 56 44 70 14Z"/><ellipse cx="30" cy="58" rx="5" ry="3"/><ellipse cx="70" cy="58" rx="5" ry="3"/><ellipse cx="34" cy="34" rx="4" ry="2.5"/><ellipse cx="66" cy="34" rx="4" ry="2.5"/></g></mask></defs><path mask="url(#${id})" fill="${color}" d="M50 104C22 100 3 78 4 52 5 26 24 8 46 10c2 0 4 1 4 3 0-2 2-3 4-3 22-2 41 16 42 42 1 26-18 48-46 52Z"/><path d="M50 13V104" stroke="var(--hoja-t)" stroke-width="1.6" fill="none" opacity=".55"/></svg>`;
}
function enredadera(alto, semilla) {
  let hojas = "", y = 14, k = semilla;
  while (y < alto - 8) { const lado = k % 2 ? 1 : -1, c = HOJAS[k % HOJAS.length], tam = 9 + (k * 7) % 6;
    hojas += `<ellipse cx="${20 + lado * 7}" cy="${y}" rx="${tam}" ry="${tam * 0.5}" fill="${c}" transform="rotate(${lado * 38} ${20 + lado * 7} ${y})"/>`; y += 13 + (k * 5) % 7; k++; }
  return `<svg viewBox="0 0 40 ${alto}" width="64" height="${Math.round(alto * 1.6)}"><g class="brisa" style="animation-duration:${6 + (semilla % 4)}s;animation-delay:-${semilla}s"><path d="M20 0C${14 + semilla % 6} ${alto * 0.3} ${26 - semilla % 5} ${alto * 0.6} 20 ${alto}" stroke="var(--hoja-3)" stroke-width="2" fill="none"/>${hojas}</g></svg>`;
}
function mata(id, ancho, giros, semilla) {
  return `<div class="brisa" style="width:${ancho}px;height:${ancho * 1.1}px;position:relative;animation-duration:${7 + semilla}s;animation-delay:-${semilla * 1.3}s">${giros.map((g, i) => `<div style="position:absolute;left:${g[0]}%;bottom:0;width:${g[2]}%;height:${g[2] * 1.1}%;transform:rotate(${g[1]}deg);transform-origin:50% 100%">${hojaMonstera(`${id}-${i}`, HOJAS[(semilla + i) % HOJAS.length])}</div>`).join("")}</div>`;
}
export async function montarEscenario(hueco, { esc, icono, img, disenos, fotoPrincipal, textoPrecio, abrir, cargarImagen }) {
  await cssLista;
  const q = (s) => hueco.querySelector(s), piezas = disenos.flatMap((d) => d.colores.map((c) => ({ d, c, p: c.p }))), porId = new Map(piezas.map((x) => [x.p.id, x]));
  // El selector Hombre / Mujer solo aparece si hay perfumes de los dos; los unisex salen en ambos.
  const usaGenero = ["hombre", "mujer"].every((g) => piezas.some((x) => x.p.genero === g));
  esc3.activo = 0; esc3.numero = new Map(piezas.map((x, i) => [x.p.id, String(i + 1).padStart(3, "0")])); // número fijo por perfume
  hueco.innerHTML = `<section class="escenario" aria-labelledby="esc-titulo"><div class="selva" aria-hidden="true"></div>
    <div class="esc-cab"><h2 class="tit" id="esc-titulo">Encuentra tu firma</h2>
      <div class="esc-lado">${usaGenero ? `<div class="genero-switch" role="group" aria-label="Perfumes para"><button type="button" data-g="hombre">Hombre</button><button type="button" data-g="mujer">Mujer</button></div>` : ""}<p>Arrastra los frascos a un lado, toca uno o usa las flechas.</p></div></div>
    <div class="pista-frascos" id="pista-frascos" role="listbox" aria-label="Perfumes" tabindex="0"></div>
    <div class="esc-nav"><button type="button" id="esc-ant" aria-label="Anterior">${icono("izq")}</button><output id="esc-pos" aria-live="polite"></output><button type="button" id="esc-sig" aria-label="Siguiente">${icono("der")}</button></div>
    <div class="esc-info" id="esc-info" aria-live="polite"></div></section>`;
  const escena = q(".escenario"), pista = q("#pista-frascos");
  function pintar() {
    esc3.lista = piezas.map((x) => x.p).filter((p) => !usaGenero || p.genero === esc3.genero || !["hombre", "mujer"].includes(p.genero));
    esc3.activo = Math.min(esc3.activo, esc3.lista.length - 1);
    const mujer = usaGenero && esc3.genero === "mujer";
    escena.dataset.modo = usaGenero ? esc3.genero : "";
    hueco.querySelectorAll("[data-g]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.g === esc3.genero)));
    const capa = q(".selva");
    if (mujer && !capa.dataset.lista) {
      capa.dataset.lista = "1";
      const lianas = [[0, 230, 1], [3, 150, 2], [55, 120, 3, true], [61, 190, 4, true], [91, 210, 5], [95, 140, 6, true]];
      capa.innerHTML = `<div class="cuelga" style="left:-70px;transition-delay:80ms"><div style="transform:rotate(180deg)">${mata(`ec1`, 230, [[30, 32, 66], [4, -6, 60], [44, -40, 52]], 4)}</div></div><div class="cuelga" style="right:-70px;transition-delay:160ms"><div style="transform:rotate(180deg)">${mata(`ec2`, 250, [[0, -30, 64], [30, 8, 62], [20, 40, 50]], 5)}</div></div>` + lianas.map(([x, alto, s, ocultar]) => `<div class="cuelga${ocultar ? " s-oculta-movil" : ""}" style="left:${x}%;transition-delay:${s * 70}ms">${enredadera(alto, s)}</div>`).join("") +
            `<div class="mata" style="left:-40px;transition-delay:200ms">${mata(`em1`, 260, [[0, -38, 62], [26, -8, 70], [46, 26, 56]], 1)}</div>` +
            `<div class="mata" style="right:-40px;transition-delay:320ms">${mata(`em2`, 280, [[40, 36, 62], [14, 6, 72], [0, -24, 54]], 2)}</div>`;
    }
    requestAnimationFrame(() => { escena.dataset.selva = mujer ? "on" : "off"; });
    pista.innerHTML = esc3.lista.map((p, i) => `<div class="frasco" data-f="${i}" role="option" aria-selected="false"><button type="button" tabindex="-1" aria-label="${esc(porId.get(p.id).d.nombre)}"><img alt="" draggable="false" /></button><span class="n" aria-hidden="true">${esc3.numero.get(p.id)}</span></div>`).join("");
    moverEscenario(esc3.activo);
  }
  // Quita el fondo liso de estudio rellenando desde los bordes; si el fondo no es liso, se usa la foto con marco.
  function recortarFrasco(u) {
    if (!esc3.recortes.has(u)) esc3.recortes.set(u, (async () => {
      const im = await cargarImagen(img(u, 1200));
      const s = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)); // más resolución: frascos nítidos
      const w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const cx = c.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0, w, h);
      const datos = cx.getImageData(0, 0, w, h), d = datos.data, n = w * h, fondo = new Uint8Array(n), borde = [];
      for (let x = 0; x < w; x++) borde.push(x, x + (h - 1) * w);
      for (let y = 1; y < h - 1; y++) borde.push(y * w, y * w + w - 1);
      const med = (k) => { const v = borde.map((i) => d[i * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1]; };
      const bg = [med(0), med(1), med(2)];
      const dist = (i) => Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]);
      if (borde.filter((i) => dist(i) < 26).length / borde.length < 0.9) throw new Error("fondo no liso");
      const bgClaro = (bg[0] + bg[1] + bg[2]) / 3 > 200;
      // Fondo = conectado al borde y parecido al fondo; también la sombra de estudio (gris claro sin color).
      const sombra = (i) => { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B); return mx - mn < 14 && mn > 150 && dist(i) < 95; };
      const esFondo = (i) => dist(i) < 30 || sombra(i);
      const cola = new Int32Array(n); let a = 0, b = 0;
      for (const i of borde) if (!fondo[i] && esFondo(i)) { fondo[i] = 1; cola[b++] = i; }
      while (a < b) { const i = cola[a++], x = i % w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !fondo[j] && esFondo(j)) { fondo[j] = 1; cola[b++] = j; } }
      let r = 0, g = 0, bl = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        if (fondo[i]) { d[i * 4 + 3] = 0; continue; }
        const x = i % w, vec = [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w >= 0 ? i - w : i, i + w < n ? i + w : i].filter((j) => fondo[j]).length;
        if (vec) d[i * 4 + 3] = vec >= 3 ? 70 : vec === 2 ? 140 : 205; // borde suave, sin serrucho
        r += d[i * 4]; g += d[i * 4 + 1]; bl += d[i * 4 + 2]; cnt++;
      }
      if (cnt / n < 0.05) throw new Error("silueta vacía");
      // Recorte seguro: si en el contorno hay piezas claras (tapas, cajas o tubos blancos) pegadas al fondo,
      // el relleno se las comería. En ese caso se usa la foto completa en tarjeta.
      let contorno = 0, claros = 0, quitadoDentro = 0;
      let x1 = w, x2 = 0, y1 = h, y2 = 0;
      for (let i = 0; i < n; i++) if (!fondo[i]) { const x = i % w, y = (i / w) | 0; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
      for (let i = 0; i < n; i++) {
        const x = i % w, y = (i / w) | 0;
        if (fondo[i]) { if (x > x1 && x < x2 && y > y1 && y < y2) quitadoDentro++; continue; }
        if (!((x > 0 && fondo[i - 1]) || (x < w - 1 && fondo[i + 1]) || (i >= w && fondo[i - w]) || (i + w < n && fondo[i + w]))) continue;
        contorno++;
        const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
        if (bgClaro && Math.min(R, G, B) > 205) claros++;
      }
      const caja = (x2 - x1 + 1) * (y2 - y1 + 1);
      if (claros / contorno > 0.12) throw new Error("pieza clara pegada al fondo");
      if (quitadoDentro / caja > 0.45 && cnt / caja < 0.4) throw new Error("silueta con huecos");
      cx.putImageData(datos, 0, 0);
      const halo = [r, g, bl].map((v) => Math.round(v / cnt));
      // un halo casi negro o casi blanco no se ve: se lleva hacia el rojo de la casa
      const lum = (halo[0] + halo[1] + halo[2]) / 3;
      const tono = lum < 40 || lum > 225 ? [212, 0, 60] : halo;
      return { src: c.toDataURL("image/png"), halo: tono.join(" ") };
    })().catch(() => ({ src: img(u, 1200), halo: "212 0 60", marco: true })));
    return esc3.recortes.get(u);
  }
  function moverEscenario(i, inicial = false) {
    const n = esc3.lista.length;
    if (!n) return;
    esc3.activo = (i + n) % n;
    const ancho = Math.min(pista.clientWidth, 1200);
    hueco.querySelectorAll(".frasco").forEach((el) => {
      const k = Number(el.dataset.f);
      let o = k - esc3.activo;
      if (o > n / 2) o -= n; if (o < -n / 2) o += n;
      const a = Math.abs(o), visible = a <= 3;
      el.style.transform = `translate3d(${o * ancho * 0.2}px, 0, ${-a * 150}px) rotateY(${o * -24}deg) scale(${a === 0 ? 1.08 : 1 - a * 0.08})`;
      el.style.opacity = visible ? (a <= 2 ? "1" : "0.6") : "0";
      el.style.visibility = a <= 4 ? "visible" : "hidden";
      el.style.zIndex = String(10 - a);
      el.style.pointerEvents = visible ? "auto" : "none";
      el.setAttribute("aria-selected", String(a === 0));
      if (visible) {
        const im = el.querySelector("img");
        if (!im.dataset.cargado) {
          im.dataset.cargado = "1";
          recortarFrasco(fotoPrincipal(esc3.lista[k])).then((r) => { im.src = r.src; if (r.marco) im.classList.add("marco-foto"); if (k === esc3.activo) escena.style.setProperty("--halo", r.halo); });
        }
      }
    });
    const p = esc3.lista[esc3.activo];
    recortarFrasco(fotoPrincipal(p)).then((r) => { if (esc3.lista[esc3.activo] === p) escena.style.setProperty("--halo", r.halo); });
    q("#esc-pos").textContent = `${esc3.activo + 1} / ${n}`;
    const notas = Array.isArray(p.notas) ? p.notas.join(" · ") : p.notas, d = porId.get(p.id).d;
    const datos = [["Notas", notas], ["Para", { hombre: "Hombre", mujer: "Mujer" }[p.genero] || "Unisex"], ["Tamaño", [...new Set(p.variantes.map((v) => v.talla))].join(" · ")]];
    q("#esc-info").innerHTML = `<div class="esc-idx"><span class="esc-num">${esc3.numero.get(p.id)}</span><h3>${esc(d.nombre)}</h3><p class="precio">${esc(textoPrecio(porId.get(p.id).c))}</p></div>
      <dl class="esc-datos">${datos.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <div class="esc-acciones"><button class="btn btn-primario" type="button" data-esc-ver>Ver el perfume</button></div>`;
  }
  {
    let x0 = null, movido = false;
    pista.addEventListener("pointerdown", (e) => { x0 = e.clientX; movido = false; pista.setPointerCapture(e.pointerId); });
    pista.addEventListener("pointermove", (e) => { if (x0 === null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 60) { moverEscenario(esc3.activo + (dx < 0 ? 1 : -1)); x0 = e.clientX; movido = true; } });
    pista.addEventListener("pointerup", (e) => {
      if (!movido) { const f = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.(".frasco")).find(Boolean); if (f) { const k = Number(f.dataset.f); if (k === esc3.activo) abrir(esc3.lista[k].id); else moverEscenario(k); } }
      x0 = null;
    });
    pista.addEventListener("pointercancel", () => { x0 = null; });
    pista.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { moverEscenario(esc3.activo + 1); e.preventDefault(); } if (e.key === "ArrowLeft") { moverEscenario(esc3.activo - 1); e.preventDefault(); } if (e.key === "Enter") abrir(esc3.lista[esc3.activo].id); });
    q("#esc-ant").addEventListener("click", () => moverEscenario(esc3.activo - 1));
    q("#esc-sig").addEventListener("click", () => moverEscenario(esc3.activo + 1));
    q("#esc-info").addEventListener("click", (e) => { if (e.target.closest("[data-esc-ver]")) abrir(esc3.lista[esc3.activo].id); });
  }
  const alMedir = () => moverEscenario(esc3.activo);
  hueco.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => { esc3.genero = b.dataset.g; esc3.activo = 0; pintar(); }));
  addEventListener("resize", alMedir);
  pintar();
  return { desmontar() { removeEventListener("resize", alMedir); } };
}
