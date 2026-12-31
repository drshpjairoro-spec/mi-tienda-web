"use strict";
/* Vistas "Organizar catálogo" y "En revisión". Usa $, h, api y toast de admin.js. */
const POR_TANDA = 48, DISENOS_TANDA = 8;
let vista = "pedidos", arbol = [], disenos = [], porRevisar = [], tope = POR_TANDA, topeR = DISENOS_TANDA, filtroR = "todas";
const elegidos = new Set();
const sinTilde = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
// Las fotos de la tienda viven en /img/g y /img/s; las demás aceptan ?width=
const foto = (u, ancho) => { const m = /^img\/g\/([a-f0-9]{16})\.jpg$/.exec(u); return m ? (ancho > 600 ? `/${u}` : `/img/s/${m[1]}.webp`) : /^https:/.test(u) ? `${u}${u.includes("?") ? "&" : "?"}width=${ancho}` : `/${u}`; };
const nombreCat = (cat, subcat) => { const c = arbol.find((x) => x.id === cat); if (!c) return "Sin clasificar"; const s = (c.sub || []).find((x) => x.id === subcat); return s ? `${c.nombre} · ${s.nombre}` : c.nombre; };
// Todas las categorías donde puede quedar una prenda, en el orden de la tienda.
function opciones(primera) {
  return [h("option", { value: "" }, primera), ...arbol.map((c) => (c.sub || []).length
    ? h("optgroup", { label: c.nombre }, ...c.sub.map((s) => h("option", { value: `${c.id}/${s.id}` }, s.nombre)))
    : h("option", { value: c.id }, c.nombre))];
}

/* ---- cambio de vista ---- */
async function verVista(v) {
  vista = v;
  for (const b of document.querySelectorAll("[data-vista]")) b.dataset.vista === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  for (const x of ["pedidos", "catalogo", "revision"]) $(`#v-${x}`).hidden = x !== v;
  await window.recargarVista();
}
window.recargarVista = async () => {
  if (vista === "catalogo") await cargarCatalogo(); else if (vista === "revision") await cargarRevision(); else return cargar();
  $("#actualizado").textContent = `Actualizado ${new Date().toLocaleTimeString("es-CO", { timeStyle: "short" })}`;
};
$("#vistas").addEventListener("click", (e) => { const b = e.target.closest("[data-vista]"); if (b) verVista(b.dataset.vista).catch((x) => toast(x.message)); });

