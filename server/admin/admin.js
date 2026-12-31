"use strict";
/* Panel Admin de Samarian Jelly: cola cronológica de pedidos, filtros, detalle, guías y estados. */
const $ = (s) => document.querySelector(s);
const cop = (v) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(v || 0);
const VERTICALES = { samarian: "Samarian Jelly (ropa y tenis)", brim: "Visaje (gorras)", escarlata: "Escarlata (perfumes)", stayfit: "Stay Fit (deportiva)" };
const VERTICALES_VIEJAS = { olaole: "Samarian Jelly (ropa y tenis)", jalea: "Samarian Jelly (ropa y tenis)", visaje: "Visaje (gorras)" }; // pedidos anteriores al cambio de nombre
const TRANSPORTADORAS = ["Servientrega", "Interrapidísimo", "Coordinadora", "Envía", "TCC", "Deprisa", "99 Minutos"];
const FLETE_REAL = 16000;

let pedidos = [], ESTADOS = {}, filtroEstado = "gestionar", filtroVertical = "todas", busqueda = "", seleccionado = null;

/* ---- utilidades ---- */
function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("visible");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("visible"), 2600);
}
async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, { credentials: "same-origin", ...opciones, headers: { "Content-Type": "application/json", "X-Ola-Admin": "1" } });
  const datos = await res.json().catch(() => ({}));
  if (res.status === 401 && ruta !== "/api/admin/login") { mostrarLogin(); throw new Error("Sesión vencida"); }
  if (!res.ok) throw new Error(datos.error || "Error del servidor");
  return datos;
}
async function copiar(texto, etiqueta) {
  try { await navigator.clipboard.writeText(texto); }
  catch {
    const ta = h("textarea", {}, texto); document.body.append(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  toast(`${etiqueta} copiado`);
}
const fecha = (iso) => new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
function espera(p) {
  const horas = (Date.now() - new Date(p.creado).getTime()) / 3600_000;
  return { horas, texto: horas < 1 ? `${Math.max(1, Math.round(horas * 60))} min` : horas < 48 ? `${Math.round(horas)} h` : `${Math.round(horas / 24)} días` };
}
const activo = (p) => p.estado === "pendiente" || p.estado === "pagado";
const verticalesDe = (p) => [...new Set(p.items.map((i) => i.vertical))];

/* ---- sesión ---- */
function mostrarLogin() { $("#app").hidden = true; $("#login").hidden = false; $("#clave").focus(); }
$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const boton = e.target.querySelector("button");
  boton.disabled = true; $("#login-error").textContent = "";
  try {
    await api("/api/admin/login", { method: "POST", body: JSON.stringify({ clave: $("#clave").value }) });
    $("#clave").value = "";
    await cargar();
  } catch (err) { $("#login-error").textContent = err.message; }
  finally { boton.disabled = false; }
});
$("#salir").addEventListener("click", async () => { await api("/api/admin/logout", { method: "POST" }).catch(() => {}); mostrarLogin(); });

/* ---- datos ---- */
async function cargar() {
  const d = await api("/api/admin/pedidos");
  pedidos = d.pedidos; ESTADOS = d.estados;
  $("#login").hidden = true; $("#app").hidden = false;
  const faltan = [!d.wompi.firma && "firma de integridad", !d.wompi.webhook && "webhook de eventos"].filter(Boolean);
  $("#alerta-wompi").hidden = !faltan.length;
  $("#alerta-wompi").textContent = `Wompi sin conectar (${faltan.join(" y ")}): los pagos por transferencia se confirman a mano cambiando el estado a Pagado.`;
  $("#actualizado").textContent = `Actualizado ${new Date().toLocaleTimeString("es-CO", { timeStyle: "short" })}`;
  pintarFiltros(); pintarLista();
  if (seleccionado) pintarDetalle(pedidos.find((p) => p.id === seleccionado));
}
$("#recargar").addEventListener("click", () => (window.recargarVista || cargar)().catch((e) => toast(e.message)));
setInterval(() => { if (!$("#app").hidden && !document.hidden) cargar().catch(() => {}); }, 60_000);

