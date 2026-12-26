// api/webhook.js — Bot WhatsApp (Twilio + Gemini via OpenRouter)
// CAMBIOS vs versión anterior:
//   1. tc_at_time: obtiene el TC blue real al momento de guardar (ya no es null)
//   2. Confirmación antes de guardar: el bot pide "¿Confirmar? Respondé SI o NO"
//   3. Estado de sesión en Supabase para mantener el gasto pendiente entre mensajes

const { createClient } = require("@supabase/supabase-js");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;
const OR_KEY       = process.env.OR_KEY || process.env.OPENROUTER_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ─── Helpers básicos ──────────────────────────────────────────────────────────

function parseBody(raw) {
  const params = {};
  for (const part of raw.split("&")) {
    const [k, v] = part.split("=");
    if (k) params[decodeURIComponent(k)] = decodeURIComponent((v || "").replace(/\+/g, " "));
  }
  return params;
}

function twimlReply(msg) {
  const safe = msg.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${safe}</Message></Response>`;
}

function todayAR() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`;
}

function parseFecha(f) {
  if (!f || f === "null") return null;
  const p = f.split("/");
  if (p.length !== 3) return null;
  const day = parseInt(p[0]), month = parseInt(p[1]) - 1, year = parseInt(p[2]);
  if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
  return { day, month, year, fmt: f };
}

const MEDIOS = [
  { id:"efectivo",   label:"Efectivo" },
  { id:"visa",       label:"Visa Crédito" },
  { id:"mastercard", label:"Mastercard Crédito" },
  { id:"debito",     label:"Débito" },
  { id:"uala",       label:"Ualá" },
  { id:"mp_debito",  label:"MP Débito" },
  { id:"mp_credito", label:"MP Crédito" },
];

// ─── TC Blue al momento ───────────────────────────────────────────────────────
// Obtiene el TC blue de argentinadatos.com. Si falla, retorna null.
async function getTCBlueActual() {
  try {
    const r = await fetch("https://api.argentinadatos.com/v1/cotizaciones/dolares/blue");
    const j = await r.json();
    // El array viene ordenado, el último elemento es el más reciente
    if (Array.isArray(j) && j.length > 0) {
      const last = j[j.length - 1];
      const venta = last.venta || last.valor || null;
      if (venta) return parseFloat(venta);
    }
  } catch (e) {
    console.warn("[getTCBlue] Error:", e.message);
  }
  return null;
}

// Guarda el TC en la tabla histórica
async function guardarTCHistorico(tcValue) {
  if (!tcValue) return;
  const today = new Date().toISOString().slice(0, 10);
  await supabase.from("tc_historico").upsert(
    { fecha: today, tc_blue: tcValue },
    { onConflict: "fecha" }
  );
}

// ─── Supabase helpers ─────────────────────────────────────────────────────────

async function getUsuario(telefono) {
  const { data } = await supabase
    .from("bot_usuarios")
    .select("*")
    .eq("telefono", telefono)
    .eq("activo", true)
    .single();
  return data || null;
}

async function getCats(userId) {
  const { data: cats } = await supabase.from("categorias").select("*").eq("user_id", userId).order("sort_order");
  const { data: subs } = await supabase.from("subcategorias").select("*").eq("user_id", userId).order("sort_order");
  if (!cats?.length) return [];
  return cats.map(c => ({
    id: c.id,
    label: c.label,
    color: c.color,
    icon: c.icon,
    items: (subs || []).filter(s => s.cat_id === c.id).map(s => ({ id: s.id, label: s.label, icon: s.icon }))
  }));
}

// ─── Estado de confirmación pendiente ────────────────────────────────────────
// Guardamos el gasto parseado en Supabase mientras el usuario confirma.
// TTL: 10 minutos (si no responde, descarta).

async function getPendiente(userId) {
  const { data } = await supabase
    .from("bot_pendientes")
    .select("*")
    .eq("user_id", userId)
    .single();
  if (!data) return null;
  // Verificar TTL de 10 minutos
  const created = new Date(data.created_at);
  const ahora = new Date();
  if ((ahora - created) > 10 * 60 * 1000) {
    await supabase.from("bot_pendientes").delete().eq("user_id", userId);
    return null;
  }
  return data;
}

async function setPendiente(userId, parsed) {
  // Upsert: si ya había uno lo reemplaza
  await supabase.from("bot_pendientes").upsert(
    { user_id: userId, payload: JSON.stringify(parsed), created_at: new Date().toISOString() },
    { onConflict: "user_id" }
  );
}

async function deletePendiente(userId) {
  await supabase.from("bot_pendientes").delete().eq("user_id", userId);
}

// ─── Gemini via OpenRouter ────────────────────────────────────────────────────

