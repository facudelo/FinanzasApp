import { parsearResumen, parsearImporte, agruparEnLineas, claveComercio, sugerirCategoria, descripcionGasto, marcarRepetidos, proyectarCuotas, grupoResumen, resumenesImportados, marcarRecurrentes, recurrentesEnResumen, pagosDeTarjeta, duplicadosImportados } from "./resumenTarjeta";

// Cada línea es una lista de [x, texto]. Datos inventados con la forma de los resúmenes reales.
const lineas = (filas) => agruparEnLineas(filas.flatMap((f, i) => f.map(([x, str]) => ({ str, width: str.length * 4, transform: [1, 0, 0, 1, x, 800 - i * 10] }))));

const VISA = [
  [[67, "RESUMEN VISA"], [364, "CIERRE"], [403, "01"], [417, "Dic"], [436, "22"], [469, "VENCIMIENTO 13 Dic 22"]],
  [[126, "SALDO ANTERIOR"], [404, "10.000,00"], [519, "0,00"]],
  [[10, "22"], [25, "Noviem. 07"], [126, "SU PAGO EN PESOS"], [404, "10.000,00-"]],
  [[10, "21"], [25, "Agosto"], [63, "03 000080 *"], [126, "ZAPATERIA 10"], [260, "C.16/18"], [418, "500,50"]],
  [[10, "Tarjeta 1111 Total Consumos de PERSONA UNO"], [418, "500,50"], [452, "*"], [514, "0,00 *"]],
  [[10, "22"], [25, "Noviem. 12 762080 *"], [126, "MERPAGO*KIOSCO"], [409, "1.250,00"]],
  [[63, "19 002255 *"], [126, "COTO SUC 12"], [260, "C.01/03"], [404, "12.000,25"]],
  [[63, "20 002256 *"], [126, "NETFLIX.COM"], [519, "9,99"]],
  [[63, "21 002257 *"], [126, "DEVOLUCION TIENDA"], [409, "250,00-"]],
  [[10, "Tarjeta 2222 Total Consumos de PERSONA UNO"], [404, "13.000,25"], [452, "*"], [514, "9,99 *"]],
  [[10, "22"], [25, "Diciem. 01"], [126, "IMPUESTO DE SELLOS"], [250, "$"], [409, "160,00"]],
  [[126, "SALDO ACTUAL"], [404, "13.660,75"]],
];

const MASTER = [
  [[22, "ESTADO DE CUENTA AL: 19-Sep-24"], [249, "SALDO ACTUAL"], [320, "$"], [362, "8100,00"], [417, "U$S"], [463, "10,00"]],
  [[22, "VENCIMIENTO ACTUAL: 02-Oct-24"]],
  [[22, "RESUMEN CONSOLIDADO"], [379, "PESOS"], [513, "DOLARES"]],
  [[81, "SALDO ANTERIOR"], [383, "900,00"], [526, "0,00"]],
  [[81, "SU PAGO"], [383, "-900,00"]],
  [[81, "SALDO PENDIENTE"], [383, "0,00"], [526, "0,00"]],
  [[81, "TOTAL CONSUMOS DEL MES"], [383, "8000,00"], [517, "10,00"]],
  [[81, "SUBTOTAL"], [383, "8000,00"], [517, "10,00"]],
  [[81, "PERC IIBB"], [383, "100,00"]],
  [[81, "SALDO ACTUAL"], [366, "8100,00"], [517, "10,00"]],
  [[22, "DETALLE DEL MES"]],
  [[22, "05-Sep-24"], [64, "GOOGLE *JUEGO (USA,USD, 10,00)"], [244, "00221"], [522, "10,00"]],
  [[22, "07-Sep-24"], [64, "FARMACIA SOL"], [244, "00245"], [366, "3000,00"]],
  [[22, "10-Ago-24"], [64, "ELECTRO SUR 02/06"], [244, "00300"], [366, "5000,00"]],
  [[144, "TOTAL TITULAR PERSONA UNO"], [366, "8000,00"], [517, "10,00"]],
];

const cats = [
  { id: "c1", label: "Hogar", items: [{ id: "s1", label: "Gastos comunes" }, { id: "s2", label: "Gas" }] },
  { id: "c2", label: "Comida", items: [{ id: "s3", label: "Súper" }, { id: "s4", label: "Verdulería" }] },
  { id: "c3", label: "Financiero", items: [{ id: "s5", label: "Seguros" }, { id: "s6", label: "Impuestos" }] },
  { id: "c4", label: "Otros", items: [{ id: "s7", label: "Peluquería" }, { id: "s8", label: "Suscripciones" }] },
];

