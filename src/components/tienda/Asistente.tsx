"use client";

// "Pregúntale a AlPeso": el vendedor habla o escribe y el asistente contesta
// con los datos de su tienda. Los cambios llegan como propuestas: se guardan
// solo cuando el vendedor toca Confirmar, por las mismas rutas del catálogo.

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import ChatAgente, { type Mensaje } from "@/components/ChatAgente";
import { COLORES, encabezadosTienda, leerTienda, leerTiendaServidor, suscribirTienda } from "@/lib/tiendaActiva";

type Propuesta =
  | { tipo: "producto"; resumen: string; producto: Record<string, unknown> }
  | { tipo: "llegada"; resumen: string; producto_id: string; cantidad: number };

type EstadoPropuesta = "pendiente" | "guardando" | "hecha" | "descartada" | { error: string };

const SUGERENCIAS = [
  "¿Cuánto vendí hoy?",
  "¿Qué se me está acabando?",
  "¿Cuánto pilón regalé?",
  "Llegaron 20 kilos de jitomate",
  "¿Cómo cobro con CoDi?",
];

/** Propósito: pantalla del asistente del vendedor. */
export default function Asistente() {
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  const tema = COLORES[tienda.color];
  // Propuestas por índice del mensaje del agente que las trajo.
  const [propuestas, setPropuestas] = useState<Record<number, Propuesta[]>>({});
  const [estados, setEstados] = useState<Record<string, EstadoPropuesta>>({});

  // Propósito: mandar la conversación al servidor y guardar las propuestas de la respuesta.
  async function enviar(historial: Mensaje[]): Promise<string> {
    const r = await fetch("/api/agente", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
      body: JSON.stringify({ tienda_id: tienda.id, historial }),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.error ?? "El asistente no respondió.");
    if (Array.isArray(datos.propuestas) && datos.propuestas.length) {
      // La respuesta quedará en la posición historial.length.
      setPropuestas((p) => ({ ...p, [historial.length]: datos.propuestas }));
    }
    return String(datos.respuesta ?? "");
  }

  // Propósito: guardar una propuesta confirmada con la ruta normal del catálogo.
  async function confirmar(clave: string, p: Propuesta) {
    setEstados((e) => ({ ...e, [clave]: "guardando" }));
    const [ruta, cuerpo] =
      p.tipo === "producto"
        ? ["/api/catalogo", { tienda_id: tienda.id, producto: p.producto }]
        : ["/api/catalogo/existencia", { tienda_id: tienda.id, producto_id: p.producto_id, cantidad: p.cantidad }];
    try {
      const r = await fetch(ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify(cuerpo),
      });
      const datos = await r.json().catch(() => ({}));
      setEstados((e) => ({ ...e, [clave]: r.ok ? "hecha" : { error: datos.error ?? "No se pudo guardar." } }));
    } catch {
      setEstados((e) => ({ ...e, [clave]: { error: "Sin conexión. Intenta otra vez." } }));
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 bg-white px-4 pt-4 text-gray-900">
      <div className="flex items-center justify-between">
        <Link href="/" className="font-bold text-gray-700">← Vender</Link>
        <span className="text-sm font-bold tracking-widest text-gray-500">ASISTENTE</span>
      </div>
      <section className={`rounded-2xl ${tema.fuerte} px-5 py-4 text-white`}>
        <p className="text-sm font-semibold opacity-90">{tienda.nombre}</p>
        <h1 className="text-3xl font-black leading-tight">Pregúntale a AlPeso</h1>
        <p className="mt-1 text-base opacity-90">Ventas, inventario, precios y cómo usar la app. Tú confirmas cualquier cambio.</p>
      </section>

      <ChatAgente
        claseFuerte={tema.fuerte}
        saludo="¡Hola! ¿Qué necesitas? Puedo decirte cuánto llevas vendido, qué se está acabando, o agregar productos y mercancía por ti."
        sugerencias={SUGERENCIAS}
        enviar={enviar}
        despues={(indice) =>
          propuestas[indice]?.map((p, j) => {
            const clave = `${indice}-${j}`;
            const estado = estados[clave] ?? "pendiente";
            return (
              <div key={clave} className="w-[85%] rounded-2xl border-2 border-gray-200 p-3">
                <p className="font-bold">{p.resumen}</p>
                {estado === "hecha" ? (
                  <p className="mt-2 font-bold text-emerald-700">✓ Guardado</p>
                ) : estado === "descartada" ? (
                  <p className="mt-2 text-gray-500">Descartado</p>
                ) : (
                  <>
                    {typeof estado === "object" && <p className="mt-2 font-semibold text-red-700">{estado.error}</p>}
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => void confirmar(clave, p)}
                        disabled={estado === "guardando"}
                        className={`flex-1 rounded-xl ${tema.fuerte} py-3 font-black text-white disabled:opacity-50`}
                      >
                        {estado === "guardando" ? "Guardando…" : "Confirmar"}
                      </button>
                      <button onClick={() => setEstados((e) => ({ ...e, [clave]: "descartada" }))} className="rounded-xl px-4 font-bold text-gray-600">
                        No
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        }
      />
    </main>
  );
}