async function callGemini(prompt) {
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${OR_KEY}`,
      "HTTP-Referer":  "https://finanzasapp.vercel.app",
      "X-Title":       "FinanzasApp-Bot",
    },
    body: JSON.stringify({
      model: "google/gemini-2.0-flash-001",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 600,
      temperature: 0.1,
    }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.choices?.[0]?.message?.content || "";
}

// ─── Intención y parseo ───────────────────────────────────────────────────────

async function detectIntent(msg) {
  const raw = await callGemini(
    `Determiná la intención de este mensaje de una app de finanzas argentina.\nMensaje: "${msg}"\n` +
    `Opciones: GASTO, INGRESO, RESUMEN, NUEVA_CAT, NUEVA_SUB, CONFIRMAR_SI, CONFIRMAR_NO, AYUDA, DESCONOCIDO\n` +
    `CONFIRMAR_SI = el usuario responde "si", "sí", "ok", "dale", "confirmar", "1" a una pregunta de confirmación.\n` +
    `CONFIRMAR_NO = el usuario responde "no", "cancelar", "nop", "2" a una pregunta de confirmación.\n` +
    `Respondé SOLO con JSON sin markdown: {"intencion":"GASTO","confianza":0.95}`
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

async function parsearGasto(msg, cats) {
  const catList = cats.map(c => `${c.id} (${c.label}): ${c.items.map(s => `${s.id} (${s.label})`).join(", ")}`).join("\n");
  const hoy = todayAR();
  const raw = await callGemini(
    `Sos asistente de finanzas de Argentina. Extraé los datos de este gasto.\n` +
    `Hoy es ${hoy}.\nCategorías:\n${catList}\n` +
    `Medios: ${MEDIOS.map(m => `${m.id} (${m.label})`).join(", ")}\n` +
    `Mensaje: "${msg}"\n` +
    `Respondé SOLO con JSON sin markdown:\n` +
    `{"monto":0,"descripcion":"","cat":"","cat_label":"","sub":"","sub_label":"","medio_pago":"efectivo","medio_label":"","fecha":"${hoy}","confianza":0.9,"nota":""}`
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

async function parsearIngreso(msg) {
  const hoy = todayAR();
  const raw = await callGemini(
    `Extraé datos de este ingreso. Hoy es ${hoy}.\n` +
    `Tipos: Sueldo ARS, Sueldo USD, Freelance, Ahorros Pesos, Ahorros USD, Broker, Vacaciones, Otros\n` +
    `Mensaje: "${msg}"\n` +
    `Respondé SOLO con JSON sin markdown: {"monto":0,"tipo":"Sueldo ARS","fecha":"${hoy}"}`
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

async function parsearNuevaCat(msg) {
  const raw = await callGemini(
    `El usuario quiere crear una categoría de gastos.\nMensaje: "${msg}"\n` +
    `Colores: #4E9EF5 azul, #34C88A verde, #F5A623 naranja, #E05C5C rojo, #A78BFA violeta\n` +
    `Respondé SOLO con JSON sin markdown: {"label":"","color":"#4E9EF5","icono":"pkg"}`
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

async function parsearNuevaSub(msg, cats) {
  const raw = await callGemini(
    `El usuario quiere crear una subcategoría.\nCategorías: ${cats.map(c => `${c.id} (${c.label})`).join(", ")}\n` +
    `Mensaje: "${msg}"\n` +
    `Respondé SOLO con JSON sin markdown: {"cat_id":"","cat_label":"","sub_label":"","icono":"pkg"}`
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

// ─── Guardado ─────────────────────────────────────────────────────────────────

async function guardarGasto(parsed, cats, userId) {
  const cat = cats.find(c => c.id === parsed.cat) || cats[0];
  const sub = cat?.items.find(s => s.id === parsed.sub) || cat?.items[0];
  const fp  = parseFecha(parsed.fecha);
  const now = new Date();

  // ✅ FIX: obtener TC blue real al momento de guardar
  const tcBlue = await getTCBlueActual();
  await guardarTCHistorico(tcBlue);

  const row = {
    user_id:     userId,
    year:        fp ? fp.year  : now.getFullYear(),
    month:       fp ? fp.month : now.getMonth(),
    cat:         cat?.id,
    sub:         sub?.id,
    monto:       parseFloat(parsed.monto),
    descripcion: parsed.descripcion || null,
    medio_pago:  parsed.medio_pago  || "efectivo",
    fecha:       fp ? fp.fmt : todayAR(),
    tc_at_time:  tcBlue,      // ✅ antes era null — ahora es el TC blue real
    cat_label:   cat?.label,
    sub_label:   sub?.label,
    sub_icon:    sub?.icon,
    cat_color:   cat?.color,
    cat_icon:    cat?.icon,
  };

  const { error } = await supabase.from("gastos").insert(row);
  if (error) throw new Error(error.message);
  return { cat, sub, fechaFmt: row.fecha, tcBlue };
}

async function guardarIngreso(parsed, userId) {
  const fp  = parseFecha(parsed.fecha);
  const now = new Date();

  // TC al momento también para ingresos
  const tcBlue = await getTCBlueActual();
  await guardarTCHistorico(tcBlue);

  const { error } = await supabase.from("ingresos").insert({
    user_id:    userId,
    year:       fp ? fp.year  : now.getFullYear(),
    month:      fp ? fp.month : now.getMonth(),
    tipo:       parsed.tipo || "Otros",
    monto:      parseFloat(parsed.monto),
    tc_at_time: tcBlue,
  });
  if (error) throw new Error(error.message);
}

// ─── Resumen ──────────────────────────────────────────────────────────────────

async function getResumen(userId) {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  const [{ data: gastos }, { data: ingresos }] = await Promise.all([
    supabase.from("gastos").select("*").eq("user_id", userId).eq("year", year).eq("month", month),
    supabase.from("ingresos").select("*").eq("user_id", userId).eq("year", year).eq("month", month),
  ]);
  const totG = (gastos  || []).reduce((s, x) => s + Number(x.monto), 0);
  const totI = (ingresos || []).reduce((s, x) => s + Number(x.monto), 0);
  const bal = totI - totG;
  const savRate = totI > 0 ? Math.round(((totI - totG) / totI) * 100) : 0;
  const byCat = {};
  (gastos || []).forEach(g => { byCat[g.cat_label || g.cat] = (byCat[g.cat_label || g.cat] || 0) + Number(g.monto); });
  const top3 = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const meses = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
  const fmt = n => `$${Math.round(n).toLocaleString("es-AR")}`;
  let txt = `Resumen ${meses[month]} ${year}\n\nIngresos: ${fmt(totI)}\nGastos: ${fmt(totG)}\nBalance: ${fmt(bal)}\nAhorro: ${savRate}%`;
  if (top3.length) { txt += `\n\nTop gastos:\n`; top3.forEach(([cat, val]) => { txt += `- ${cat}: ${fmt(val)}\n`; }); }
  txt += `\n${(gastos || []).length} transacciones registradas`;
  return txt;
}

// ─── Mensaje de ayuda ─────────────────────────────────────────────────────────

function msgAyuda(nombre) {
  return (
    `FinanzasApp Bot${nombre ? ` - Hola ${nombre}!` : ""}\n\n` +
    `Podés escribirme de forma natural:\n\n` +
    `Cargar gasto:\n"nafta 20000 visa"\n"supermercado 35000 debito ayer"\n"alquiler 280000 efectivo"\n\n` +
    `Registrar ingreso:\n"sueldo 500000"\n"freelance 150000 hoy"\n\n` +
    `Ver resumen:\n"resumen" o "balance"\n\n` +
    `Nueva categoria:\n"nueva cat: Mascota"\n\n` +
    `Nueva subcategoria:\n"nueva sub: Veterinario en Salud"\n\n` +
    `Todo se carga en tu app! El TC blue se registra automáticamente.`
  );
}

// ─── Handler principal ────────────────────────────────────────────────────────

module.exports = async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).end(); return; }

  let bodyRaw = "";
  await new Promise(resolve => { req.on("data", c => { bodyRaw += c; }); req.on("end", resolve); });

  const body    = parseBody(bodyRaw);
  const fromNum = (body.From || "").replace("whatsapp:", "");
  const msgIn   = (body.Body || "").trim();

  const usuario = await getUsuario(fromNum);
  if (!usuario) {
    res.setHeader("Content-Type", "text/xml");
    res.status(200).send(twimlReply("Tu numero no esta registrado. Pedile al administrador que te agregue."));
    return;
  }

  const userId = usuario.user_id;
  const nombre = usuario.nombre;
  if (!msgIn) {
    res.setHeader("Content-Type", "text/xml");
    res.status(200).send(twimlReply("No entendi. Manda 'ayuda' para ver los comandos."));
    return;
  }

  let reply = "";

  try {
    const cats = await getCats(userId);

    // ── Verificar si hay un gasto pendiente de confirmación ──────────────────
    const pendiente = await getPendiente(userId);

    if (pendiente) {
      // El usuario está respondiendo a una confirmación
      const { intencion } = await detectIntent(msgIn);

      if (intencion === "CONFIRMAR_SI") {
        const parsed = JSON.parse(pendiente.payload);
        const { cat, sub, fechaFmt, tcBlue } = await guardarGasto(parsed, cats, userId);
        await deletePendiente(userId);
        const tcStr = tcBlue ? ` · TC blue $${Math.round(tcBlue).toLocaleString("es-AR")}` : "";
        reply =
          `✅ Gasto guardado\n\n` +
          `-$${Math.round(parsed.monto).toLocaleString("es-AR")}\n` +
          `${parsed.descripcion || parsed.sub_label || "-"}\n` +
          `${cat?.label} > ${sub?.label || parsed.sub_label}\n` +
          `${parsed.medio_label || parsed.medio_pago}\n` +
          `${fechaFmt}${tcStr}`;
      } else if (intencion === "CONFIRMAR_NO") {
        await deletePendiente(userId);
        reply = "❌ Gasto cancelado. Podés volver a cargarlo cuando quieras.";
      } else {
        // El usuario mandó otra cosa mientras había una confirmación pendiente
        // Cancelamos el pendiente y procesamos el nuevo mensaje normalmente
        await deletePendiente(userId);
        // Continúa procesando como mensaje nuevo (fall-through al bloque de abajo)
        reply = await procesarMensaje(msgIn, cats, userId, nombre);
      }
    } else {
      reply = await procesarMensaje(msgIn, cats, userId, nombre);
    }

  } catch (err) {
    console.error("Bot error:", err);
    reply = `Error: ${err.message}\n\nIntentá de nuevo o manda 'ayuda'.`;
  }

  res.setHeader("Content-Type", "text/xml");
  res.status(200).send(twimlReply(reply));
};

