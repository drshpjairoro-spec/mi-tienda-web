// Pilar 6 · Turnos automáticos: memoria de clientes, seguimientos, auditoría de precios y reporte diario.
// Uso:  node server/jarvis/turnos.js            → una pasada y termina (para el Programador de tareas / cron)
//       node server/jarvis/turnos.js --cada 60  → se queda corriendo y repite cada 60 minutos
// Lee los mismos DATA_DIR y catálogo que server.js. Escribe solo dentro de DATA_DIR (ignorado por git).
"use strict";
const fs = require("fs"), path = require("path");
const { almacenJson, actualizarClientes } = require("./memoria");
const { auditarPrecios, comisionWompi } = require("./auditar-precios");

// Carga server/.env sin dependencias (mismo formato CLAVE=valor).
try {
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { /* sin .env */ }

const RAIZ = path.join(__dirname, "..", "..");
const DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "..", "data");
// Fijos: FIJOS_MES (COP) o, si falta, Claude Pro en USD x TRM. CPA_OBJETIVO: costo de pauta por venta.
const FIJOS_MES = Number(process.env.FIJOS_MES) || (Number(process.env.CLAUDE_USD_MES || 20) * Number(process.env.TRM || 4000));
const CPA_OBJETIVO = Number(process.env.CPA_OBJETIVO) || 0;
const VENDIDO = new Set(["pagado", "en_camino", "entregado"]);
const cop = (v) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(v);
const diaColombia = (iso) => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);

function reporteDiario(almacen, dia) {
  const pedidos = almacen.leer("pedidos", []);
  const delDia = pedidos.filter((p) => diaColombia(p.creado) === dia);
  const vendidos = delDia.filter((p) => VENDIDO.has(p.estado));
  let ingresos = 0, costos = 0, sinCosto = 0, comision = 0, envioAbsorbido = 0;
  const porCasa = {};
  for (const p of vendidos) {
    ingresos += p.total; comision += comisionWompi(p.total);
    envioAbsorbido += 16000; // el flete se paga siempre; si el cliente lo pagó, también está en ingresos
    for (const it of p.items) {
      porCasa[it.vertical] = (porCasa[it.vertical] || 0) + it.precio * it.cantidad;
      if (Number.isFinite(it.costo)) costos += it.costo * it.cantidad; else sinCosto++;
    }
  }
  const margen = ingresos - costos - comision - envioAbsorbido;
  const pauta = CPA_OBJETIVO * vendidos.length, fijosDia = FIJOS_MES / 30;
  const neto = margen - pauta - fijosDia;
  const pendientes = pedidos.filter((p) => p.estado === "pendiente");
  const porDespachar = pedidos.filter((p) => p.estado === "pagado");
  return [
    `# Reporte diario ${dia}`, "",
    `- Pedidos creados: ${delDia.length} · vendidos (pagado o más): ${vendidos.length}`,
    `- Ingresos: ${cop(ingresos)} · ticket promedio: ${vendidos.length ? cop(ingresos / vendidos.length) : "sin dato"}`,
    `- Ventas por casa: ${Object.entries(porCasa).map(([k, v]) => `${k} ${cop(v)}`).join(" · ") || "sin ventas"}`,
    `- Costo de producto: ${cop(costos)}${sinCosto ? ` (${sinCosto} líneas sin costo cargado: margen incompleto)` : ""}`,
    `- Comisión Wompi estimada: ${cop(comision)} · fletes: ${cop(envioAbsorbido)}`,
    `- **Margen antes de pauta: ${cop(margen)}**`,
    `- Pauta estimada (CPA objetivo ${CPA_OBJETIVO ? cop(CPA_OBJETIVO) : "sin definir"}): ${cop(pauta)} · fijos del día (Claude + hosting): ${cop(fijosDia)}`,
    `- **Ganancia neta estimada del día: ${cop(neto)}**`,
    "", `## Cola`,
    `- Pendientes de pago: ${pendientes.length} · pagados por pedir/despachar: ${porDespachar.length}`,
    "", "_Interno: contiene costos. No compartir ni subir a git._", "",
  ].join("\n");
}

function pasada() {
  const almacen = almacenJson(DIR);
  const inicio = new Date().toISOString();
  const clientes = actualizarClientes(almacen);
  const seguimientos = Object.values(clientes).flatMap((c) => c.seguimientos.map((s) => ({ ...s, cliente: c.nombre, telefono: c.telefono })));
  almacen.escribir("seguimientos", { generado: inicio, items: seguimientos });

  let precios;
  try { precios = auditarPrecios(RAIZ); } catch (e) { precios = { graves: [`no se pudo leer el catálogo: ${e.message}`], avisos: [] }; }

  const hoy = diaColombia(inicio), ayer = diaColombia(new Date(Date.now() - 86400_000).toISOString());
  fs.mkdirSync(path.join(DIR, "reportes"), { recursive: true, mode: 0o700 });
  for (const d of [ayer, hoy]) fs.writeFileSync(path.join(DIR, "reportes", `${d}.md`), reporteDiario(almacen, d), { mode: 0o600 });

  let edadCatalogo = null;
  try { edadCatalogo = Math.round((Date.now() - fs.statSync(path.join(RAIZ, "catalogo.json")).mtimeMs) / 3600_000); } catch { /* sin catálogo */ }

  console.log(`[${inicio}] clientes: ${Object.keys(clientes).length} · seguimientos: ${seguimientos.length} · precios: ${precios.graves.length} fallas, ${precios.avisos.length} avisos · catálogo local de hace ${edadCatalogo ?? "?"} h`);
  if (edadCatalogo > 12) console.log("  AVISO: el catálogo local tiene más de 12 h; el scraper corre en GitHub Actions cada 6 h (git pull para traerlo).");
  for (const s of seguimientos.slice(0, 10)) console.log(`  seguimiento ${s.tipo}: ${s.pedido} (${s.horas} h)`);
  for (const g of precios.graves.slice(0, 5)) console.log(`  FALLA precios: ${g}`);
}

const i = process.argv.indexOf("--cada");
const minutos = i > 0 ? Math.max(5, Number(process.argv[i + 1]) || 60) : 0;
pasada();
if (minutos) setInterval(pasada, minutos * 60_000);
