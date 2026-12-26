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

// Cada rubro: qué comercios lo identifican, qué subcategorías buscar y, si no hay, qué categoría.
// Se comparan los nombres que ve el usuario, porque cada uno arma sus propias categorías.
const RUBROS = [
  [/PEDIDOSYA|RAPPI|DELIVERY/, ["delivery", "pedidos"], ["comida", "alimentacion", "salidas"]],
  [/\bCOTO\b|CARREFOUR|JUMBO|\bDISCO\b|\bVEA\b|CHANGOMAS|SUPERMERC|\bDIA\b|\bMAKRO\b/, ["supermercado", "super", "almacen"], ["comida", "alimentacion"]],
  [/CARNICER|VERDULER|GRANJA/, ["verduleria", "carniceria", "supermercado"], ["comida", "alimentacion"]],
  [/STARBUCKS|HAVANNA|\bCAFE\b|CAFETER/, ["cafeteria", "cafe", "merienda", "restaurante"], ["salidas", "comida", "alimentacion"]],
  [/MCDONALD|BURGER|MOSTAZA|PIZZ|RESTAU|PARRILLA|SUSHI|HELADER|\bBAR\b/, ["restaurante", "restaurant", "comida", "cena", "bar"], ["salidas", "comida", "alimentacion"]],
  [/ANTHROPIC|CLAUDE|OPENAI|CHATGPT|NETLIFY|VERCEL|GITHUB|SUPABASE|OPENROUTER|TWILIO|GOOGLE|MICROSOFT|ADOBE|CANVA|NOTION|APPLE|ICLOUD|DROPBOX/, ["suscripcion", "software", "apps", "aplicacion", "digital", "tecnologia"], []],
  [/NETFLIX|SPOTIFY|DISNEY|\bHBO|\bMAX COM|YOUTUBE|PRIME VIDEO|PARAMOUNT|CRUNCHYROLL/, ["streaming", "suscripcion", "entretenimiento"], ["ocio"]],
  [/UDEMY|COURSERA|PLATZI|LIBRERIA|UNIVERSIDAD/, ["educacion", "curso", "facultad", "libro"], []],
  [/STEAM|PLAYSTATION|NINTENDO|XBOX|\bCINE|HOYTS|TICKET|ENTRADA/, ["entretenimiento", "juego", "cine", "recital"], ["ocio", "salidas"]],
  [/ZARA|ADIDAS|\bNIKE\b|DEXTER|CALZADO|ZAPATER|INDUMENT|LEVIS|DAFITI/, ["ropa", "indumentaria", "calzado"], ["personales"]],
  [/PELUQUER|BARBER/, ["peluqueria", "barberia", "cuidado"], ["personales"]],
  [/PERFUMER/, ["perfumeria", "cuidado", "higiene"], ["personales"]],
  [/\bUBER\b|CABIFY|\bDIDI\b|TAXI|REMIS/, ["taxi", "uber", "remis", "transporte"], ["transporte"]],
  [/\bSUBE\b|SUBTE/, ["sube", "colectivo", "subte", "transporte"], ["transporte"]],
  [/\bYPF\b|SHELL|AXION|\bPUMA\b|COMBUST/, ["nafta", "combustible"], ["transporte", "auto"]],
  [/PEAJE|TELEPASE|AUTOPIST|ESTACIONAM|\bAUSA\b/, ["peaje", "estacionamiento"], ["transporte", "auto"]],
  [/FARMA|DROGUER/, ["farmacia", "medicamento", "remedio"], ["salud"]],
  [/OSDE|SWISS MEDICAL|GALENO|MEDICUS|OMINT/, ["prepaga", "obra social"], ["salud"]],
  [/\bGYM\b|GIMNAS|MEGATLON|SPORTCLUB|SMART ?FIT/, ["gimnasio", "gym", "deporte"], ["salud"]],
  [/SEGURO|ALLIANZ|SANCOR|ZURICH|MAPFRE/, ["seguro"], []],
  [/EDENOR|EDESUR/, ["luz", "electricidad", "servicios"], ["hogar", "vivienda"]],
  [/METROGAS|NATURGY/, ["gas", "servicios"], ["hogar", "vivienda"]],
  [/FIBERTEL|TELECENTRO|\bFLOW\b|MOVISTAR|\bCLARO\b|TELECOM/, ["internet", "celular", "telefono", "servicios"], ["hogar", "vivienda"]],
  [/FRAVEGA|MUSIMUNDO|CETROGAR|NALDO/, ["electrodomestico", "electronica", "tecnologia"], ["hogar", "vivienda"]],
  [/EASY|SODIMAC|FERRETER|PINTURER/, ["mantenimiento", "arreglo", "ferreteria", "deco"], ["hogar", "vivienda"]],
  [/PET ?SHOP|VETERINAR|PUPPIS/, ["mascota", "veterinaria"], []],
];
const RUBRO_CARGO = [["impuesto", "tarjeta", "cargo", "comision", "interes"], ["financiero", "impuestos", "tarjeta"]];

