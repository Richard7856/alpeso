import type { Metadata } from "next";
import MiTienda from "@/components/tienda/MiTienda";

export const metadata: Metadata = { title: "Mi tienda — AlPeso" };

/** Propósito: ruta /mi-tienda, panel del dueño y destino del link de respaldo. */
export default function PaginaMiTienda() {
  return <MiTienda />;
}