test("importes argentinos", () => {
  expect(parsearImporte("1.234.567,89")).toBe(1234567.89);
  expect(parsearImporte("12345,60")).toBe(12345.6);
  expect(parsearImporte("250,00-")).toBe(-250);
  expect(parsearImporte("-250,00")).toBe(-250);
});

test("Visa: consumos, cuotas, dólares, devoluciones y cargos", () => {
  const r = parsearResumen(lineas(VISA));
  expect(r).toMatchObject({ marca: "visa", cierre: "2022-12-01", vencimiento: "2022-12-13", controlOk: true });
  expect(r.movimientos).toEqual([
    { fecha: "2021-08-03", desc: "ZAPATERIA 10", cuota: { num: 16, total: 18 }, tipo: "consumo", moneda: "ARS", monto: 500.5 },
    { fecha: "2022-11-12", desc: "MERPAGO*KIOSCO", cuota: null, tipo: "consumo", moneda: "ARS", monto: 1250 },
    { fecha: "2022-11-19", desc: "COTO SUC 12", cuota: { num: 1, total: 3 }, tipo: "consumo", moneda: "ARS", monto: 12000.25 },
    { fecha: "2022-11-20", desc: "NETFLIX.COM", cuota: null, tipo: "consumo", moneda: "USD", monto: 9.99 },
    { fecha: "2022-11-21", desc: "DEVOLUCION TIENDA", cuota: null, tipo: "consumo", moneda: "ARS", monto: -250 },
    { fecha: "2022-12-01", desc: "IMPUESTO DE SELLOS", cuota: null, tipo: "cargo", moneda: "ARS", monto: 160 },
  ]);
});

test("Mastercard: consumos, cuotas, dólares y cargos", () => {
  const r = parsearResumen(lineas(MASTER));
  expect(r).toMatchObject({ marca: "mastercard", cierre: "2024-09-19", vencimiento: "2024-10-02", controlOk: true });
  expect(r.movimientos).toEqual([
    { fecha: null, desc: "PERC IIBB", cuota: null, tipo: "cargo", moneda: "ARS", monto: 100 },
    { fecha: "2024-09-05", desc: "GOOGLE *JUEGO", cuota: null, tipo: "consumo", moneda: "USD", monto: 10 },
    { fecha: "2024-09-07", desc: "FARMACIA SOL", cuota: null, tipo: "consumo", moneda: "ARS", monto: 3000 },
    { fecha: "2024-08-10", desc: "ELECTRO SUR", cuota: { num: 2, total: 6 }, tipo: "consumo", moneda: "ARS", monto: 5000 },
  ]);
});

test("avisa si falta un consumo o un total", () => {
  expect(parsearResumen(lineas(VISA.filter((_, i) => i !== 5))).controlOk).toBe(false);
  expect(parsearResumen(lineas(VISA.filter((_, i) => i !== 9))).controlOk).toBe(false);
  expect(parsearResumen(lineas(MASTER.filter((_, i) => i !== 12))).controlOk).toBe(false);
});

test("rechaza PDF escaneados o desconocidos", () => {
  expect(() => parsearResumen([])).toThrow("escaneada");
  expect(() => parsearResumen(lineas([[[10, "Otra cosa"]]]))).toThrow("No reconozco");
});

describe("categorías propias del usuario", () => {
  const sugerir = (desc, historial = [], tipo = "consumo") => sugerirCategoria({ desc, tipo }, historial, cats);
  test("busca por nombre, no por id", () => {
    expect(sugerir("COTO SUC 12")).toEqual({ cat: "c2", sub: "s3" });
    expect(sugerir("ANTHROPIC* CLAUD")).toEqual({ cat: "c4", sub: "s8" });
    expect(sugerir("METROGAS")).toEqual({ cat: "c1", sub: "s2" });
    expect(sugerir("PERC IIBB", [], "cargo")).toEqual({ cat: "c3", sub: "s6" });
  });
  test("si solo coincide la categoría, deja elegir la subcategoría", () => {
    expect(sugerir("RAPPI")).toEqual({ cat: "c2", sub: "" });
  });
  test("lo desconocido queda vacío, nunca en Peluquería", () => {
    expect(sugerir("ALGO RARO")).toEqual({ cat: "", sub: "" });
  });
  test("el historial manda sobre las reglas", () => {
    expect(claveComercio("MERPAGO*KIOSCO 8812")).toBe("KIOSCO");
    expect(sugerir("COTO SUC 12", [{ descripcion: "COTO SUC 3 (compra 01/10/22)", cat: "c1", sub: "s1" }])).toEqual({ cat: "c1", sub: "s1" });
    expect(sugerir("NETFLIX.COM", [{ descripcion: "netflix", cat: "c1", sub: "s1" }])).toEqual({ cat: "c1", sub: "s1" });
    expect(sugerir("PERC IIBB", [{ descripcion: "PERC IIBB (resumen 02/10/24)", cat: "c3", sub: "s5" }], "cargo")).toEqual({ cat: "c3", sub: "s5" });
  });
});

