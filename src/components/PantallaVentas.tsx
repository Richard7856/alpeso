"use client";

// Ventas de hoy (M3): cuánto se vendió y cuánto pilón se regaló, en kilos y en pesos.
// Todo viene calculado del servidor; aquí solo se muestra.

import { encabezadosTienda, leerTienda, leerTiendaServidor, suscribirTienda } from "@/lib/tiendaActiva";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import ListaVentas from "@/components/tienda/ListaVentas";
import { formatearGramos } from "@/lib/cuenta";
import { formatearCentavos } from "@/lib/dinero";
import { formatearCantidad, type Unidad } from "@/lib/producto";

interface Resumen {
  cuentas: number;
  total_centavos: number;
  efectivo_centavos: number;
  codi_centavos: number;
  // Devoluciones hechas hoy (salieron en efectivo). Falta en respuestas viejas.
  devoluciones_centavos?: number;
  gramos_cobrados: number;
  pilon_gramos: number;
  // Piezas aparte: sumarlas con gramos no tendría sentido. Faltan en respuestas viejas.
  piezas_cobradas?: number;
  pilon_piezas?: number;
  pilon_valor_centavos: number;
  por_producto: Array<{
    nombre: string;
    unidad?: Unidad;
    gramos_cobrados: number;
    pilon_gramos: number;
    importe_centavos: number;
    pilon_valor_centavos: number;
  }>;
}

// Propósito: "3.4 kg y 4 pz", sin mostrar "0 g" cuando solo se vendieron piezas.
function cantidadesJuntas(gramos: number, piezas = 0): string {
  if (piezas > 0 && gramos === 0) return `${piezas} pz`;
  return piezas > 0 ? `${formatearGramos(gramos)} y ${piezas} pz` : formatearGramos(gramos);
}

export default function PantallaVentas() {
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);

  // Pide el resumen al entrar y cada vez que se toca "Actualizar".
  useEffect(() => {
    let vigente = true;
    fetch(`/api/ventas/hoy?tienda=${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (respuesta) => {
        const datos = await respuesta.json();
        if (!vigente) return;
        if (!respuesta.ok) throw new Error(datos.error);
        setResumen(datos as Resumen);
        setError(null);
      })
      .catch(() => {
        if (vigente) setError("No se pudo cargar el resumen. Revisa tu internet.");
      });
    return () => {
      vigente = false;
    };
  }, [vuelta, tienda]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-black">Ventas de hoy</h1>
        <button onClick={() => setVuelta((n) => n + 1)} className="rounded-xl bg-gray-100 px-3 py-2 font-bold text-gray-800">
          Actualizar
        </button>
      </header>

      {error && <p className="font-semibold text-red-700">{error}</p>}
      {!resumen && !error && <p className="text-gray-500">Cargando…</p>}

      {resumen && (
        <>
          <section className="rounded-2xl bg-green-600 p-4 text-white">
            <p className="text-lg font-semibold">Vendido</p>
            <p className="text-5xl font-black tabular-nums">{formatearCentavos(resumen.total_centavos)}</p>
            <p className="mt-1">
              {resumen.cuentas} {resumen.cuentas === 1 ? "cuenta" : "cuentas"} ·{" "}
              {cantidadesJuntas(resumen.gramos_cobrados, resumen.piezas_cobradas)} cobrados
            </p>
          </section>

          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="font-semibold text-gray-600">CoDi (sin comisión)</p>
              <p className="text-2xl font-black tabular-nums">{formatearCentavos(resumen.codi_centavos)}</p>
            </div>
            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="font-semibold text-gray-600">Efectivo</p>
              <p className="text-2xl font-black tabular-nums">{formatearCentavos(resumen.efectivo_centavos)}</p>
            </div>
          </section>

          {!!resumen.devoluciones_centavos && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-lg font-bold text-red-800">
              Devoluciones: −{formatearCentavos(resumen.devoluciones_centavos)} (salieron en efectivo)
            </p>
          )}

          <section className="rounded-2xl bg-amber-100 p-4 text-amber-950">
            <p className="text-lg font-semibold">Pilón regalado</p>
            <p className="text-5xl font-black">
              {cantidadesJuntas(resumen.pilon_gramos, resumen.pilon_piezas)}
            </p>
            <p className="mt-1 text-lg">
              Vale <strong className="tabular-nums">{formatearCentavos(resumen.pilon_valor_centavos)}</strong> a precio de venta
            </p>
          </section>

          {resumen.por_producto.length > 0 && (
            <section>
              <h2 className="mb-2 text-xl font-black">Por producto</h2>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-300 text-sm text-gray-600">
                    <th className="py-2 font-semibold">Producto</th>
                    <th className="py-2 text-right font-semibold">Vendido</th>
                    <th className="py-2 text-right font-semibold">Pilón</th>
                  </tr>
                </thead>
                <tbody>
                  {resumen.por_producto.map((p) => (
                    <tr key={`${p.nombre}-${p.unidad ?? "kg"}`} className="border-b border-gray-200">
                      <td className="py-2 font-bold">{p.nombre}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatearCentavos(p.importe_centavos)}
                        <span className="block text-sm text-gray-600">{formatearCantidad(p.gramos_cobrados, p.unidad)}</span>
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {p.pilon_gramos > 0 ? formatearCentavos(p.pilon_valor_centavos) : "—"}
                        {p.pilon_gramos > 0 && (
                          <span className="block text-sm text-gray-600">{formatearCantidad(p.pilon_gramos, p.unidad)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <ListaVentas tienda={tienda} vuelta={vuelta} alDevolver={() => setVuelta((n) => n + 1)} />
        </>
      )}

      <nav className="mt-auto flex flex-col gap-2 pt-4">
        <Link href="/" className="rounded-2xl bg-gray-900 py-4 text-center text-xl font-bold text-white">
          Volver a las cuentas
        </Link>
        <Link href="/corte" className="rounded-2xl border-2 border-gray-900 py-3 text-center text-lg font-bold">
          Hacer corte de caja
        </Link>
        <Link href="/cobro" className="py-2 text-center font-semibold text-gray-600 underline">
          Cobrar un monto libre
        </Link>
      </nav>
    </main>
  );
}