/* ---- filtros y cola ---- */
function pintarFiltros() {
  const opciones = [["gestionar", "Por gestionar"], ...Object.entries(ESTADOS), ["todos", "Todos"]];
  const cuenta = (k) => pedidos.filter((p) => k === "todos" || (k === "gestionar" ? activo(p) : p.estado === k)).length;
  $("#f-estado").replaceChildren(...opciones.map(([k, nombre]) =>
    h("button", { class: "chip", type: "button", "aria-pressed": String(k === filtroEstado), onclick: () => { filtroEstado = k; pintarFiltros(); pintarLista(); } }, nombre, h("span", {}, cuenta(k)))));
  if (!$("#f-vertical").options.length) {
    $("#f-vertical").append(h("option", { value: "todas" }, "Todas"), ...Object.entries(VERTICALES).map(([k, v]) => h("option", { value: k }, v)));
  }
}
$("#f-vertical").addEventListener("change", (e) => { filtroVertical = e.target.value; pintarLista(); });
$("#f-buscar").addEventListener("input", (e) => { busqueda = e.target.value.trim().toLowerCase(); pintarLista(); });

function visibles() {
  return pedidos.filter((p) => {
    if (filtroEstado === "gestionar" ? !activo(p) : filtroEstado !== "todos" && p.estado !== filtroEstado) return false;
    if (filtroVertical !== "todas" && !verticalesDe(p).includes(filtroVertical)) return false;
    if (!busqueda) return true;
    const c = p.cliente;
    return [p.id, c.nombre, c.telefono, c.cedula, p.guia?.numero].some((v) => String(v || "").toLowerCase().includes(busqueda));
  }).sort((a, b) => a.creado.localeCompare(b.creado)); // más antiguos primero
}

function pintarLista() {
  const lista = visibles();
  $("#vacio").hidden = lista.length > 0;
  $("#lista").replaceChildren(...lista.map((p) => {
    const e = espera(p);
    return h("li", {}, h("button", { class: "fila", type: "button", "aria-current": String(p.id === seleccionado), onclick: () => { seleccionado = p.id; pintarLista(); pintarDetalle(p); } },
      h("span", { class: "f-id" }, p.id),
      h("span", { class: `espera${activo(p) && e.horas > 24 ? " tarde" : ""}` }, activo(p) ? `espera ${e.texto}` : fecha(p.creado)),
      h("strong", {}, p.cliente.nombre),
      h("span", { class: "f-total" }, cop(p.total)),
      h("span", { class: "f-sub" }, h("span", { class: `estado e-${p.estado}` }, ESTADOS[p.estado]), ` · ${p.cliente.ciudad} · ${verticalesDe(p).map((v) => VERTICALES[v] || VERTICALES_VIEJAS[v] || v).join(", ")}`)));
  }));
}

/* ---- formatos para copiar ---- */
const lineaProducto = (i) => `- ${i.cantidad} x ${i.titulo} | ${i.talla}`;
const datosEnvio = (c) => [
  `Nombre: ${c.nombre}`, `Cédula: ${c.cedula}`, `Celular: ${c.telefono}`,
  `Dirección: ${c.direccion}`, c.referencias ? `Referencias: ${c.referencias}` : null, `Ciudad: ${c.ciudad}, ${c.departamento}`,
].filter(Boolean).join("\n");
function textoProveedor(p, proveedor) {
  const items = p.items.filter((i) => (i.proveedor || "Sin proveedor") === proveedor);
  return `PEDIDO ${p.id}\n\nProductos:\n${items.map(lineaProducto).join("\n")}\n\nEnviar a:\n${datosEnvio(p.cliente)}`;
}
function textoTransportadora(p) {
  const unidades = p.items.reduce((s, i) => s + i.cantidad, 0);
  return `Destinatario: ${p.cliente.nombre}\nCédula: ${p.cliente.cedula}\nCelular: ${p.cliente.telefono}\nDirección: ${p.cliente.direccion}${p.cliente.referencias ? `\nReferencias: ${p.cliente.referencias}` : ""}\nCiudad: ${p.cliente.ciudad}, ${p.cliente.departamento}\nContenido: ${unidades} ${unidades === 1 ? "unidad" : "unidades"} (ropa y accesorios)\nValor declarado: ${cop(p.total - p.envio)}\nReferencia: ${p.id}`;
}
function waCliente(p) {
  const nombre = p.cliente.nombre.split(" ")[0];
  const msg = p.guia
    ? `Hola ${nombre}, tu pedido ${p.id} de Samarian Jelly ya va en camino${p.guia.transportadora ? ` con ${p.guia.transportadora}` : ""}. Número de guía: ${p.guia.numero}.`
    : `Hola ${nombre}, te escribimos de Samarian Jelly por tu pedido ${p.id}.`;
  return `https://wa.me/57${p.cliente.telefono}?text=${encodeURIComponent(msg)}`;
}