describe("cuotas futuras", () => {
  const hoy = new Date(2026, 11, 26);
  const g = (month, num, extra) => ({ year: 2026, month, monto: 1000, medio_pago: "visa", descripcion: "TIENDA (compra 01/10/26)", cuota_num: num, cuota_total: 4, ...extra });
  const ver = (gastos) => proyectarCuotas(gastos, hoy).map((m) => [m.anio, m.mes, m.total, m.items.map((i) => `${i.num}${i.cargada ? "c" : "p"}`).join()]);

  test("proyecta las que faltan cruzando de año", () => {
    expect(ver([g(11, 2)])).toEqual([[2027, 0, 1000, "3p"], [2027, 1, 1000, "4p"]]);
  });
  test("al importar el resumen siguiente no se duplica", () => {
    expect(ver([g(11, 2), g(0, 3, { year: 2027 })])).toEqual([[2027, 0, 1000, "3c"], [2027, 1, 1000, "4p"]]);
  });
  test("las cargadas a mano por adelantado se cuentan una vez", () => {
    const manual = [1, 2, 3, 4].map((n) => g((9 + n) % 12, n, { year: n < 3 ? 2026 : 2027, descripcion: `TV ${n}/4` }));
    expect(ver(manual)).toEqual([[2027, 0, 1000, "3c"], [2027, 1, 1000, "4c"]]);
  });
  test("dos compras iguales se proyectan las dos", () => {
    expect(ver([g(11, 3), g(11, 3)])).toEqual([[2027, 0, 2000, "4p,4p"]]);
  });
  test("si un resumen posterior ya no la trae, deja de proyectarla", () => {
    expect(ver([g(10, 2), { year: 2026, month: 11, monto: 5, medio_pago: "visa", descripcion: "OTRA (compra 01/12/26)" }])).toEqual([]);
  });
  test("no muestra cuotas terminadas ni de meses pasados", () => {
    expect(ver([g(11, 4), g(1, 1)])).toEqual([]);
  });
});

describe("repetidos", () => {
  const fila = (extra) => {
    const f = { desc: "NETFLIX", tipo: "consumo", moneda: "ARS", monto: 5000, montoARS: 5000, fecha: "2024-09-07", vencimiento: "2024-10-02", medio: "visa", cuota: null, ...extra };
    return { ...f, descripcion: descripcionGasto(f, f.vencimiento) };
  };
  const importado = (f, id) => ({ id, year: 2024, month: +f.vencimiento.slice(5, 7) - 1, monto: f.montoARS, medio_pago: f.medio, descripcion: f.descripcion, cuota_num: f.cuota?.num, cuota_total: f.cuota?.total });

  test("reimportar el mismo resumen marca todo, pero cada gasto cubre uno solo", () => {
    const f = fila();
    expect(marcarRepetidos([f, f], [importado(f, 1)]).map((x) => x.repetido)).toEqual([true, false]);
  });
  test("una suscripción igual del mes anterior no es repetida", () => {
    const anterior = fila({ fecha: "2024-08-07", vencimiento: "2024-09-03" });
    expect(marcarRepetidos([fila()], [importado(anterior, 1)])[0].repetido).toBe(false);
  });
  test("reconoce compras y cuotas cargadas a mano", () => {
    const manual = { id: 1, year: 2024, month: 8, monto: 5000, medio_pago: "visa", fecha: "8/9/2024", descripcion: "netflix" };
    expect(marcarRepetidos([fila()], [manual])[0].repetido).toBe(true);
    expect(marcarRepetidos([fila()], [{ ...manual, medio_pago: "efectivo" }])[0].repetido).toBe(false);
    const cuota = { ...manual, cuota_num: 2, cuota_total: 6 };
    expect(marcarRepetidos([fila({ cuota: { num: 2, total: 6 } })], [cuota])[0].repetido).toBe(true);
    expect(marcarRepetidos([fila({ cuota: { num: 3, total: 6 } })], [cuota])[0].repetido).toBe(false);
  });
});