/* ---- organizar catálogo ---- */
async function cargarCatalogo() {
  const d = await api("/api/admin/catalogo"), antes = $("#c-cat").value;
  arbol = d.arbol; disenos = d.disenos;
  const hay = new Set(disenos.map((x) => x.grupo)); for (const g of elegidos) if (!hay.has(g)) elegidos.delete(g);
  const cuenta = (f) => disenos.filter(f).length;
  $("#c-cat").replaceChildren(h("option", { value: "" }, `Todas (${disenos.length})`), h("option", { value: "-" }, `Sin clasificar (${cuenta((x) => !x.cat)})`),
    ...arbol.flatMap((c) => [h("option", { value: c.id }, `${c.nombre} (${cuenta((x) => x.cat === c.id)})`), ...(c.sub || []).map((s) => h("option", { value: `${c.id}/${s.id}` }, `\u2003${s.nombre} (${cuenta((x) => x.cat === c.id && x.subcat === s.id)})`))]));
  $("#c-cat").value = antes;
  $("#c-destino").replaceChildren(...opciones("Elige una categoría"));
  pintarPrendas();
}
function prendasVisibles() {
  const q = sinTilde($("#c-buscar").value.trim()).split(/\s+/).filter(Boolean), [c, s] = $("#c-cat").value.split("/"), e = $("#c-estado").value;
  return disenos.filter((d) => (!c || (c === "-" ? !d.cat : d.cat === c && (!s || d.subcat === s))) && (!e || d.estado === e)
    && (!q.length || q.every((x) => sinTilde(`${d.nombre} ${d.titulo} ${d.grupo} ${d.colores.map((k) => k.color).join(" ")}`).includes(x))));
}
function prenda(d) {
  const marca = h("input", { type: "checkbox", "aria-label": `Elegir ${d.nombre}`, onchange: (e) => { e.target.checked ? elegidos.add(d.grupo) : elegidos.delete(d.grupo); pintarLote(); } });
  marca.checked = elegidos.has(d.grupo);
  const destino = h("select", { "aria-label": `Categoría de ${d.nombre}`, onchange: (e) => mover([d.grupo], e.target.value) }, ...opciones("Sin clasificar"));
  destino.value = !d.cat ? "" : d.subcat ? `${d.cat}/${d.subcat}` : d.cat; destino.options[0].disabled = true;
  const f = d.colores.find((c) => c.foto)?.foto;
  return h("li", { class: "prenda", "data-grupo": d.grupo },
    h("label", { class: "prenda-foto" }, marca, f ? h("img", { src: foto(f, 400), alt: d.titulo, loading: "lazy", decoding: "async", width: "240", height: "300" }) : h("span", { class: "sutil" }, "Sin foto")),
    h("strong", {}, d.nombre), h("span", { class: "sutil" }, d.titulo),
    h("span", { class: `estado p-${d.estado}`, title: d.motivo || null }, d.estado === "venta" ? "A la venta" : d.estado === "fuera" ? "Fuera por decisión mía" : "Pausada"),
    h("span", { class: "sutil" }, [d.colores.length > 1 && plural(d.colores.length, "color", "colores"), d.manual && "Categoría puesta por ti"].filter(Boolean).join(" · ")),
    destino);
}
function pintarPrendas() {
  const l = prendasVisibles();
  $("#c-cuenta").textContent = `${plural(l.length, "diseño", "diseños")}. Los cambios quedan guardados en este servidor y se ven en la tienda pública cuando se publica.`;
  $("#c-lista").replaceChildren(...l.slice(0, tope).map(prenda));
  $("#c-vacio").hidden = l.length > 0; $("#c-mas").hidden = l.length <= tope;
  $("#c-mas").textContent = `Ver más (faltan ${l.length - tope})`;
  pintarLote();
}
function pintarLote() { $("#c-lote").hidden = !elegidos.size; $("#c-lote-n").textContent = plural(elegidos.size, "elegida", "elegidas"); }
async function mover(grupos, destino, restablecer = false) {
  const [cat, subcat] = destino.split("/");
  try {
    for (let i = 0; i < grupos.length; i += 200) await api("/api/admin/catalogo", { method: "POST", body: JSON.stringify(restablecer ? { grupos: grupos.slice(i, i + 200), restablecer: true } : { grupos: grupos.slice(i, i + 200), cat, subcat: subcat || null }) });
    for (const g of grupos) elegidos.delete(g);
    toast(restablecer ? "Categoría del catálogo restablecida" : `${plural(grupos.length, "diseño", "diseños")} en ${nombreCat(cat, subcat)}`);
  } catch (e) { toast(e.message); }
  await cargarCatalogo().catch((e) => toast(e.message));
}
for (const [id, ev] of [["#c-buscar", "input"], ["#c-cat", "change"], ["#c-estado", "change"]]) $(id).addEventListener(ev, () => { tope = POR_TANDA; pintarPrendas(); });
$("#c-mas").addEventListener("click", () => { tope += POR_TANDA; pintarPrendas(); });
$("#c-lote").addEventListener("submit", (e) => { e.preventDefault(); mover([...elegidos], $("#c-destino").value); });
$("#c-restablecer").addEventListener("click", () => mover([...elegidos], "", true));
$("#c-soltar").addEventListener("click", () => { elegidos.clear(); pintarPrendas(); });

