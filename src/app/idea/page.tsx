import type { Metadata } from "next";
import Historia from "@/components/landing/Historia";

// Página de presentación. Vive en /idea y no en / a propósito: el vendedor
// abre el link y debe caer directo en la cuenta, sin pasar por una portada.

export const metadata: Metadata = {
  title: "AlPeso — Pesa. Cobra. Siente el pago.",
  description:
    "Cuenta rápida por peso para tianguis y recauderías: varios clientes a la vez, pilón bajo control y cobro con CoDi. El pago se avisa sin sonido.",
  alternates: { canonical: "/idea" },
};

/** Propósito: entrada de la ruta /idea; el contenido interactivo vive en un componente de cliente. */
export default function Idea() {
  return <Historia />;
}
