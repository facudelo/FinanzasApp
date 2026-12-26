// Interpreta resúmenes de tarjeta (Visa y Mastercard, probado con los de ICBC).
// No depende de React ni del navegador, para poder testearlo.

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const X_IMPORTES = 340; // los importes están a la derecha de esta posición
const X_DOLARES = 470; // y a partir de acá es la columna de dólares
const RE_IMPORTE = /^-?\d{1,3}(?:\.?\d{3})*,\d{2}-?$/;
const RE_CARGO = /^(IMPUESTO|IMP\.|IVA\b|I\.V\.A|IIBB|ING\.? ?BRUTOS|PERCEP|INTERES|SELLOS|DB\.? ?RG|COMISION|CARGO|MANT)/i;

const redondear = (n) => Math.round(n * 100) / 100;
const sumar = (items, moneda) => redondear(items.filter((m) => m.moneda === moneda).reduce((s, m) => s + m.monto, 0));
const iguales = (a, b) => Math.abs(a - b) < 0.015;

export function parsearImporte(texto) {
  const negativo = texto.includes("-");
  const n = parseFloat(texto.replace(/-/g, "").replace(/\./g, "").replace(",", "."));
  return negativo ? -n : n;
}

function fechaISO(dia, mes, anio) {
  const m = MESES.indexOf(mes.toLowerCase().replace("set", "sep").slice(0, 3));
  if (m < 0) return null;
  return `20${anio}-${String(m + 1).padStart(2, "0")}-${dia.padStart(2, "0")}`;
}

// Junta los fragmentos del PDF en líneas de palabras con su posición horizontal.
export function agruparEnLineas(items) {
  const lineas = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let linea = lineas.find((l) => Math.abs(l.y - y) < 2.5);
    if (!linea) lineas.push((linea = { y, palabras: [] }));
    const ancho = (it.width || 0) / it.str.length;
    for (const m of it.str.matchAll(/\S+/g)) linea.palabras.push({ x: x + m.index * ancho, t: m[0] });
  }
  lineas.sort((a, b) => b.y - a.y);
  return lineas.map((l) => l.palabras.sort((a, b) => a.x - b.x));
}

function separar(palabras) {
  const importes = palabras.filter((p) => p.x >= X_IMPORTES && RE_IMPORTE.test(p.t));
  const columna = (lista) => (lista.length ? parsearImporte(lista[0].t) : 0);
  return {
    texto: palabras.map((p) => p.t).join(" "),
    detalle: palabras.filter((p) => p.x < X_IMPORTES).map((p) => p.t).join(" ").replace(/\s*\$$/, ""),
    hayImporte: importes.length > 0,
    ars: columna(importes.filter((p) => p.x < X_DOLARES)),
    usd: columna(importes.filter((p) => p.x >= X_DOLARES)),
  };
}

function crearMovimientos({ ars, usd }, datos) {
  const r = [];
  if (ars) r.push({ ...datos, moneda: "ARS", monto: ars });
  if (usd) r.push({ ...datos, moneda: "USD", monto: usd });
  return r;
}

function extraerCuota(texto, re) {
  const m = texto.match(re);
  if (!m) return { texto, cuota: null };
  const num = +m[1], total = +m[2];
  if (num < 1 || total < 2 || num > total) return { texto, cuota: null };
  return { texto: texto.replace(m[0], " "), cuota: { num, total } };
}

const limpiar = (s) => s.replace(/\s+/g, " ").trim();

