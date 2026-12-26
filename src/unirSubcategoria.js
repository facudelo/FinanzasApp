// Pasa todo lo cargado en una subcategoría a otra y recién al final borra la primera.
// Si algo falla en el medio, la original sigue existiendo y se puede repetir.
export async function unirSubcategoria(client, userId, origen, destino) {
  if (origen.sub.id === destino.sub.id) throw new Error("Elegí una subcategoría distinta.");
  const hecho = ({ data, error, count }) => { if (error) throw new Error(error.message); return { data, count }; };
  const datos = {
    cat: destino.cat.id, sub: destino.sub.id, cat_label: destino.cat.label, sub_label: destino.sub.label,
    sub_icon: destino.sub.icon, cat_color: destino.cat.color, cat_icon: destino.cat.icon,
  };
  for (const tabla of ["gastos", "gastos_recurrentes"]) {
    hecho(await client.from(tabla).update(datos).eq("user_id", userId).eq("cat", origen.cat.id).eq("sub", origen.sub.id));
    const { count } = hecho(await client.from(tabla).select("id", { count: "exact", head: true }).eq("user_id", userId).eq("cat", origen.cat.id).eq("sub", origen.sub.id));
    if (count !== 0) throw new Error("quedaron gastos sin mover");
  }

  // Presupuestos: si los dos tenían límite en el mismo mes, se suman.
  const limites = async (x) => hecho(await client.from("presupuestos").select("*").eq("user_id", userId).eq("cat_id", x.cat.id).eq("sub_id", x.sub.id)).data;
  const [viejos, nuevos] = [await limites(origen), await limites(destino)];
  for (const v of viejos) {
    const fila = (consulta, x) => consulta.eq("user_id", userId).eq("year", v.year).eq("month", v.month).eq("cat_id", x.cat.id).eq("sub_id", x.sub.id);
    const n = nuevos.find((p) => p.year === v.year && p.month === v.month);
    if (!n) {
      hecho(await fila(client.from("presupuestos").update({ cat_id: destino.cat.id, sub_id: destino.sub.id }), origen));
      continue;
    }
    hecho(await fila(client.from("presupuestos").update({ monto: Number(n.monto) + Number(v.monto) }), destino));
    const borrado = await fila(client.from("presupuestos").delete(), origen);
    if (borrado.error) { // para no sumarlo dos veces al reintentar
      await fila(client.from("presupuestos").update({ monto: n.monto }), destino);
      hecho(borrado);
    }
  }
  hecho(await client.from("subcategorias").delete().eq("user_id", userId).eq("cat_id", origen.cat.id).eq("id", origen.sub.id));
  return datos;
}