// ─── Lógica de procesamiento de mensajes nuevos ───────────────────────────────

async function procesarMensaje(msgIn, cats, userId, nombre) {
  const { intencion } = await detectIntent(msgIn);

  if (intencion === "AYUDA" || intencion === "DESCONOCIDO") {
    return msgAyuda(nombre);
  }

  if (intencion === "RESUMEN") {
    return await getResumen(userId);
  }

  if (intencion === "GASTO") {
    const parsed = await parsearGasto(msgIn, cats);
    if (!parsed.monto || parsed.monto <= 0) {
      return "No pude detectar el monto. Intentá: nafta 20000 visa";
    }

    const cat = cats.find(c => c.id === parsed.cat) || cats[0];
    const sub = cat?.items.find(s => s.id === parsed.sub) || cat?.items[0];
    const conf = Math.round((parsed.confianza || 0.9) * 100);

    // ✅ Guardar como pendiente y pedir confirmación
    await setPendiente(userId, parsed);

    let msg =
      `Detecté este gasto:\n\n` +
      `💸 *$${Math.round(parsed.monto).toLocaleString("es-AR")}*\n` +
      `📂 ${cat?.label || "?"} > ${sub?.label || parsed.sub_label || "?"}\n` +
      `💳 ${parsed.medio_label || parsed.medio_pago}\n` +
      `📅 ${parsed.fecha}\n` +
      `🎯 Confianza: ${conf}%`;

    if (parsed.nota) msg += `\n📝 ${parsed.nota}`;
    if (conf < 80)   msg += `\n\n⚠️ Confianza baja — revisá los datos antes de confirmar.`;

    msg += `\n\n¿Confirmo? Respondé *SI* o *NO*`;
    return msg;
  }

  if (intencion === "INGRESO") {
    const parsed = await parsearIngreso(msgIn);
    if (!parsed.monto || parsed.monto <= 0) {
      return "No pude detectar el monto. Intentá: sueldo 500000";
    }
    await guardarIngreso(parsed, userId);
    return (
      `✅ Ingreso registrado\n\n` +
      `+$${Math.round(parsed.monto).toLocaleString("es-AR")}\n` +
      `${parsed.tipo}\n${parsed.fecha}`
    );
  }

  if (intencion === "NUEVA_CAT") {
    const parsed = await parsearNuevaCat(msgIn);
    if (!parsed.label?.trim()) {
      return "No pude detectar el nombre. Intentá: nueva cat: Mascota";
    }
    const { error } = await supabase.from("categorias").insert({
      id: "cat-" + Date.now(),
      user_id:    userId,
      label:      parsed.label.trim(),
      color:      parsed.color  || "#94A3B8",
      icon:       parsed.icono  || "pkg",
      sort_order: 99,
    });
    if (error) throw new Error(error.message);
    return `✅ Categoría creada: ${parsed.label}`;
  }

  if (intencion === "NUEVA_SUB") {
    const parsed = await parsearNuevaSub(msgIn, cats);
    if (!parsed.sub_label?.trim() || !parsed.cat_id) {
      return "No pude entender. Intentá: nueva sub: Veterinario en Salud";
    }
    const { error } = await supabase.from("subcategorias").insert({
      id:         "sub-" + Date.now(),
      user_id:    userId,
      cat_id:     parsed.cat_id,
      label:      parsed.sub_label.trim(),
      icon:       parsed.icono || "pkg",
      sort_order: 99,
    });
    if (error) throw new Error(error.message);
    return `✅ Subcategoría creada: ${parsed.sub_label} en ${parsed.cat_label}`;
  }

  return msgAyuda(nombre);
}