const normalizar = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// "seguro" encuentra "Seguros", pero "gas" no encuentra "Gastos".
function contiene(nombre, palabra) {
  const n = ` ${normalizar(nombre)} `;
  return palabra.length >= 5 ? n.includes(` ${palabra}`) : n.includes(` ${palabra} `);
}

const primera = (lista, palabras) => {
  for (const p of palabras) {
    const x = lista.find((i) => contiene(i.label, p));
    if (x) return x;
  }
  return null;
};

export const faltaCategoria = (f, cats) => {
  const cat = cats.find((c) => c.id === f.cat);
  return !cat || (cat.items.length > 0 && !cat.items.some((s) => s.id === f.sub));
};

// 1) cómo categorizaste antes ese comercio, 2) rubro conocido, 3) queda vacío para elegir.
export function sugerirCategoria(mov, gastos, cats) {
  const existe = (g) => !faltaCategoria(g, cats);
  const clave = claveComercio(mov.desc);
  const previo = (cumple) => {
    for (let i = gastos.length - 1; i >= 0; i--) if (existe(gastos[i]) && cumple(gastos[i])) return { cat: gastos[i].cat, sub: gastos[i].sub };
    return null;
  };
  const incluye = (a, b) => b.length >= 5 && ` ${a} `.includes(` ${b} `);
  if (clave.length >= 3) {
    const igual = previo((g) => claveComercio(g.descripcion) === clave);
    if (igual) return igual;
  }
  if (mov.tipo === "cargo") {
    const cat = primera(cats, RUBRO_CARGO[1]);
    return { cat: cat?.id || "", sub: (cat && primera(cat.items, RUBRO_CARGO[0])?.id) || "" };
  }
  const parecido = previo((g) => { const k = claveComercio(g.descripcion); return incluye(clave, k) || incluye(k, clave); });
  if (parecido) return parecido;
  const rubro = RUBROS.find(([re]) => re.test(clave));
  if (!rubro) return { cat: "", sub: "" };
  const sub = primera(cats.flatMap((c) => c.items.map((s) => ({ ...s, cat: c.id }))), rubro[1]);
  if (sub) return { cat: sub.cat, sub: sub.id };
  return { cat: primera(cats, rubro[2])?.id || "", sub: "" };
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
      if (usados.has(x.id) || x.recurrente_id || x.medio_pago !== f.medio) return false;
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

// ─── Posibles duplicados ──────────────────────────────────────────────────────

const esDeResumen = (g) => /^resumen-/.test(g.cuota_grupo || "");

// Un recurrente se carga con fecha del día 1 y monto fijo: se compara por nombre (con monto
// parecido) o por medio de pago e importe exacto, nunca por fecha.
function esElRecurrente(r, desc, medio, monto) {
  const a = claveComercio(desc), b = claveComercio(r.descripcion), m = Number(r.monto);
  if (r.medio_pago === medio && Math.abs(m - monto) <= 1) return true;
  const contiene = (x, y) => y.length >= 5 && ` ${x} `.includes(` ${y} `);
  const mismoNombre = (a.length >= 3 && a === b) || contiene(a, b) || contiene(b, a);
  return mismoNombre && m >= monto / 2 && m <= monto * 2;
}

// Marca las filas que parecen un recurrente ya aplicado en el mes en que vence el resumen.
export function marcarRecurrentes(filas, gastos) {
  const usados = new Set();
  return filas.map((f) => {
    const [anio, mes] = f.vencimiento.split("-").map(Number);
    const g = f.repetido || f.cuota || f.montoARS <= 0 ? null : gastos.find((x) => x.recurrente_id && !usados.has(x.id)
      && x.year === anio && x.month === mes - 1 && esElRecurrente(x, f.desc, f.medio, f.montoARS));
    if (g) usados.add(g.id);
    return { ...f, recurrente: g || null };
  });
}

// Recurrentes todavía sin aplicar que ya vinieron en un resumen de ese mes.
export function recurrentesEnResumen(recurrentes, gastosDelMes) {
  const importados = gastosDelMes.filter((g) => esDeResumen(g) && !g.cuota_num && Number(g.monto) > 0);
  const usados = new Set();
  return recurrentes.filter((r) => {
    const g = importados.find((x) => !usados.has(x.id) && esElRecurrente(r, x.descripcion, x.medio_pago, Number(x.monto)));
    if (g) usados.add(g.id);
    return !!g;
  });
}

// Gastos cargados a mano que parecen el pago total de esa tarjeta.
export function pagosDeTarjeta(gastos, medio, vencimiento, total) {
  const otra = medio === "visa" ? /master/i : /visa/i;
  const esta = medio === "visa" ? /visa/i : /master/i;
  return gastos.filter((g) => {
    if (esDeResumen(g) || g.recurrente_id || g.cuota_num || total <= 0) return false;
    const fecha = aISO(g.fecha), monto = Number(g.monto);
    if (!fecha || dias(fecha, vencimiento) > 15) return false;
    if (Math.abs(monto - total) <= Math.max(1, total * 0.005)) return true;
    const texto = `${g.descripcion || ""} ${g.sub_label || ""}`;
    if (otra.test(texto) && !esta.test(texto)) return false;
    return /tarjeta|resumen|visa|master/i.test(texto) && monto >= total * 0.5;
  });
}

// Revisa los resúmenes que ya se importaron.
export function duplicadosImportados(gastos) {
  return resumenesImportados(gastos).flatMap((r) => {
    const filas = gastos.filter((g) => g.cuota_grupo === r.grupo)
      .map((g) => ({ desc: g.descripcion, medio: r.medio, montoARS: Number(g.monto), vencimiento: r.vencimiento, cuota: g.cuota_num }));
    return [
      ...pagosDeTarjeta(gastos, r.medio, r.vencimiento, r.total).map((g) => ({ gasto: g, tipo: "pago", resumen: r })),
      ...marcarRecurrentes(filas, gastos).filter((f) => f.recurrente).map((f) => ({ gasto: f.recurrente, tipo: "recurrente", resumen: r })),
    ];
  }).filter((d, i, todos) => todos.findIndex((x) => x.gasto.id === d.gasto.id) === i);
}

// ─── Cuotas futuras ───────────────────────────────────────────────────────────

const IMPORTADO = /\((compra|resumen) \d\d\/\d\d\/\d\d\)$/;

// Calcula lo que falta pagar a partir de la última cuota cargada. No guarda nada:
// al importar el resumen siguiente, la cuota proyectada se reemplaza por la real.
export function proyectarCuotas(gastos, hoy = new Date()) {
  const actual = hoy.getFullYear() * 12 + hoy.getMonth();
  const series = new Map(), ultimoResumen = {}, items = [];
  for (const g of gastos) {
    const mes = g.year * 12 + g.month;
    if (IMPORTADO.test(g.descripcion || "")) ultimoResumen[g.medio_pago] = Math.max(ultimoResumen[g.medio_pago] ?? 0, mes);
    if (!g.cuota_num || !g.cuota_total) continue;
    // Misma compra: mismo comercio, medio, cantidad de cuotas y mes de inicio.
    const clave = [g.medio_pago, claveComercio(g.descripcion), g.cuota_total, mes - g.cuota_num].join("|");
    if (!series.has(clave)) series.set(clave, []);
    series.get(clave).push({ g, mes });
    if (mes > actual) items.push(crearCuota(g, mes, g.cuota_num, true));
  }
  for (const serie of series.values()) {
    const ultima = Math.max(...serie.map((x) => x.g.cuota_num));
    for (const { g, mes } of serie.filter((x) => x.g.cuota_num === ultima)) {
      // Ya hay un resumen posterior sin esta compra: se canceló o se adelantó.
      if ((ultimoResumen[g.medio_pago] ?? 0) > mes) continue;
      for (let n = ultima + 1; n <= g.cuota_total; n++) {
        const m = mes + n - ultima;
        if (m >= actual) items.push(crearCuota(g, m, n, false));
      }
    }
  }
  const meses = new Map();
  for (const it of items) {
    if (!meses.has(it.mes)) meses.set(it.mes, { anio: Math.floor(it.mes / 12), mes: it.mes % 12, total: 0, items: [] });
    const m = meses.get(it.mes);
    m.total = redondear(m.total + it.monto);
    m.items.push(it);
  }
  return [...meses.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => ({ ...m, items: m.items.sort((a, b) => b.monto - a.monto) }));
}

function crearCuota(g, mes, num, cargada) {
  const desc = (g.descripcion || g.sub_label || "Cuota").replace(/\s*\((compra|resumen|USD)[^)]*\)/g, "").replace(/\s+\d+\/\d+$/, "");
  return { mes, desc, num, total: g.cuota_total, monto: Number(g.monto), medio: g.medio_pago, cargada };
}

// ─── Resúmenes ya importados ──────────────────────────────────────────────────

// Se guarda en cuota_grupo de cada gasto importado, para poder deshacer la importación.
export const grupoResumen = (medio, vencimiento) => `resumen-${medio}-${vencimiento}`;

export function resumenesImportados(gastos) {
  const grupos = new Map();
  for (const g of gastos) {
    const m = (g.cuota_grupo || "").match(/^resumen-(.+)-(\d{4}-\d{2}-\d{2})$/);
    if (!m) continue;
    const r = grupos.get(g.cuota_grupo) || { grupo: g.cuota_grupo, medio: m[1], vencimiento: m[2], cantidad: 0, total: 0 };
    r.cantidad++;
    r.total = redondear(r.total + Number(g.monto));
    grupos.set(g.cuota_grupo, r);
  }
  return [...grupos.values()].sort((a, b) => (a.vencimiento < b.vencimiento ? 1 : -1));
}
