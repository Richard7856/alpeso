"use client";

// Estado del registro CoDi de la CLABE, como una línea de tiempo de 3 pasos.
// El trámite tarda días (Banxico): mostrar en qué paso va evita que el
// vendedor piense que la app se trabó.

export type EstadoCodiTienda = "sin_cuenta" | "PENDING" | "PROCESSING" | "ACTIVE" | "ERROR";

export interface TiendaVista {
  id: string;
  nombre: string;
  color: string;
  es_demo: boolean;
  titular: string | null;
  clabe_ultimos4: string | null;
  codi_estado: EstadoCodiTienda;
  codi_error: string | null;
}

const PASOS = ["CLABE registrada", "En trámite con Banxico", "Listo para cobrar"];

/** Propósito: cuántos pasos de la línea de tiempo ya se cumplieron. */
function pasosHechos(estado: EstadoCodiTienda): number {
  if (estado === "ACTIVE") return 3;
  if (estado === "PROCESSING") return 2;
  if (estado === "PENDING") return 1;
  return 0;
}

/** Propósito: mostrar dónde va el registro CoDi y qué puede hacer el vendedor mientras. */
export default function EstadoCodi({ tienda }: { tienda: TiendaVista }) {
  const hechos = pasosHechos(tienda.codi_estado);
  return (
    <section className="rounded-3xl border border-gray-200 p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-black">Cobro con CoDi</h2>
        {tienda.clabe_ultimos4 && (
          <span className="text-sm text-gray-500 tabular-nums">CLABE ••••{tienda.clabe_ultimos4}</span>
        )}
      </div>

      <ol className="mt-4 flex gap-2">
        {PASOS.map((paso, i) => {
          const hecho = i < hechos;
          const actual = i === hechos && tienda.codi_estado !== "sin_cuenta" && tienda.codi_estado !== "ERROR";
          return (
            <li key={paso} className="flex-1">
              <div
                className={`h-2 rounded-full ${hecho ? "bg-emerald-500" : actual ? "animate-pulse bg-amber-400" : "bg-gray-200"}`}
              />
              <p className={`mt-2 text-xs font-bold ${hecho ? "text-emerald-700" : "text-gray-500"}`}>{paso}</p>
            </li>
          );
        })}
      </ol>

      <p className="mt-4 text-sm text-gray-700">
        {tienda.codi_estado === "ACTIVE" && "Tu CLABE ya recibe pagos CoDi. Cada cobro llega directo a tu cuenta."}
        {(tienda.codi_estado === "PENDING" || tienda.codi_estado === "PROCESSING") &&
          "Banxico tarda hasta 5 días hábiles en activarla. Mientras, puedes vender y cobrar en efectivo; te avisamos aquí cuando quede lista."}
        {tienda.codi_estado === "sin_cuenta" && "Liga tu CLABE para que tus clientes te paguen con CoDi."}
        {tienda.codi_estado === "ERROR" &&
          `Banxico no pudo registrar la CLABE${tienda.codi_error ? `: ${tienda.codi_error}` : "."} Revisa los datos y vuelve a ligarla.`}
      </p>
    </section>
  );
}
