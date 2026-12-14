import type { Metadata } from "next";
import Catalogo from "@/components/tienda/Catalogo";

export const metadata: Metadata = { title: "Catálogo — AlPeso" };

/** Propósito: ruta /catalogo, productos e inventario de la tienda. */
export default function PaginaCatalogo() {
  return <Catalogo />;
}
