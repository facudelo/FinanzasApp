import { fetchAllRows } from "./fetchAllRows";

// Todas las tablas con datos del usuario. La clave es el nombre de la hoja en el Excel.
const POR_ID = ["id"];
const TABLAS = {
  Gastos: ["gastos"],
  Ingresos: ["ingresos"],
  Inversiones: ["inversiones"],
  "Saldos de inversión": ["inv_saldos", POR_ID],
  Activos: ["inv_activos", POR_ID],
  Presupuestos: ["presupuestos", ["year", "month", "cat_id", "sub_id"]],
  "Gastos recurrentes": ["gastos_recurrentes", POR_ID],
  Categorías: ["categorias", POR_ID],
  Subcategorías: ["subcategorias", POR_ID],
  "Medios de pago": ["medios_pago_custom", POR_ID],
  "Tipos de ingreso": ["tipos_ingreso_custom", POR_ID],
};

// Devuelve una hoja por tabla. Si una falla, lanza error: una copia incompleta es peor que ninguna.
export async function armarCopia(client, userId) {
  return Promise.all(Object.entries(TABLAS).map(async ([nombre, [tabla, orden]]) => {
    const { data, error } = await fetchAllRows(client, tabla, userId, 1000, orden);
    if (error) throw new Error(`no se pudo leer ${nombre} (${error.message})`);
    const columnas = [...new Set(data.flatMap((f) => Object.keys(f)))].filter((c) => c !== "user_id");
    const celda = (v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v ?? "");
    return { nombre, cantidad: data.length, filas: [columnas, ...data.map((f) => columnas.map((c) => celda(f[c])))] };
  }));
}
