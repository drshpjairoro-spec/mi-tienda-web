/* Vitrina 3D de gorras (Three.js local). Vive solo en la página de Gorras, debajo de los productos, y se carga al acercarse.
   Cada tarjeta es la foto real, plana y sin deformar. No secuestra el scroll. */
const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "assets/css/extras.css"; const cssLista = new Promise((ok) => { css.onload = css.onerror = ok; }); document.head.append(css);
function cargarThree() {
  if (window.THREE) return Promise.resolve(window.THREE);
  return new Promise((ok, mal) => { const s = document.createElement("script"); s.src = "assets/js/three.min.js"; s.onload = () => ok(window.THREE); s.onerror = mal; document.head.append(s); });
}
export async function montarVisor(hueco, { esc, cop, icono, img, reduceMov, disenos, subs, fotoPrincipal, abrir, cargarImagen }) {
  await cssLista;
  const q = (s) => hueco.querySelector(s), cuantas = (n) => `${n} ${n === 1 ? "gorra" : "gorras"}`;
  hueco.innerHTML = `<section class="visaje3d" aria-labelledby="b3-titulo">
    <div class="esc-cab"><h2 class="tit" id="b3-titulo"></h2><p>Arrastra a los lados, toca una gorra o usa las flechas.</p></div>
    <div class="b3-chips" id="b3-chips" role="group" aria-label="Subcategorías de gorras"></div>
    <div class="b3-lienzo" id="b3-lienzo" tabindex="0" role="application" aria-label="Vitrina 3D de gorras: usa las flechas izquierda y derecha, Enter para entrar"><canvas></canvas></div>
    <div class="b3-nav"><button type="button" id="b3-volver" hidden>Volver</button><button type="button" id="b3-ant" aria-label="Anterior">${icono("izq")}</button><output id="b3-pos" aria-live="polite"></output><button type="button" id="b3-sig" aria-label="Siguiente">${icono("der")}</button></div>
    <div class="b3-info" id="b3-info" aria-live="polite"></div></section>`;
  const lienzo = q("#b3-lienzo");
  const colecciones = subs.map((s) => ({ id: s.id, nombre: s.nombre, piezas: disenos.filter((d) => d.subcat === s.id).map((d) => ({ d, p: d.colores[0].p })) })).filter((c) => c.piezas.length);
  const b3 = { THREE: null, renderer: null, scene: null, camera: null, items: [], pos: 0, meta: 0, nivel: 1, coleccion: null, lista: [], visible: false, raf: 0, texturas: new Map(), tilt: { x: 0, y: 0 }, listo: false, fallo: false };
  const alMedir = () => { medirB3(); arrancarB3(); };
  // Tarjeta plana: la foto completa (contain) sobre fondo neutro; nunca se deforma la foto.
  async function texturaTarjeta(url, rotulo) {
    const clave = url + "|" + (rotulo || "");
    if (b3.texturas.has(clave)) return b3.texturas.get(clave);
    const T = b3.THREE, W = 512, H = rotulo ? 640 : 600, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const redondo = (r) => { x.beginPath(); x.moveTo(r, 0); x.arcTo(W, 0, W, H, r); x.arcTo(W, H, 0, H, r); x.arcTo(0, H, 0, 0, r); x.arcTo(0, 0, W, 0, r); x.closePath(); };
    redondo(44); x.fillStyle = "#F3F1F8"; x.fill(); x.save(); redondo(44); x.clip();
    try {
      const im = await cargarImagen(img(url, 700)), area = rotulo ? H - 130 : H, pad = 34;
      const s = Math.min((W - pad * 2) / im.naturalWidth, (area - pad * 2) / im.naturalHeight);
      const w = im.naturalWidth * s, h = im.naturalHeight * s;
      x.drawImage(im, (W - w) / 2, (area - h) / 2, w, h);
    } catch { /* sin foto: queda la tarjeta neutra */ }
    x.restore();
    if (rotulo) { x.fillStyle = "#3D4BFF"; x.fillRect(0, H - 130, W, 130); x.fillStyle = "#fff"; x.font = "900 40px Anybody, Impact, sans-serif"; x.textAlign = "center"; x.fillText(rotulo.nombre.toUpperCase(), W / 2, H - 70, W - 40); x.font = "600 26px Onest, Arial, sans-serif"; x.fillStyle = "#fff"; x.fillText(rotulo.sub, W / 2, H - 30, W - 40); }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    b3.texturas.set(clave, t);
    return t;
  }
  function iniciarB3() {
    return cargarThree().then((T) => {
      b3.THREE = T;
      b3.renderer = new T.WebGLRenderer({ canvas: q("canvas"), antialias: true, alpha: true });
      b3.renderer.outputEncoding = T.sRGBEncoding;
      b3.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      b3.scene = new T.Scene();
      b3.camera = new T.PerspectiveCamera(36, 1, 0.1, 100); b3.camera.position.set(0, 0.9, 7.2); b3.camera.lookAt(0, 0.05, -0.6);
      // Piso con luz ambiental azul (disco plano) y sombras de contacto por tarjeta.
      const piso = new T.Mesh(new T.CircleGeometry(2.6, 64), new T.MeshBasicMaterial({ color: 0x3d4bff, transparent: true, opacity: 0.6 }));
      piso.rotation.x = -Math.PI / 2; piso.scale.set(1.6, 0.8, 1); piso.position.set(0, -1.25, -0.6); b3.scene.add(piso);
      const halo = new T.Mesh(new T.CircleGeometry(1.5, 64), new T.MeshBasicMaterial({ color: 0x7a84ff, transparent: true, opacity: 0.4 }));
      halo.rotation.x = -Math.PI / 2; halo.scale.set(1.5, 0.75, 1); halo.position.set(0, -1.24, -0.2); b3.scene.add(halo);
      b3.listo = true;
      medirB3();
    }).catch(() => { b3.fallo = true; lienzo.hidden = true; });
  }
  function medirB3() {
    if (!b3.listo) return;
    const r = lienzo.getBoundingClientRect();
    b3.renderer.setSize(r.width, r.height, false);
    b3.camera.aspect = r.width / Math.max(1, r.height); b3.camera.fov = r.width < 600 ? 46 : 36; b3.camera.updateProjectionMatrix();
  }
  function limpiarItemsB3() { b3.items.forEach((it) => { b3.scene.remove(it.grupo); it.grupo.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }); b3.items = []; }
  function crearItemB3(i, alto) {
    const T = b3.THREE, grupo = new T.Group();
    const carta = new T.Mesh(new T.PlaneGeometry(2.0, alto), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    const sombra = new T.Mesh(new T.CircleGeometry(0.9, 32), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 }));
    sombra.rotation.x = -Math.PI / 2; sombra.scale.set(1, 0.32, 1); sombra.position.y = -1.22;
    carta.position.y = -1.18 + alto / 2 + 0.12; carta.userData.i = i;
    grupo.add(sombra, carta); b3.scene.add(grupo);
    return { grupo, carta, sombra };
  }
  function pintarB3() {
    const cols = colecciones;
    b3.lista = b3.nivel === 1 ? cols : cols.find((c) => c.id === b3.coleccion).piezas;
    q("#b3-titulo").textContent = b3.nivel === 1 ? "Vitrina 3D" : cols.find((c) => c.id === b3.coleccion).nombre;
    q("#b3-volver").hidden = b3.nivel === 1;
    q("#b3-chips").innerHTML = cols.map((c) => `<button type="button" class="chip-b3" data-col="${c.id}" aria-pressed="${b3.nivel === 2 && c.id === b3.coleccion}">${esc(c.nombre)} <span>${c.piezas.length}</span></button>`).join("");
    b3.pos = b3.meta = b3.nivel === 1 ? Math.floor((b3.lista.length - 1) / 2) : 0;
    if (!b3.listo) { infoB3(); return; }
    limpiarItemsB3();
    b3.lista.forEach((x, i) => {
      const it = crearItemB3(i, b3.nivel === 1 ? 2.5 : 2.35); b3.items.push(it);
      const url = fotoPrincipal(b3.nivel === 1 ? x.piezas[0].p : x.p), rot = b3.nivel === 1 ? { nombre: x.nombre, sub: cuantas(x.piezas.length) } : null;
      it.cargar = () => { if (it.cargado) return; it.cargado = true; texturaTarjeta(url, rot).then((t) => { it.carta.material.map = t; it.carta.material.needsUpdate = true; }); };
    });
    infoB3(); arrancarB3();
  }
  function infoB3() {
    const i = Math.round(b3.meta), x = b3.lista[i]; if (!x) return;
    q("#b3-pos").textContent = `${i + 1} / ${b3.lista.length}`;
    q("#b3-info").innerHTML = b3.nivel === 1
      ? `<h3>${esc(x.nombre)}</h3><p>${cuantas(x.piezas.length)}</p><div class="b3-acciones"><button type="button" class="btn btn-primario" data-b3-entrar="${x.id}">Ver estas gorras</button></div>`
      : `<h3>${esc(x.d.nombre)}</h3><p class="b3-precio">${cop(x.p.precio_desde)}</p><div class="b3-acciones"><button type="button" class="btn btn-primario" data-b3-ver>Ver la gorra</button></div>`;
  }
  function arrancarB3() { if (!b3.raf && b3.listo && b3.visible) b3.raf = requestAnimationFrame(cuadroB3); }
  function pararB3() { cancelAnimationFrame(b3.raf); b3.raf = 0; }
  function cuadroB3(t) {
    b3.raf = 0;
    const lento = reduceMov.matches;
    b3.pos += (b3.meta - b3.pos) * (lento ? 1 : 0.12);
    const paso = b3.nivel === 1 ? 0.6 : 0.5, R = 5;
    b3.items.forEach((it, i) => {
      const o = i - b3.pos, a = Math.abs(o), vis = a < 4.6;
      it.grupo.visible = vis; if (!vis) return;
      if (a < 3.5) it.cargar();
      const ang = o * paso;
      it.grupo.position.set(Math.sin(ang) * R, 0, Math.cos(ang) * R - R);
      it.grupo.rotation.y = ang;
      const s = a < 0.5 ? 1.12 - a * 0.24 : 1 - Math.min(a, 3) * 0.06;
      it.carta.scale.setScalar(s); it.sombra.scale.set(s, 0.32 * s, 1);
      it.carta.material.opacity = Math.max(0, 1 - Math.max(0, a - 2.4) * 0.7);
      const frente = a < 0.5;
      it.carta.rotation.x = frente ? b3.tilt.y * 0.35 : 0; it.carta.rotation.y = frente ? b3.tilt.x * 0.5 : 0;
      it.carta.position.y = -1.18 + it.carta.geometry.parameters.height * s / 2 + 0.12 + (frente && !lento ? Math.sin(t / 700) * 0.04 : 0);
    });
    b3.renderer.render(b3.scene, b3.camera);
    if (b3.visible) b3.raf = requestAnimationFrame(cuadroB3);
  }
  function irB3(i) { const n = b3.lista.length; if (!n) return; b3.meta = Math.max(0, Math.min(n - 1, i)); infoB3(); arrancarB3(); }
  const entrarColeccion = (id) => { b3.nivel = 2; b3.coleccion = id; pintarB3(); };
  {
    let x0 = null, y0 = 0, movido = false, base = 0;
    lienzo.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; movido = false; base = b3.meta; });
    lienzo.addEventListener("pointermove", (e) => {
      const r = lienzo.getBoundingClientRect();
      b3.tilt.x = ((e.clientX - r.left) / r.width - 0.5) * 2; b3.tilt.y = ((e.clientY - r.top) / r.height - 0.5) * 2; arrancarB3();
      if (x0 === null) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - y0)) { movido = true; b3.meta = Math.max(0, Math.min(b3.lista.length - 1, base - dx / 140)); }
    });
    const soltar = (e) => {
      if (x0 === null) return; x0 = null;
      if (movido) { irB3(Math.round(b3.meta)); return; }
      if (!b3.listo) return;
      const T = b3.THREE, r = lienzo.getBoundingClientRect(), rc = new T.Raycaster();
      rc.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), b3.camera);
      const hit = rc.intersectObjects(b3.items.filter((it) => it.grupo.visible).map((it) => it.carta))[0];
      if (!hit) return;
      const i = hit.object.userData.i;
      if (i !== Math.round(b3.meta)) irB3(i);
      else if (b3.nivel === 1) entrarColeccion(b3.lista[i].id);
      else abrir(b3.lista[i].p.id);
    };
    lienzo.addEventListener("pointerup", soltar);
    lienzo.addEventListener("pointercancel", () => { x0 = null; });
    lienzo.addEventListener("pointerleave", () => { b3.tilt.x = b3.tilt.y = 0; arrancarB3(); });
    lienzo.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { irB3(Math.round(b3.meta) + 1); e.preventDefault(); } if (e.key === "ArrowLeft") { irB3(Math.round(b3.meta) - 1); e.preventDefault(); } if (e.key === "Enter") { const x = b3.lista[Math.round(b3.meta)]; if (b3.nivel === 1) entrarColeccion(x.id); else abrir(x.p.id); } });
    q("#b3-ant").addEventListener("click", () => irB3(Math.round(b3.meta) - 1));
    q("#b3-sig").addEventListener("click", () => irB3(Math.round(b3.meta) + 1));
    q("#b3-volver").addEventListener("click", () => { b3.nivel = 1; pintarB3(); });
    q("#b3-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-col]"); if (b) entrarColeccion(b.dataset.col); });
    q("#b3-info").addEventListener("click", (e) => {
      const x = b3.lista[Math.round(b3.meta)], entrar = e.target.closest("[data-b3-entrar]");
      if (entrar) entrarColeccion(entrar.dataset.b3Entrar); else if (e.target.closest("[data-b3-ver]")) abrir(x.p.id);
    });
  }
  await iniciarB3();
  pintarB3();
  const obs = new IntersectionObserver((es) => { b3.visible = es[0].isIntersecting; if (b3.visible) arrancarB3(); else pararB3(); });
  obs.observe(hueco);
  addEventListener("resize", alMedir);
  return { desmontar() { obs.disconnect(); removeEventListener("resize", alMedir); pararB3(); limpiarItemsB3(); b3.texturas.forEach((t) => t.dispose()); b3.renderer?.dispose(); b3.renderer?.forceContextLoss?.(); } };
}
