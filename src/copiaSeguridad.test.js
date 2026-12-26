import { armarCopia } from "./copiaSeguridad";

const cliente = (tablas, falla) => ({
  from: (t) => {
    const q = { select: () => q, eq: () => q, order: () => q, range: async (a, b) => (t === falla
      ? { data: null, error: { message: "sin conexión" } }
      : { data: (tablas[t] || []).slice(a, b + 1), error: null, count: (tablas[t] || []).length }) };
    return q;
  },
});

test("copia todas las tablas completas, aunque pasen las 1000 filas", async () => {
  const gastos = Array.from({ length: 2300 }, (_, id) => ({ id, user_id: "u", monto: id, nota: id === 2299 ? "última" : null }));
  const hojas = await armarCopia(cliente({ gastos }), "u");
  expect(hojas).toHaveLength(11);
  expect(hojas[0].filas).toHaveLength(2301);
  expect(hojas[0].filas[0]).toEqual(["id", "monto", "nota"]);
  expect(hojas[0].filas[2300]).toEqual([2299, 2299, "última"]);
});

test("si una tabla falla no entrega una copia incompleta", async () => {
  await expect(armarCopia(cliente({}, "presupuestos"), "u")).rejects.toThrow("Presupuestos");
});
