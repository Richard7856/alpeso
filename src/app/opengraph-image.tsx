import { ImageResponse } from "next/og";
import { FONDO, Pesa, VERDE } from "@/lib/marca";

// Es la tarjeta que aparece al pegar el link en WhatsApp o redes; sin ella el link
// se ve vacío y se pierde la primera impresión con el jurado y con los vendedores.
export const alt = "AlPeso: cobro por peso con CoDi, sin comisión";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Propósito: imagen de vista previa al compartir cualquier link de AlPeso. */
export default function ImagenCompartir() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: FONDO, color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <Pesa lado={140} />
          <div style={{ fontSize: 120, fontWeight: 900, letterSpacing: -4 }}>AlPeso</div>
        </div>
        <div style={{ marginTop: 50, fontSize: 60, fontWeight: 800, color: VERDE }}>Pesa. Cobra. Siente el pago.</div>
        <div style={{ marginTop: 24, fontSize: 36, color: "#9ca3af" }}>Cobro por peso con CoDi, sin comisión. Para tianguis y recauderías.</div>
      </div>
    ),
    size,
  );
}