test("agrupa los gastos importados por resumen y deja afuera los manuales", () => {
  const visa = grupoResumen("visa", "2026-12-13"), master = grupoResumen("mastercard", "2027-01-04");
  expect(resumenesImportados([
    { cuota_grupo: visa, monto: 100.1 }, { cuota_grupo: visa, monto: "-20" }, { cuota_grupo: master, monto: 5 },
    { cuota_grupo: null, monto: 999 }, { monto: 999 }, { cuota_grupo: "2026-12-01-1766600000000", monto: 999 },
  ])).toEqual([
    { grupo: master, medio: "mastercard", vencimiento: "2027-01-04", cantidad: 1, total: 5 },
    { grupo: visa, medio: "visa", vencimiento: "2026-12-13", cantidad: 2, total: 80.1 },
  ]);
});

describe("posibles duplicados", () => {
  const venc = "2026-12-10";
  const fila = (e) => ({ desc: "NETFLIX.COM", medio: "visa", montoARS: 9500, vencimiento: venc, cuota: null, repetido: false, ...e });
  const rec = (e) => ({ id: 1, recurrente_id: "r1", year: 2026, month: 11, fecha: "1/12/2026", monto: 9000, descripcion: "Netflix", medio_pago: "efectivo", ...e });
  const marcada = (f, g) => !!marcarRecurrentes([f], [g])[0].recurrente;

  test("reconoce el recurrente por nombre aunque cambien monto, medio y día", () => {
    expect(marcada(fila(), rec())).toBe(true);
    expect(marcada(fila(), rec({ descripcion: null, medio_pago: "visa", monto: 9500 }))).toBe(true);
  });
  test("no confunde otro mes, otro monto, cuotas ni gastos comunes", () => {
    expect(marcada(fila(), rec({ month: 10 }))).toBe(false);
    expect(marcada(fila(), rec({ monto: 90000 }))).toBe(false);
    expect(marcada(fila({ cuota: { num: 1, total: 3 } }), rec())).toBe(false);
    expect(marcada(fila(), rec({ recurrente_id: null }))).toBe(false);
    expect(marcada(fila({ desc: "COTO" }), rec())).toBe(false);
  });
  test("cada recurrente cubre un solo movimiento", () => {
    expect(marcarRecurrentes([fila(), fila()], [rec()]).map((f) => !!f.recurrente)).toEqual([true, false]);
  });
  test("no vuelve a aplicar los recurrentes que vinieron en el resumen", () => {
    const g = { id: 9, cuota_grupo: grupoResumen("visa", venc), monto: 9500, medio_pago: "visa", descripcion: "NETFLIX.COM (compra 15/11/26)" };
    const gym = { id: "r2", descripcion: "Gimnasio", monto: 40000, medio_pago: "visa" };
    expect(recurrentesEnResumen([rec({ id: "r1" }), gym], [g]).map((r) => r.id)).toEqual(["r1"]);
    expect(recurrentesEnResumen([rec({ id: "r1" })], [{ ...g, cuota_grupo: null }])).toEqual([]);
  });
  test("reconoce el pago total de la tarjeta", () => {
    const pago = (e) => pagosDeTarjeta([{ id: 5, fecha: "9/12/2026", monto: 100000, descripcion: "Pago", ...e }], "visa", venc, 100000).length;
    expect(pago()).toBe(1);
    expect(pago({ monto: 80000, sub_label: "Tarjeta de Crédito" })).toBe(1);
    expect(pago({ monto: 80000 })).toBe(0);
    expect(pago({ monto: 80000, descripcion: "Pago Mastercard", sub_label: "Tarjeta de Crédito" })).toBe(0);
    expect(pago({ fecha: "9/10/2026" })).toBe(0);
    expect(pago({ cuota_grupo: grupoResumen("mastercard", venc) })).toBe(0);
  });
  test("revisa los resúmenes ya importados", () => {
    const g = { id: 9, cuota_grupo: grupoResumen("visa", venc), monto: 9500, medio_pago: "visa", descripcion: "NETFLIX.COM (compra 15/11/26)" };
    const pago = { id: 5, fecha: "10/12/2026", monto: 9500, descripcion: "Pago visa" };
    expect(duplicadosImportados([g, rec(), pago]).map((d) => [d.gasto.id, d.tipo])).toEqual([[5, "pago"], [1, "recurrente"]]);
    expect(duplicadosImportados([rec(), pago])).toEqual([]);
  });
});