function parsearVisa(lineas) {
  const texto = lineas.map((l) => l.map((p) => p.t).join(" ")).join("\n");
  const f = texto.match(/CIERRE\s+(\d{1,2})\s+([A-Za-z]{3})\w*\.?\s+(\d{2})\s+VENCIMIENTO\s+(\d{1,2})\s+([A-Za-z]{3})\w*\.?\s+(\d{2})/i);
  const movimientos = [], controles = [];
  let grupo = [], mes = null, anio = null, cerrado = false;
  for (const palabras of lineas) {
    const l = separar(palabras);
    if (!l.hayImporte) continue;
    if (/^Tarjeta\s+\d+\s+Total Consumos/i.test(l.detalle)) {
      controles.push({ nombre: `Consumos tarjeta ${l.detalle.match(/\d+/)[0]}`, moneda: "ARS", esperado: l.ars, leido: sumar(grupo, "ARS") });
      if (l.usd || sumar(grupo, "USD")) controles.push({ nombre: "Consumos en dólares", moneda: "USD", esperado: l.usd, leido: sumar(grupo, "USD") });
      grupo = [];
      cerrado = true;
      continue;
    }
    const m = l.detalle.match(/^(?:(\d{2})\s+([A-Za-z]{3,10})\.?\s+)?(\d{2})\s+(?:(\d{6})\s+)?(?:[*A-Z]\s+)?(.+)$/);
    if (!m) continue;
    if (m[1]) {
      if (MESES.indexOf(m[2].toLowerCase().replace("set", "sep").slice(0, 3)) < 0) continue;
      anio = m[1];
      mes = m[2];
    }
    if (!mes || /^(SU PAGO|SALDO)/i.test(m[5])) continue;
    const c = extraerCuota(m[5], /\bC\.(\d{2})\/(\d{2})\b/);
    const tipo = RE_CARGO.test(m[5]) || (cerrado && !m[4]) ? "cargo" : "consumo";
    const nuevos = crearMovimientos(l, { fecha: fechaISO(m[3], mes, anio), desc: limpiar(c.texto), cuota: c.cuota, tipo });
    movimientos.push(...nuevos);
    if (tipo === "consumo") grupo.push(...nuevos);
  }
  // Consumos que quedaron sin un total impreso contra el cual compararlos.
  const sinControl = grupo.length;
  return {
    marca: /mastercard/i.test(texto) && !/visa/i.test(texto) ? "mastercard" : "visa",
    cierre: f && fechaISO(f[1], f[2], f[3]),
    vencimiento: f && fechaISO(f[4], f[5], f[6]),
    movimientos, controles, sinControl,
  };
}

