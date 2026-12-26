import { fetchAllRows } from "./fetchAllRows";

// Simula Supabase con un tope de filas por respuesta.
function fakeClient(total, { cap = 1000, failFrom = Infinity } = {}) {
  const all = Array.from({ length: total }, (_, id) => ({ id }));
  const calls = [];
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range: async (from, to) => {
      calls.push(from);
      if (from >= failFrom) return { data: null, error: { message: "red" }, count: null };
      return { data: all.slice(from, Math.min(to + 1, from + cap)), error: null, count: total };
    },
  };
  return { from: () => query, calls };
}

test.each([0, 1, 999, 1000, 1001, 2500])("trae las %i filas sin repetir", async (total) => {
  const { data, error } = await fetchAllRows(fakeClient(total), "gastos", "u");
  expect(error).toBeNull();
  expect(data.map((r) => r.id)).toEqual(Array.from({ length: total }, (_, i) => i));
});

test("funciona si el servidor tiene un tope menor al pedido", async () => {
  const { data } = await fetchAllRows(fakeClient(1200, { cap: 500 }), "gastos", "u");
  expect(data).toHaveLength(1200);
});

test("con hasta 1000 filas hace una sola consulta", async () => {
  const client = fakeClient(1000);
  await fetchAllRows(client, "gastos", "u");
  expect(client.calls).toEqual([0]);
});

test("si falla una página no devuelve datos parciales", async () => {
  const { data, error } = await fetchAllRows(fakeClient(2500, { failFrom: 1000 }), "gastos", "u");
  expect(data).toBeNull();
  expect(error.message).toBe("red");
});
