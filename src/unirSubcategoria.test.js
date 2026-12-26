import { unirSubcategoria } from "./unirSubcategoria";

// Base simulada: aplica de verdad los filtros, cambios y borrados.
function base(tablas, falla = () => false) {
  return { from: (t) => {
    const filtros = []; let accion = "select", cambios, opciones = {};
    const q = {
      select: (_, o = {}) => { opciones = o; return q; },
      update: (c) => { accion = "update"; cambios = c; return q; },
      delete: () => { accion = "delete"; return q; },
      eq: (c, v) => { filtros.push((f) => f[c] === v); return q; },
      then: (ok) => {
        if (falla(t, accion)) return ok({ data: null, error: { message: "sin conexión" } });
        const filas = tablas[t].filter((f) => filtros.every((x) => x(f)));
        if (accion === "update") filas.forEach((f) => Object.assign(f, cambios));
        if (accion === "delete") tablas[t] = tablas[t].filter((f) => !filas.includes(f));
        return ok({ data: opciones.head ? null : filas.map((f) => ({ ...f })), count: filas.length, error: null });
      },
    };
    return q;
  } };
}
const hogar = { id: "h", label: "Hogar", color: "#1", icon: "home" }, personales = { id: "p", label: "Personales", color: "#2", icon: "smile" };
const origen = { cat: hogar, sub: { id: "l1", label: "Limpieza", icon: "pkg" } }, destino = { cat: personales, sub: { id: "l2", label: "Limpieza", icon: "zap" } };
const nueva = () => {
  const g = (id, cat, sub, user_id = "u") => ({ id, user_id, cat, sub, monto: 10 });
  const p = (month, cat_id, sub_id, monto) => ({ user_id: "u", year: 2026, month, cat_id, sub_id, monto });
  return {
    gastos: [g(1, "h", "l1"), g(2, "p", "l2"), g(3, "h", "luz"), g(4, "h", "l1", "otro")],
    gastos_recurrentes: [g(1, "h", "l1")],
    presupuestos: [p(10, "h", "l1", 100), p(11, "h", "l1", 100), p(11, "p", "l2", 50), p(11, "h", "", 999)],
    subcategorias: [{ user_id: "u", cat_id: "h", id: "l1" }, { user_id: "u", cat_id: "p", id: "l2" }],
  };
};

test("mueve gastos, recurrentes y presupuestos, y borra solo la original", async () => {
  const t = nueva();
  await unirSubcategoria(base(t), "u", origen, destino);
  expect(t.gastos.map((x) => [x.cat, x.sub, x.monto])).toEqual([["p", "l2", 10], ["p", "l2", 10], ["h", "luz", 10], ["h", "l1", 10]]);
  expect(t.gastos[0].cat_label).toBe("Personales");
  expect(t.gastos_recurrentes[0].sub).toBe("l2");
  expect(t.presupuestos.map((x) => [x.month, x.cat_id, x.sub_id, x.monto])).toEqual([[10, "p", "l2", 100], [11, "p", "l2", 150], [11, "h", "", 999]]);
  expect(t.subcategorias.map((x) => x.id)).toEqual(["l2"]);
});

test("si algo falla, no borra la subcategoría y se puede reintentar sin duplicar", async () => {
  for (const [tabla, accion] of [["gastos", "update"], ["gastos", "select"], ["gastos_recurrentes", "update"], ["presupuestos", "delete"], ["subcategorias", "delete"]]) {
    const t = nueva();
    await expect(unirSubcategoria(base(t, (a, b) => a === tabla && b === accion), "u", origen, destino)).rejects.toThrow("sin conexión");
    expect(t.subcategorias).toHaveLength(2);
    await unirSubcategoria(base(t), "u", origen, destino);
    expect(t.presupuestos.find((x) => x.month === 11 && x.sub_id === "l2").monto).toBe(150);
    expect(t.gastos).toHaveLength(4);
  }
});

test("no se puede unir con ella misma", async () => {
  const t = nueva();
  await expect(unirSubcategoria(base(t), "u", origen, origen)).rejects.toThrow("distinta");
  expect(t.subcategorias).toHaveLength(2);
});