function parsearMastercard(lineas) {
  const texto = lineas.map((l) => l.map((p) => p.t).join(" ")).join("\n");
  const fecha = (re) => {
    const m = texto.match(re);
    return m && fechaISO(m[1], m[2], m[3]);
  };
  const movimientos = [], controles = [];
  let grupo = [], consolidado = false, pendiente = null, saldo = null;
  for (const palabras of lineas) {
    const l = separar(palabras);
    if (/^RESUMEN CONSOLIDADO/i.test(l.texto)) { consolidado = true; continue; }
    if (!l.hayImporte) continue;
    if (consolidado) {
      if (/^SALDO PENDIENTE/i.test(l.detalle)) pendiente = l;
      else if (/^SALDO ACTUAL/i.test(l.detalle)) { saldo = l; consolidado = false; }
      else if (!/^(SALDO|SUBTOTAL|TOTAL|SU PAGO|PAGO)/i.test(l.detalle) && !/^\d/.test(l.detalle))
        movimientos.push(...crearMovimientos(l, { fecha: null, desc: limpiar(l.detalle), cuota: null, tipo: "cargo" }));
      continue;
    }
    if (/^TOTAL (TITULAR|ADICIONAL)/i.test(l.detalle)) {
      if (l.ars || sumar(grupo, "ARS")) controles.push({ nombre: "Consumos en pesos", moneda: "ARS", esperado: l.ars, leido: sumar(grupo, "ARS") });
      if (l.usd || sumar(grupo, "USD")) controles.push({ nombre: "Consumos en dólares", moneda: "USD", esperado: l.usd, leido: sumar(grupo, "USD") });
      grupo = [];
      continue;
    }
    const m = l.detalle.match(/^(\d{2})-([A-Za-z]{3})-(\d{2})\s+(.+)$/);
    if (!m || /^SU PAGO/i.test(m[4])) continue;
    const c = extraerCuota(m[4].replace(/\s+\d{5}$/, ""), /\b(\d{2})\/(\d{2})\b/);
    const desc = limpiar(c.texto.replace(/\([A-Z]{3},[A-Z]{3},.*$/i, ""));
    const nuevos = crearMovimientos(l, { fecha: fechaISO(m[1], m[2], m[3]), desc, cuota: c.cuota, tipo: "consumo" });
    movimientos.push(...nuevos);
    grupo.push(...nuevos);
  }
  if (saldo && pendiente) {
    for (const [moneda, k] of [["ARS", "ars"], ["USD", "usd"]]) {
      const leido = redondear(pendiente[k] + sumar(movimientos, moneda));
      if (saldo[k] || leido) controles.push({ nombre: `Saldo total en ${moneda === "ARS" ? "pesos" : "dólares"}`, moneda, esperado: saldo[k], leido });
    }
  }
  return {
    marca: "mastercard",
    cierre: fecha(/ESTADO DE CUENTA AL:?\s+(\d{2})-([A-Za-z]{3})-(\d{2})/i),
    vencimiento: fecha(/VENCIMIENTO ACTUAL:?\s+(\d{2})-([A-Za-z]{3})-(\d{2})/i),
    movimientos, controles, sinControl: grupo.length,
  };
}

export function parsearResumen(lineas) {
  if (!lineas.length) throw new Error("El PDF no tiene texto: parece una imagen escaneada.");
  const texto = lineas.map((l) => l.map((p) => p.t).join(" ")).join("\n");
  let r;
  if (/VENCIMIENTO ACTUAL/i.test(texto) && /RESUMEN CONSOLIDADO/i.test(texto)) r = parsearMastercard(lineas);
  else if (/Total Consumos de/i.test(texto) && /CIERRE\s+\d/i.test(texto)) r = parsearVisa(lineas);
  else throw new Error("No reconozco el formato. Por ahora funciona con los resúmenes Visa y Mastercard de ICBC.");
  if (!r.vencimiento) throw new Error("No encontré la fecha de vencimiento.");
  if (!r.movimientos.length) throw new Error("No encontré consumos en el resumen.");
  r.controlOk = r.controles.length > 0 && !r.sinControl && r.controles.every((c) => iguales(c.esperado, c.leido));
  return r;
}

// ─── Categorías ───────────────────────────────────────────────────────────────

// Nombre del comercio sin cuotas, fechas ni números, para reconocerlo entre meses.
export function claveComercio(desc) {
  return (desc || "")
    .replace(/\((compra|resumen|USD)[^)]*\)/gi, " ")
    .toUpperCase()
    .replace(/^(MERPAGO|MERCADOPAGO|PAYU|DLO|PEDIDOSYA)\s*\*/, (m) => (m.startsWith("PEDIDOS") ? "PEDIDOSYA " : ""))
    .replace(/[^A-ZÑ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const REGLAS = [
  [/PEDIDOSYA|RAPPI|DELIVERY/, "alimentacion", "delivery"],
  [/\bCOTO\b|CARREFOUR|JUMBO|\bDISCO\b|\bVEA\b|CHANGOMAS|SUPERMERC|\bDIA\b|\bMAKRO\b/, "alimentacion", "supermercado"],
  [/CARNICER|VERDULER|GRANJA/, "alimentacion", "verduleria"],
  [/STARBUCKS|HAVANNA|\bCAFE\b|CAFETER|MARTINEZ/, "alimentacion", "cafeteria"],
  [/MCDONALD|BURGER|MOSTAZA|PIZZ|RESTAU|PARRILLA|SUSHI|HELADER/, "alimentacion", "restaurante"],
  [/NETFLIX|SPOTIFY|DISNEY|\bHBO|\bMAX COM|YOUTUBE|PRIME VIDEO|PARAMOUNT|CRUNCHYROLL/, "ocio", "streaming"],
  [/UDEMY|COURSERA|PLATZI|LIBRERIA|UNIVERSIDAD/, "ocio", "educacion"],
  [/STEAM|PLAYSTATION|NINTENDO|XBOX|CINE|HOYTS|TICKET|ENTRADA/, "ocio", "entretenimiento"],
  [/ZARA|ADIDAS|\bNIKE\b|DEXTER|CALZADO|INDUMENT|LEVIS|DAFITI/, "ocio", "ropa"],
  [/PELUQUER|BARBER|PERFUMER/, "ocio", "cuidado-personal"],
  [/\bUBER\b|CABIFY|\bDIDI\b|TAXI|REMIS/, "transporte", "taxi"],
  [/\bSUBE\b|SUBTE/, "transporte", "colectivo"],
  [/\bYPF\b|SHELL|AXION|\bPUMA\b|COMBUST/, "transporte", "nafta"],
  [/PEAJE|TELEPASE|AUTOPIST|ESTACIONAM|\bAUSA\b/, "transporte", "peaje"],
  [/FARMA|DROGUER/, "salud", "medicamentos"],
  [/OSDE|SWISS MEDICAL|GALENO|MEDICUS|OMINT/, "salud", "obra-social"],
  [/\bGYM\b|GIMNAS|MEGATLON|SPORTCLUB|SMART ?FIT/, "salud", "gimnasio"],
  [/SEGURO|ALLIANZ|SANCOR|ZURICH|MAPFRE/, "financiero", "seguros"],
  [/EDENOR|EDESUR/, "vivienda", "luz"],
  [/METROGAS|NATURGY/, "vivienda", "gas"],
  [/FIBERTEL|TELECENTRO|FLOW|PERSONAL|MOVISTAR|\bCLARO\b|TELECOM/, "vivienda", "internet"],
  [/FRAVEGA|MUSIMUNDO|CETROGAR|NALDO/, "vivienda", "electrodomesticos"],
  [/PET ?SHOP|VETERINAR|PUPPIS/, "otros", "mascotas"],
];

// Primero usa cómo categorizaste antes ese comercio; si no hay historial, las reglas.
export function sugerirCategoria(mov, gastos, cats) {
  const existe = (cat, sub) => cats.find((c) => c.id === cat)?.items.some((s) => s.id === sub);
  if (mov.tipo === "cargo") {
    if (existe("financiero", "tarjeta-credito")) return { cat: "financiero", sub: "tarjeta-credito", revisar: false };
  } else {
    const clave = claveComercio(mov.desc);
    if (clave.length >= 3) {
      for (let i = gastos.length - 1; i >= 0; i--) {
        const g = gastos[i];
        if (claveComercio(g.descripcion) === clave && existe(g.cat, g.sub)) return { cat: g.cat, sub: g.sub, revisar: false };
      }
      const regla = REGLAS.find(([re, cat, sub]) => re.test(clave) && existe(cat, sub));
      if (regla) return { cat: regla[1], sub: regla[2], revisar: false };
    }
  }
  const otros = cats.find((c) => c.id === "otros") || cats[cats.length - 1];
  const sub = otros?.items.find((s) => s.id === "imprevistos") || otros?.items[0];
  return { cat: otros?.id || "", sub: sub?.id || "", revisar: true };
}

// ─── Armado de gastos y repetidos ─────────────────────────────────────────────

const corta = (iso) => { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a.slice(2)}`; };

export function descripcionGasto(mov, vencimiento) {
  const usd = mov.moneda === "USD" ? ` (USD ${mov.monto.toFixed(2)})` : "";
  return `${mov.desc}${usd} ${mov.fecha && mov.tipo === "consumo" ? `(compra ${corta(mov.fecha)})` : `(resumen ${corta(vencimiento)})`}`;
}

function aISO(fecha) {
  const p = (fecha || "").split("/");
  return p.length === 3 ? `${p[2]}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}` : null;
}
const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;

// Marca los movimientos que ya están en la app. Cada gasto existente cubre uno solo.
export function marcarRepetidos(filas, gastos) {
  const usados = new Set();
  return filas.map((f) => {
    const [anio, mes] = f.vencimiento.split("-").map(Number);
    const g = gastos.find((x) => {
      if (usados.has(x.id) || x.medio_pago !== f.medio) return false;
      const distancia = (anio - x.year) * 12 + (mes - 1 - x.month);
      if (/\((compra|resumen) \d\d\/\d\d\/\d\d\)$/.test(x.descripcion || ""))
        return distancia === 0 && x.descripcion === f.descripcion && (x.cuota_num || null) === (f.cuota?.num || null) && (f.moneda === "USD" || Math.abs(Number(x.monto) - f.montoARS) <= 1);
      if (Math.abs(Number(x.monto) - f.montoARS) > (f.moneda === "USD" ? Math.abs(f.montoARS) * 0.1 : 1)) return false;
      if (f.cuota) return x.cuota_num === f.cuota.num && x.cuota_total === f.cuota.total && Math.abs(distancia) <= 1;
      const fecha = aISO(x.fecha);
      return !!f.fecha && !!fecha && !x.cuota_total && dias(fecha, f.fecha) <= 4;
    });
    if (g) usados.add(g.id);
    return { ...f, repetido: !!g };
  });
}
