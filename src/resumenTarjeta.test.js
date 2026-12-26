import { parsearResumen, parsearImporte, agruparEnLineas, claveComercio, sugerirCategoria, descripcionGasto, marcarRepetidos } from "./resumenTarjeta";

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
  { id: "alimentacion", items: [{ id: "supermercado" }, { id: "restaurante" }] },
  { id: "salud", items: [{ id: "medicamentos" }] },
  { id: "financiero", items: [{ id: "tarjeta-credito" }] },
  { id: "otros", items: [{ id: "regalos" }, { id: "imprevistos" }] },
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

test("categorías: primero el historial, después reglas, después sin categorizar", () => {
  const mov = (desc, tipo = "consumo") => ({ desc, tipo });
  const historial = [{ descripcion: "MERPAGO*KIOSCO 3 (compra 01/10/22)", cat: "otros", sub: "regalos" }];
  expect(claveComercio("MERPAGO*KIOSCO 8812")).toBe("KIOSCO");
  expect(sugerirCategoria(mov("MERPAGO*KIOSCO 9"), historial, cats)).toEqual({ cat: "otros", sub: "regalos", revisar: false });
  expect(sugerirCategoria(mov("COTO SUC 12"), [], cats)).toEqual({ cat: "alimentacion", sub: "supermercado", revisar: false });
  expect(sugerirCategoria(mov("FARMACIA SOL"), [], cats)).toEqual({ cat: "salud", sub: "medicamentos", revisar: false });
  expect(sugerirCategoria(mov("ALGO RARO"), [], cats)).toEqual({ cat: "otros", sub: "imprevistos", revisar: true });
  expect(sugerirCategoria(mov("PERC IIBB", "cargo"), [], cats)).toEqual({ cat: "financiero", sub: "tarjeta-credito", revisar: false });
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
