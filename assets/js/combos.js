/* Samarian Jelly · reglas de combos compartidas por la tienda (navegador) y el servidor (Node).
   Combos: Visaje 2x/3x (gorras), Outfit Completo Calle (camiseta + pantaloneta + gorra Visaje)
   y Set Total Stay Fit (camiseta deportiva + pantaloneta). Se elige la combinación que más ahorra al cliente. */
(function (raiz) {
  "use strict";
  // lineas: [{ rol: "gorra" | "camiseta" | "pantaloneta" | "top-deportivo" | null, cantidad }]
  // reglas: catalogo.reglas_combo → { gorras: { unitario, pack_2, pack_3 }, outfit: { activo, descuento }, stayfit: { activo, descuento } }
  function calcular(lineas, reglas) {
    const r = reglas || {}, g = r.gorras || { unitario: 62900, pack_2: 114900, pack_3: 159900 };
    const n = { gorra: 0, camiseta: 0, pantaloneta: 0, "top-deportivo": 0 };
    for (const l of lineas) if (l && n[l.rol] !== undefined) n[l.rol] += Math.max(0, Math.floor(l.cantidad) || 0);
    const dO = r.outfit && r.outfit.activo ? r.outfit.descuento : 0, dS = r.stayfit && r.stayfit.activo ? r.stayfit.descuento : 0;
    const ahorroGorras = (k) => {
      if (k < 2) return 0;
      const p3 = Math.floor(k / 3), resto = k % 3;
      return Math.max(0, k * g.unitario - (p3 * g.pack_3 + (resto === 2 ? g.pack_2 : 0) + (resto === 1 ? g.unitario : 0)));
    };
    let mejor = { ahorro: ahorroGorras(n.gorra), outfits: 0, sets: 0, gorrasPack: n.gorra >= 2 ? n.gorra : 0 };
    const maxO = dO > 0 ? Math.min(n.camiseta, n.pantaloneta, n.gorra) : 0;
    for (let o = 0; o <= maxO; o++) {
      const sets = dS > 0 ? Math.min(n["top-deportivo"], n.pantaloneta - o) : 0;
      const resto = n.gorra - o, ahorro = o * dO + sets * dS + ahorroGorras(resto);
      if (ahorro > mejor.ahorro || (ahorro === mejor.ahorro && o + sets > mejor.outfits + mejor.sets))
        mejor = { ahorro, outfits: o, sets, gorrasPack: resto >= 2 ? resto : 0 };
    }
    mejor.porCombo = mejor.outfits > 0 || mejor.sets > 0 || mejor.gorrasPack >= 2;
    mejor.gorras = n.gorra;
    return mejor;
  }
  const api = { calcular };
  if (typeof module === "object" && module.exports) module.exports = api; else raiz.SJCombos = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
