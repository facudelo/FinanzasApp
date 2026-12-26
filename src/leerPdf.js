// Lee un PDF en el navegador y devuelve sus líneas. El archivo no sale de la computadora.
import { agruparEnLineas } from "./resumenTarjeta";

export async function leerLineasPdf(file) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await tarea.promise;
    const lineas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const contenido = await (await doc.getPage(p)).getTextContent();
      lineas.push(...agruparEnLineas(contenido.items));
    }
    return lineas;
  } catch (e) {
    if (e?.name === "PasswordException") throw new Error("El PDF tiene contraseña. Guardalo sin clave y volvé a intentar.");
    throw e;
  } finally {
    tarea.destroy();
  }
}
