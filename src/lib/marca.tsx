// La misma pesa del favicon, en JSX, para las imágenes que genera next/og:
// así el ícono de la pestaña, el de inicio del celular y la imagen al compartir coinciden.

export const VERDE = "#10b981";
export const FONDO = "#030712";

/** Propósito: dibujar la pesa de AlPeso a cualquier tamaño dentro de un ImageResponse. */
// cuadrado: iOS redondea las esquinas por su cuenta y pinta de negro lo transparente.
export function Pesa({ lado, cuadrado = false }: { lado: number; cuadrado?: boolean }) {
  return (
    <svg width={lado} height={lado} viewBox="0 0 64 64">
      <rect width="64" height="64" rx={cuadrado ? 0 : 14} fill={VERDE} />
      <circle cx="32" cy="19" r="8" fill="none" stroke={FONDO} strokeWidth="5" />
      <path d="M19 27h26l7 25c.6 2-.6 3-2.5 3h-35c-1.9 0-3.1-1-2.5-3z" fill={FONDO} />
    </svg>
  );
}
