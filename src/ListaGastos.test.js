import { separarDescripcion, masNuevosPrimero } from "./ListaGastos";
import { hayOtraVersion } from "./AvisoVersion";

test("separa el nombre del dato de la compra", () => {
  expect(separarDescripcion("NETFLIX.COM (USD 9.99) (compra 15/11/26)")).toEqual({ nombre: "NETFLIX.COM (USD 9.99)", origen: "compra del 15/11/26" });
  expect(separarDescripcion("SELLOS (resumen 10/12/26)")).toEqual({ nombre: "SELLOS", origen: "cargo del resumen" });
  expect(separarDescripcion("Cena (cumple)")).toEqual({ nombre: "Cena (cumple)", origen: "" });
  expect(separarDescripcion(null)).toEqual({ nombre: "", origen: "" });
});

test("ordena por fecha aunque el día tenga una cifra", () => {
  expect(["9/12/2026", "10/12/2026", "28/2/2026", null].map((fecha) => ({ fecha })).sort(masNuevosPrimero).map((g) => g.fecha)).toEqual(["10/12/2026", "9/12/2026", "28/2/2026", null]);
});

test("detecta una versión nueva solo si cambió el programa", () => {
  const pagina = (h) => `<script defer="defer" src="/static/js/main.${h}.js"></script>`;
  expect(hayOtraVersion(pagina("abc123"), "https://x/static/js/main.def456.js")).toBe(true);
  expect(hayOtraVersion(pagina("abc123"), "https://x/static/js/main.abc123.js")).toBe(false);
  expect(hayOtraVersion("<h1>Iniciar sesión</h1>", "https://x/static/js/main.abc123.js")).toBe(false);
  expect(hayOtraVersion(pagina("abc123"), "http://localhost/static/js/bundle.js")).toBe(false);
});
