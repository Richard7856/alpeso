import type { Metadata } from "next";
import Asistente from "@/components/tienda/Asistente";

export const metadata: Metadata = { title: "Asistente — AlPeso" };

/** Propósito: ruta /asistente, el vendedor le pregunta o le pide cambios al agente. */
export default function PaginaAsistente() {
  return <Asistente />;
}
