import type { Metadata } from "next";
import CrearTienda from "@/components/tienda/CrearTienda";

export const metadata: Metadata = { title: "Crea tu tienda — AlPeso" };

/** Propósito: ruta /crear, el alta de tienda con IA. */
export default function Crear() {
  return <CrearTienda />;
}
