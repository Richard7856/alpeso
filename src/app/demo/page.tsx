import type { Metadata } from "next";
import Demo from "@/components/landing/Demo";

export const metadata: Metadata = {
  title: "Demo de AlPeso — en 2 minutos",
  description: "Simulación con datos de ejemplo: para quién es AlPeso, qué ya funciona y qué viene. Cobro por peso con pilón, CoDi vía Pey, tienda en línea por voz.",
};

/** Propósito: ruta /demo, la demo guiada y simulada para presentar AlPeso sin depender de la red. */
export default function PaginaDemo() {
  return <Demo />;
}
