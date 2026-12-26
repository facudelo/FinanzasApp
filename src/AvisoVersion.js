import { useEffect, useState } from "react";

const PROGRAMA = /static\/js\/main\.\w+\.js/;
export function hayOtraVersion(html, actual) {
  const nueva = html.match(PROGRAMA)?.[0], abierta = actual.match(PROGRAMA)?.[0];
  return !!nueva && !!abierta && nueva !== abierta;
}

// Si la pestaña quedó abierta desde antes de una actualización, avisa al volver a ella.
export default function AvisoVersion({ C }) {
  const [hay, setHay] = useState(false);
  useEffect(() => {
    const actual = [...document.scripts].map((s) => s.src).find((s) => PROGRAMA.test(s)) || "";
    const revisar = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/", { cache: "no-store" });
        if (r.ok && hayOtraVersion(await r.text(), actual)) setHay(true);
      } catch {}
    };
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    const reloj = setInterval(revisar, 15 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", revisar); window.removeEventListener("focus", revisar); clearInterval(reloj); };
  }, []);
  if (!hay) return null;
  return (
    <div role="status" style={{ background: C.boton, color: "#fff", padding: "9px 14px", display: "flex", justifyContent: "center", alignItems: "center", gap: 12, fontSize: 13 }}>
      Hay una versión nueva de la app.
      <button type="button" onClick={() => window.location.reload()} style={{ background: "#fff", color: "#1D4ED8", border: "none", borderRadius: 7, padding: "5px 12px", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Actualizar</button>
    </div>
  );
}
