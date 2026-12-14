// La llave del dueño viaja en un encabezado y no en la URL: las URLs quedan en
// historiales y en los logs de Vercel; los encabezados no se registran.
export const ENCABEZADO_LLAVE = "x-alpeso-llave";

/** Propósito: leer la llave del dueño de la petición, si la trae. */
export function llaveDe(request: Request): string | null {
  const llave = request.headers.get(ENCABEZADO_LLAVE);
  return llave && llave.length <= 100 ? llave : null;
}
