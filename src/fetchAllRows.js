// Supabase devuelve un máximo de filas por consulta (1000 por defecto).
// Pide todas las páginas; si una falla devuelve error y no datos parciales.
export async function fetchAllRows(client, table, userId, pageSize = 1000, orden = ["created_at", "id"]) {
  const rows = [];
  while (true) {
    let consulta = client
      .from(table)
      .select("*", { count: "exact" })
      .eq("user_id", userId);
    for (const columna of orden) consulta = consulta.order(columna);
    const { data, error, count } = await consulta.range(rows.length, rows.length + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (!data.length || rows.length >= count) return { data: rows, error: null };
  }
}
