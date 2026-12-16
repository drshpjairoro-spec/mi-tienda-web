// Pilar 5 · Memoria persistente: clientes, tallas preferidas y seguimientos, derivados de los pedidos.
// Almacén JSON en DATA_DIR (ignorado por git, contiene datos personales: Ley 1581).
// Para escalar a SQLite o Supabase basta con reemplazar `almacen` por otro con los mismos métodos leer/escribir.
"use strict";
const fs = require("fs"), path = require("path");

function almacenJson(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return {
    leer(nombre, defecto) { try { return JSON.parse(fs.readFileSync(path.join(dir, `${nombre}.json`), "utf8").replace(/^\uFEFF/, "")); } catch { return defecto; } },
    escribir(nombre, datos) {
      const f = path.join(dir, `${nombre}.json`), tmp = `${f}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(datos, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, f);
    },
  };
}

const HORAS = 3600_000;
const telefonoClave = (t) => String(t || "").replace(/\D/g, "").slice(-10);

// Reconstruye clientes.json desde pedidos.json conservando notas y preferencias escritas a mano.
function actualizarClientes(almacen, ahora = Date.now()) {
  const pedidos = almacen.leer("pedidos", []);
  const previos = almacen.leer("clientes", {});
  const clientes = {};
  for (const p of [...pedidos].sort((a, b) => a.creado.localeCompare(b.creado))) {
    const k = telefonoClave(p.cliente?.telefono);
    if (!k) continue;
    const c = clientes[k] ||= {
      nombre: p.cliente.nombre, telefono: k, ciudad: p.cliente.ciudad, departamento: p.cliente.departamento,
      pedidos: [], total_comprado: 0, primera_compra: null, ultima_compra: null,
      tallas_preferidas: {}, casas: {}, notas: previos[k]?.notas || "", seguimientos: [],
    };
    c.nombre = p.cliente.nombre; c.ciudad = p.cliente.ciudad;
    c.pedidos.push({ id: p.id, fecha: p.creado, estado: p.estado, total: p.total });
    if (["pagado", "en_camino", "entregado"].includes(p.estado)) {
      c.total_comprado += p.total;
      c.primera_compra ||= p.creado; c.ultima_compra = p.creado;
      for (const it of p.items || []) {
        c.casas[it.vertical] = (c.casas[it.vertical] || 0) + it.cantidad;
        if (it.talla && !/única/i.test(it.talla)) {
          const t = c.tallas_preferidas[it.categoria] ||= {};
          t[it.talla] = (t[it.talla] || 0) + it.cantidad;
        }
      }
    }
    const edad = (ahora - Date.parse(p.actualizado || p.creado)) / HORAS;
    if (p.estado === "pendiente" && edad >= 24 && edad < 24 * 7) c.seguimientos.push({ tipo: "pago_pendiente", pedido: p.id, horas: Math.round(edad) });
    if (p.estado === "pagado" && edad >= 48) c.seguimientos.push({ tipo: "despacho_atrasado", pedido: p.id, horas: Math.round(edad) });
    if (p.estado === "entregado" && edad >= 24 * 3 && edad < 24 * 10) c.seguimientos.push({ tipo: "postventa", pedido: p.id, horas: Math.round(edad) });
  }
  for (const c of Object.values(clientes)) {
    // talla más pedida por categoría, lista para sugerirla en la próxima compra
    c.talla_sugerida = Object.fromEntries(Object.entries(c.tallas_preferidas).map(([cat, t]) => [cat, Object.entries(t).sort((a, b) => b[1] - a[1])[0][0]]));
  }
  almacen.escribir("clientes", clientes);
  return clientes;
}

module.exports = { almacenJson, actualizarClientes, telefonoClave };