/* ---- en revisión ---- */
const aprobables = (d) => d.colores.filter((c) => !c.noPublicable);
const FILTROS_R = {
  todas: ["Todas", (d) => !d.decidido], aprobables: ["Se pueden aprobar", (d) => !d.decidido && aprobables(d).length > 0],
  no: ["No publicables", (d) => !d.decidido && !aprobables(d).length], decididas: ["Ya decididas", (d) => d.decidido],
};
async function cargarRevision() { const d = await api("/api/admin/revision"); arbol = d.arbol; porRevisar = d.disenos; pintarRevision(); }
function pintarRevision() {
  $("#r-filtro").replaceChildren(...Object.entries(FILTROS_R).map(([k, [nombre, f]]) => h("button", { class: "chip", type: "button", "aria-pressed": String(k === filtroR), onclick: () => { filtroR = k; topeR = DISENOS_TANDA; pintarRevision(); } }, nombre, h("span", {}, porRevisar.filter(f).length))));
  const l = porRevisar.filter(FILTROS_R[filtroR][1]);
  $("#r-lista").replaceChildren(...l.slice(0, topeR).map(fichaRevision));
  $("#r-vacio").hidden = l.length > 0; $("#r-mas").hidden = l.length <= topeR; $("#r-mas").textContent = `Ver más (faltan ${l.length - topeR})`;
}
function fichaRevision(d) {
  const libres = d.decidido ? [] : aprobables(d);
  return h("li", { class: "bloque diseno", "data-grupo": d.grupo },
    h("div", { class: "det-cab" }, h("h2", {}, d.nombre), h("span", { class: "sutil" }, `${nombreCat(d.cat, d.subcat)} · ${d.titulo}`)),
    ...d.colores.map((c) => h("section", { class: "color", "data-id": c.id },
      h("h3", {}, c.color || c.titulo),
      h("div", { class: "fotos" }, ...c.fotos.map((u, i) => h("a", { href: foto(u, 2000), target: "_blank", rel: "noopener noreferrer" }, h("img", { src: foto(u, 900), alt: `${c.titulo}, foto ${i + 1}`, loading: "lazy", decoding: "async", width: "480", height: "600" })))),
      d.decidido && h("p", {}, h("span", { class: `estado p-${c.decision === "aprobado" ? "venta" : "pausado"}` }, c.decision === "aprobado" ? "Aprobada" : "Descartada"), ` ${c.situacion}`),
      !d.decidido && c.noPublicable && h("p", { class: "no-publicable" }, `No publicable. ${c.noPublicable}.`),
      h("div", { class: "botones" }, ...(d.decidido
        ? [h("button", { class: "btn", type: "button", onclick: () => decidir([c.id], "deshacer") }, "Deshacer")]
        : [!c.noPublicable && h("button", { class: "btn primario", type: "button", onclick: () => decidir([c.id], "aprobar") }, "Aprobar"), h("button", { class: "btn", type: "button", onclick: () => decidir([c.id], "descartar") }, "Descartar")])))),
    libres.length > 1 && h("div", { class: "botones" }, h("button", { class: "btn", type: "button", onclick: () => decidir(libres.map((c) => c.id), "aprobar") }, `Aprobar los ${libres.length} colores`)));
}
async function decidir(ids, decision) {
  try {
    const r = await api("/api/admin/revision", { method: "POST", body: JSON.stringify({ ids, decision }) });
    toast(decision === "deshacer" ? "Volvió a revisión" : decision === "descartar" ? "Descartada: sigue fuera de la tienda" : r.sinPrecio ? "Aprobada. Falta calcular su precio para que salga a la venta" : "Aprobada y a la venta");
  } catch (e) { toast(e.message); }
  await cargarRevision().catch((e) => toast(e.message));
}
$("#r-mas").addEventListener("click", () => { topeR += DISENOS_TANDA; pintarRevision(); });
