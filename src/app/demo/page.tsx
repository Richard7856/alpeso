import type { Metadata } from "next";
import Demo from "@/components/landing/Demo";

export const metadata: Metadata = {
  title: "Demo de AlPeso — un día en el puesto en 90 s",
  description: "Simulación con datos de ejemplo: cuenta rápida, pilón, CoDi, aviso sin sonido, pedidos por voz y asistente con IA.",
};

/** Propósito: ruta /demo, la demo guiada y simulada para presentar AlPeso sin depender de la red. */
export default function PaginaDemo() {
  return <Demo />;
}
