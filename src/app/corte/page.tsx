import type { Metadata } from "next";
import CorteCaja from "@/components/tienda/CorteCaja";

export const metadata: Metadata = { title: "Corte de caja — AlPeso" };

/** Propósito: ruta /corte, cierre de caja con efectivo y CoDi separados. */
export default function PaginaCorte() {
  return <CorteCaja />;
}