/* ---- detalle ---- */
async function actualizar(p, cambios, aviso) {
  try {
    const d = await api(`/api/admin/pedidos/${p.id}`, { method: "PATCH", body: JSON.stringify(cambios) });
    pedidos = pedidos.map((x) => (x.id === p.id ? d.pedido : x));
    pintarFiltros(); pintarLista(); pintarDetalle(d.pedido);
    toast(aviso);
  } catch (err) { toast(err.message); }
}

function pintarDetalle(p) {
  const cont = $("#detalle");
  if (!p) { cont.replaceChildren(h("p", { class: "sutil" }, "Elige un pedido de la cola.")); return; }
  const c = p.cliente, e = espera(p);
  const proveedores = [...new Set(p.items.map((i) => i.proveedor || "Sin proveedor"))];
  const costos = p.items.every((i) => Number.isFinite(i.costo)) ? p.items.reduce((s, i) => s + i.costo * i.cantidad, 0) : null;
  const pagoRaro = p.pagos.some((x) => x.estado === "APPROVED" && !x.montoOk);

  const selEstado = h("select", { id: "d-estado" }, ...Object.entries(ESTADOS).map(([k, v]) => h("option", { value: k, selected: k === p.estado }, v)));
  const notaEstado = h("input", { id: "d-nota", placeholder: "Nota del cambio (opcional)", maxlength: "200" });
  const transp = h("input", { id: "d-transp", list: "lista-transp", placeholder: "Transportadora", value: p.guia?.transportadora || "", maxlength: "40" });
  const guia = h("input", { id: "d-guia", placeholder: "Número de guía", value: p.guia?.numero || "", maxlength: "40" });
  const notas = h("textarea", { id: "d-notas", rows: "3", maxlength: "1000" }, p.notas || "");

  cont.replaceChildren(
    h("div", { class: "det-cab" },
      h("h2", {}, p.id),
      h("span", { class: `estado e-${p.estado}` }, ESTADOS[p.estado]),
      h("span", { class: "sutil" }, `Creado ${fecha(p.creado)}${activo(p) ? ` · espera ${e.texto}` : ""}`)),
    pagoRaro && h("p", { class: "aviso-pago" }, "ALERTA: Wompi reportó un pago aprobado con monto distinto al pedido. No despaches sin revisar."),

    h("section", { class: "bloque" },
      h("h3", {}, "Cliente y despacho"),
      h("dl", {},
        h("dt", {}, "Nombre"), h("dd", {}, c.nombre),
        h("dt", {}, "Cédula"), h("dd", {}, c.cedula),
        h("dt", {}, "Celular"), h("dd", {}, c.telefono),
        h("dt", {}, "Ciudad"), h("dd", {}, `${c.ciudad}, ${c.departamento}`),
        h("dt", {}, "Dirección"), h("dd", {}, c.direccion),
        h("dt", {}, "Referencias"), h("dd", {}, c.referencias || "—")),
      h("div", { class: "botones" },
        ...proveedores.map((prov) => h("button", { class: "btn", type: "button", onclick: () => copiar(textoProveedor(p, prov), `Pedido para ${prov}`) }, `Copiar para ${prov}`)),
        h("button", { class: "btn", type: "button", onclick: () => copiar(textoTransportadora(p), "Formato de transportadora") }, "Copiar para transportadora"),
        h("a", { class: "btn", href: waCliente(p), target: "_blank", rel: "noopener", style: null }, "WhatsApp al cliente"))),

    h("section", { class: "bloque" },
      h("h3", {}, "Productos"),
      h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Producto"), h("th", {}, "Talla / color"), h("th", { class: "num" }, "Cant."), h("th", { class: "num" }, "Precio"), h("th", {}, "Proveedor"))),
        h("tbody", {}, ...p.items.map((i) => h("tr", {},
          h("td", {}, i.titulo, i.combo ? h("span", { class: "sutil" }, " · combo") : null),
          h("td", {}, i.talla), h("td", { class: "num" }, i.cantidad), h("td", { class: "num" }, cop(i.precio * i.cantidad)), h("td", {}, i.proveedor || "—"))))),
      h("div", { class: "totales" },
        h("div", {}, h("span", {}, "Subtotal"), h("span", {}, cop(p.subtotal))),
        p.ahorro ? h("div", {}, h("span", {}, "Combo gorras"), h("span", {}, `−${cop(p.ahorro)}`)) : null,
        h("div", {}, h("span", {}, "Envío aplicado"), p.envio ? h("span", {}, cop(p.envio)) : h("span", { class: "gratis" }, `Gratis (${p.motivoEnvio || "promoción"})`)),
        h("div", { class: "total" }, h("span", {}, "Total cobrado"), h("span", {}, cop(p.total))),
        costos != null ? h("div", { class: "sutil" }, h("span", {}, `Costo proveedor ${cop(costos)} · margen estimado tras flete`), h("span", {}, cop(p.total - costos - FLETE_REAL))) : null)),

    h("section", { class: "bloque" },
      h("h3", {}, "Pago"),
      h("p", {}, p.metodo === "wompi" ? "Pago en línea (Wompi)" : p.metodo === "contraentrega" ? "PAGO CONTRA ENTREGA: cobrar en efectivo al entregar. Confirma por WhatsApp antes de despachar." : "Transferencia / Nequi o acordado por WhatsApp. Confirma el comprobante y marca Pagado."),
      p.pagos.length ? h("ul", { class: "historial" }, ...p.pagos.map((x) => h("li", {}, h("time", {}, fecha(x.fecha)), `${x.estado} · ${x.metodo} · ${cop(x.monto)} · ${x.transaccion}${x.montoOk ? "" : " · MONTO NO COINCIDE"}`))) : null),

    h("section", { class: "bloque" },
      h("h3", {}, "Guía de envío"),
      h("datalist", { id: "lista-transp" }, ...TRANSPORTADORAS.map((t) => h("option", { value: t }))),
      h("form", { class: "form-linea", onsubmit: (ev) => { ev.preventDefault(); actualizar(p, { guia: { transportadora: transp.value, numero: guia.value } }, "Guía guardada"); } },
        h("label", {}, "Transportadora", transp), h("label", {}, "Número de guía", guia), h("button", { class: "btn primario", type: "submit" }, "Guardar guía")),
      h("p", { class: "sutil" }, "Al guardar la guía de un pedido Pagado, pasa a En camino.")),

    h("section", { class: "bloque" },
      h("h3", {}, "Estado"),
      h("form", { class: "form-linea", onsubmit: (ev) => {
        ev.preventDefault();
        if (selEstado.value === "cancelado" && !confirm(`¿Cancelar el pedido ${p.id}?`)) return;
        actualizar(p, { estado: selEstado.value, nota: notaEstado.value }, "Estado actualizado");
      } }, h("label", {}, "Nuevo estado", selEstado), h("label", {}, "Nota", notaEstado), h("button", { class: "btn primario", type: "submit" }, "Guardar estado"))),

    h("section", { class: "bloque" },
      h("h3", {}, "Notas internas"),
      notas,
      h("div", {}, h("button", { class: "btn", type: "button", onclick: () => actualizar(p, { notas: notas.value }, "Notas guardadas") }, "Guardar notas"))),

    h("section", { class: "bloque" },
      h("h3", {}, "Historial"),
      h("ul", { class: "historial" }, ...[...p.historial].reverse().map((x) =>
        h("li", {}, h("time", {}, fecha(x.fecha)), `${x.por}: ${x.de && x.de !== x.a ? `${ESTADOS[x.de]} → ` : ""}${ESTADOS[x.a] || ""}${x.nota ? ` · ${x.nota}` : ""}`)))),
  );
}

cargar().catch(() => mostrarLogin());
