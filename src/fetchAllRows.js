// Supabase devuelve un máximo de filas por consulta (1000 por defecto).
// Pide todas las páginas; si una falla devuelve error y no datos parciales.
export async function fetchAllRows(client, table, userId, pageSize = 1000) {
  const rows = [];
  while (true) {
    const { data, error, count } = await client
      .from(table)
      .select("*", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at")
      .order("id")
      .range(rows.length, rows.length + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (!data.length || rows.length >= count) return { data: rows, error: null };
  }
}
