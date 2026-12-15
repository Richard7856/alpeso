import { ImageResponse } from "next/og";
import { Pesa } from "@/lib/marca";

// iOS no acepta SVG para "Agregar a inicio": necesita un PNG de 180 px.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Propósito: ícono para la pantalla de inicio del celular. */
export default function AppleIcon() {
  return new ImageResponse(<Pesa lado={180} cuadrado />, size);
}
