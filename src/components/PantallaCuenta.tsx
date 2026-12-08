"use client";

// Cuenta rápida (M2) con pilón (M3): varias cuentas abiertas, botones grandes
// de producto y un renglón en 2 toques (producto → cantidad).
// Aquí solo se arma la cuenta; el total que se cobra lo recalcula el servidor.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import EsperaDePago, { type CobroVista } from "@/components/EsperaDePago";
import {
  abrirCuenta,
  actualizarCuentas,
  cambiarCuenta,
  leerCuentas,
  leerCuentasServidor,
  quitarCuenta,
  suscribirCuentas,
  totalDeCuenta,
  type RenglonLocal,
} from "@/lib/almacenCuentas";
import { formatearGramos, importeCentavos, textoAGramos } from "@/lib/cuenta";
import { formatearCentavos } from "@/lib/dinero";

interface Producto {
  id: string;
  nombre: string;
  precio_kg_centavos: number;
}

// Las cantidades que más se piden en un puesto: cubren la mayoría de los
// renglones sin abrir el teclado.
const CANTIDADES_RAPIDAS = [
  { texto: "¼ kg", gramos: 250 },
  { texto: "½ kg", gramos: 500 },
  { texto: "¾ kg", gramos: 750 },
  { texto: "1 kg", gramos: 1000 },
  { texto: "1½ kg", gramos: 1500 },
  { texto: "2 kg", gramos: 2000 },
];

const PILONES = [50, 100, 200];

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

type Hoja =
  | { tipo: "agregar"; producto: Producto }
  | { tipo: "editar"; renglonId: string }
  | { tipo: "efectivo" }
  | null;

export default function PantallaCuenta() {
  const estado = useSyncExternalStore(suscribirCuentas, leerCuentas, leerCuentasServidor);
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [errorProductos, setErrorProductos] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [hoja, setHoja] = useState<Hoja>(null);
  const [pesoTexto, setPesoTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cobroInicial, setCobroInicial] = useState<CobroVista | null>(null);
  const [cobradoEfectivo, setCobradoEfectivo] = useState<number | null>(null);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);

  const activa = estado.cuentas.find((c) => c.id === estado.activaId) ?? estado.cuentas[0];
  const total = totalDeCuenta(activa);

  // Carga el catálogo. `intento` cambia al tocar "Reintentar".
  useEffect(() => {
    let vigente = true;
    fetch("/api/productos", { cache: "no-store" })
      .then(async (respuesta) => {
        const datos = await respuesta.json();
        if (!vigente) return;
        if (!respuesta.ok) throw new Error(datos.error);
        setProductos(datos.productos as Producto[]);
        setErrorProductos(null);
      })
      .catch(() => {
        if (vigente) setErrorProductos("No se pudo cargar la lista de productos.");
      });
    return () => {
      vigente = false;
    };
  }, [intento]);

  // Propósito: cerrar cualquier hoja y limpiar lo tecleado.
  function cerrarHoja() {
    setHoja(null);
    setPesoTexto("");
  }

  // Propósito: agregar un renglón a la cuenta activa. Nace sin pilón:
  // entregado = cobrado, y el pilón se suma después si el vendedor lo da.
  function agregarRenglon(producto: Producto, gramos: number) {
    const renglon: RenglonLocal = {
      id: crypto.randomUUID(),
      productoId: producto.id,
      nombre: producto.nombre,
      precioKgCentavos: producto.precio_kg_centavos,
      gramosCobrados: gramos,
      gramosEntregados: gramos,
    };
    cambiarCuenta(activa.id, (c) => ({ ...c, renglones: [...c.renglones, renglon] }));
    setError(null);
    cerrarHoja();
  }

  // Propósito: cambiar solo lo entregado de un renglón (el pilón). Lo cobrado no se toca.
  function ponerPilon(renglonId: string, pilonGramos: number) {
    cambiarCuenta(activa.id, (c) => ({
      ...c,
      renglones: c.renglones.map((r) =>
        r.id === renglonId ? { ...r, gramosEntregados: r.gramosCobrados + pilonGramos } : r,
      ),
    }));
  }

  // Propósito: quitar un renglón capturado por error.
  function quitarRenglon(renglonId: string) {
    cambiarCuenta(activa.id, (c) => ({ ...c, renglones: c.renglones.filter((r) => r.id !== renglonId) }));
    cerrarHoja();
  }

  // Propósito: mandar la cuenta al servidor para cobrarla. Se mandan producto
  // y gramos, nunca importes: el total lo decide el servidor.
  async function cobrar(formaPago: "codi" | "efectivo") {
    if (activa.renglones.length === 0 || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch("/api/cuentas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forma_pago: formaPago,
          etiqueta: activa.nombre,
          renglones: activa.renglones.map((r) => ({
            producto_id: r.productoId,
            gramos_cobrados: r.gramosCobrados,
            gramos_entregados: r.gramosEntregados,
          })),
        }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) {
        setError(datos.error ?? "No se pudo cobrar la cuenta.");
        return;
      }
      cerrarHoja();
      if (formaPago === "efectivo") {
        setCobradoEfectivo(datos.total_centavos as number);
        quitarCuenta(activa.id);
        return;
      }
      const cobro = datos.cobro as CobroVista;
      setCobroInicial(cobro);
      cambiarCuenta(activa.id, (c) => ({ ...c, cobroId: cobro.cobro_id }));
    } catch {
      setError("Sin conexión con el servidor. La cuenta sigue guardada en este celular.");
    } finally {
      setEnviando(false);
    }
  }

  if (cobradoEfectivo !== null) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-green-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">COBRADO EN EFECTIVO</p>
        <p className="text-7xl font-black tabular-nums">{formatearCentavos(cobradoEfectivo)}</p>
        <button onClick={() => setCobradoEfectivo(null)} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-green-700">
          Listo
        </button>
      </main>
    );
  }

  if (activa.cobroId) {
    return (
      <EsperaDePago
        key={activa.cobroId}
        cobroId={activa.cobroId}
        cobroInicial={cobroInicial}
        textoAlPagar="Listo"
        textoAlNoPagar="Volver a la cuenta"
        alTerminar={(resultado) => {
          // Pagada: la cuenta se cierra. No pagada: se conserva para cobrarla
          // de nuevo sin volver a capturar los productos.
          if (resultado === "pagada") quitarCuenta(activa.id);
          else cambiarCuenta(activa.id, (c) => ({ ...c, cobroId: null }));
          setCobroInicial(null);
        }}
      />
    );
  }

  const renglonEditado = hoja?.tipo === "editar" ? activa.renglones.find((r) => r.id === hoja.renglonId) : undefined;
  const gramosTecleados = textoAGramos(pesoTexto);

  return (
    <main className="mx-auto flex h-dvh w-full max-w-md flex-col">
      <header className="flex items-center gap-2 border-b border-gray-200 p-2">
        <div className="flex flex-1 gap-2 overflow-x-auto">
          {estado.cuentas.map((cuenta) => {
            const esActiva = cuenta.id === activa.id;
            return (
              <button
                key={cuenta.id}
                onClick={() => {
                  actualizarCuentas((actual) => ({ ...actual, activaId: cuenta.id }));
                  setConfirmarBorrado(false);
                  setError(null);
                }}
                aria-pressed={esActiva}
                className={`flex shrink-0 flex-col rounded-xl px-3 py-2 text-left ${
                  esActiva ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-800"
                }`}
              >
                <span className="text-sm font-semibold">{cuenta.nombre}</span>
                <span className="text-lg font-black tabular-nums">{formatearCentavos(totalDeCuenta(cuenta))}</span>
              </button>
            );
          })}
          <button
            onClick={() => {
              abrirCuenta();
              setConfirmarBorrado(false);
            }}
            aria-label="Abrir otra cuenta"
            className="shrink-0 rounded-xl border-2 border-dashed border-gray-400 px-4 text-3xl font-bold text-gray-600"
          >
            +
          </button>
        </div>
        <Link href="/ventas" className="shrink-0 rounded-xl bg-amber-100 px-3 py-3 text-sm font-bold text-amber-900">
          Ventas de hoy
        </Link>
      </header>

      <section className="min-h-0 flex-1 overflow-y-auto px-2" aria-label={`Renglones de ${activa.nombre}`}>
        {activa.renglones.length === 0 ? (
          <p className="p-6 text-center text-lg text-gray-500">
            Toca un producto y luego la cantidad.
            <br />
            Cada renglón son 2 toques.
          </p>
        ) : (
          <ul className="divide-y divide-gray-200">
            {activa.renglones.map((r) => {
              const pilon = r.gramosEntregados - r.gramosCobrados;
              return (
                <li key={r.id}>
                  <button
                    onClick={() => setHoja({ tipo: "editar", renglonId: r.id })}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left"
                  >
                    <span className="flex flex-col">
                      <span className="text-lg font-bold">{r.nombre}</span>
                      <span className="text-sm text-gray-600">
                        {formatearGramos(r.gramosCobrados)} × {formatearCentavos(r.precioKgCentavos)}/kg
                      </span>
                      {pilon > 0 && (
                        <span className="mt-1 w-fit rounded-full bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900">
                          + {formatearGramos(pilon)} de pilón
                        </span>
                      )}
                    </span>
                    <span className="text-xl font-black tabular-nums">
                      {formatearCentavos(importeCentavos(r.gramosCobrados, r.precioKgCentavos))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {(activa.renglones.length > 0 || estado.cuentas.length > 1) && (
          <div className="flex justify-end py-2">
            <button
              onClick={() => {
                // Dos toques para borrar: uno solo, con prisa, tiraría una cuenta entera.
                if (!confirmarBorrado) return setConfirmarBorrado(true);
                quitarCuenta(activa.id);
                setConfirmarBorrado(false);
              }}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${
                confirmarBorrado ? "bg-red-600 text-white" : "text-red-700"
              }`}
            >
              {confirmarBorrado ? `Sí, borrar ${activa.nombre}` : "Borrar cuenta"}
            </button>
          </div>
        )}
      </section>

      <section className="max-h-[42dvh] overflow-y-auto border-t border-gray-200 bg-gray-50 p-2" aria-label="Productos">
        {productos === null && !errorProductos && <p className="p-4 text-center text-gray-500">Cargando productos…</p>}
        {errorProductos && (
          <div className="flex flex-col items-center gap-2 p-4">
            <p className="text-center font-semibold text-red-700">{errorProductos}</p>
            <button onClick={() => setIntento((n) => n + 1)} className="rounded-xl bg-gray-900 px-4 py-2 font-bold text-white">
              Reintentar
            </button>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {productos?.map((producto) => (
            <button
              key={producto.id}
              onClick={() => {
                setPesoTexto("");
                setHoja({ tipo: "agregar", producto });
              }}
              className="flex h-16 flex-col items-center justify-center rounded-xl border border-gray-300 bg-white px-1 active:bg-green-100"
            >
              <span className="text-base leading-tight font-bold">{producto.nombre}</span>
              <span className="text-sm text-gray-600 tabular-nums">{formatearCentavos(producto.precio_kg_centavos)}</span>
            </button>
          ))}
        </div>
      </section>

      <footer className="flex flex-col gap-2 border-t border-gray-300 p-2">
        {error && <p className="text-center font-semibold text-red-700">{error}</p>}
        <div className="flex items-baseline justify-between px-1">
          <span className="text-lg font-semibold text-gray-600">Total {activa.nombre}</span>
          <span className="text-4xl font-black tabular-nums">{formatearCentavos(total)}</span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setHoja({ tipo: "efectivo" })}
            disabled={activa.renglones.length === 0 || enviando}
            className="rounded-2xl border-2 border-gray-400 px-4 py-4 text-lg font-bold text-gray-800 disabled:opacity-40"
          >
            Efectivo
          </button>
          <button
            onClick={() => cobrar("codi")}
            disabled={activa.renglones.length === 0 || enviando}
            className="flex-1 rounded-2xl bg-green-600 px-4 py-4 text-xl font-bold text-white disabled:opacity-40"
          >
            {enviando ? "Generando QR…" : "Cobrar con CoDi"}
          </button>
        </div>
      </footer>

      {hoja && (
        <div className="fixed inset-0 z-10 flex items-end bg-black/50" onClick={cerrarHoja}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-md flex-col gap-3 rounded-t-3xl bg-white p-4"
          >
            {hoja.tipo === "agregar" && (
              <>
                <div className="flex items-baseline justify-between">
                  <h2 className="text-2xl font-black">{hoja.producto.nombre}</h2>
                  <span className="text-lg text-gray-600">{formatearCentavos(hoja.producto.precio_kg_centavos)}/kg</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {CANTIDADES_RAPIDAS.map((cantidad) => (
                    <button
                      key={cantidad.gramos}
                      onClick={() => agregarRenglon(hoja.producto, cantidad.gramos)}
                      className="rounded-xl bg-green-600 py-4 text-xl font-black text-white"
                    >
                      {cantidad.texto}
                    </button>
                  ))}
                </div>
                <p className="rounded-xl bg-gray-100 p-3 text-center text-3xl font-black tabular-nums">
                  {pesoTexto === "" ? <span className="text-gray-400">Otro peso en kg</span> : `${pesoTexto} kg`}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {TECLAS.map((tecla) => (
                    <button
                      key={tecla}
                      aria-label={tecla === "⌫" ? "Borrar" : tecla}
                      onClick={() =>
                        setPesoTexto((actual) => {
                          if (tecla === "⌫") return actual.slice(0, -1);
                          const siguiente = actual + tecla;
                          // Solo se acepta lo que todavía puede ser un peso: 3 enteros y 3 decimales.
                          return /^\d{0,3}(\.\d{0,3})?$/.test(siguiente) ? siguiente : actual;
                        })
                      }
                      className="rounded-xl border border-gray-300 py-3 text-2xl font-bold active:bg-gray-200"
                    >
                      {tecla}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => gramosTecleados !== null && agregarRenglon(hoja.producto, gramosTecleados)}
                  disabled={gramosTecleados === null}
                  className="rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white disabled:opacity-40"
                >
                  {gramosTecleados === null
                    ? "Agregar"
                    : `Agregar ${formatearGramos(gramosTecleados)} · ${formatearCentavos(
                        importeCentavos(gramosTecleados, hoja.producto.precio_kg_centavos),
                      )}`}
                </button>
              </>
            )}

            {hoja.tipo === "editar" && renglonEditado && (
              <>
                <h2 className="text-2xl font-black">{renglonEditado.nombre}</h2>
                <dl className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-gray-100 p-3">
                    <dt className="text-sm font-semibold text-gray-600">Cobras</dt>
                    <dd className="text-2xl font-black">{formatearGramos(renglonEditado.gramosCobrados)}</dd>
                    <dd className="text-gray-600 tabular-nums">
                      {formatearCentavos(importeCentavos(renglonEditado.gramosCobrados, renglonEditado.precioKgCentavos))}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-amber-100 p-3">
                    <dt className="text-sm font-semibold text-amber-900">Entregas</dt>
                    <dd className="text-2xl font-black">{formatearGramos(renglonEditado.gramosEntregados)}</dd>
                    <dd className="text-amber-900 tabular-nums">
                      pilón {formatearGramos(renglonEditado.gramosEntregados - renglonEditado.gramosCobrados)} ·{" "}
                      {formatearCentavos(
                        importeCentavos(
                          renglonEditado.gramosEntregados - renglonEditado.gramosCobrados,
                          renglonEditado.precioKgCentavos,
                        ),
                      )}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm font-semibold text-gray-600">Pilón (se entrega, no se cobra)</p>
                <div className="grid grid-cols-4 gap-2">
                  {PILONES.map((gramos) => (
                    <button
                      key={gramos}
                      onClick={() =>
                        ponerPilon(
                          renglonEditado.id,
                          renglonEditado.gramosEntregados - renglonEditado.gramosCobrados + gramos,
                        )
                      }
                      className="rounded-xl bg-amber-500 py-4 text-lg font-black text-white"
                    >
                      +{gramos} g
                    </button>
                  ))}
                  <button
                    onClick={() => ponerPilon(renglonEditado.id, 0)}
                    className="rounded-xl border-2 border-gray-300 py-4 text-sm font-bold text-gray-700"
                  >
                    Sin pilón
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => quitarRenglon(renglonEditado.id)}
                    className="rounded-2xl border-2 border-red-600 px-4 py-4 text-lg font-bold text-red-700"
                  >
                    Quitar renglón
                  </button>
                  <button onClick={cerrarHoja} className="flex-1 rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white">
                    Listo
                  </button>
                </div>
              </>
            )}

            {hoja.tipo === "efectivo" && (
              <>
                <h2 className="text-2xl font-black">Cobrar en efectivo</h2>
                <p className="text-center text-6xl font-black tabular-nums">{formatearCentavos(total)}</p>
                <p className="text-center text-gray-600">
                  La cuenta se cierra sin QR y entra a las ventas de hoy.
                </p>
                {error && <p className="text-center font-semibold text-red-700">{error}</p>}
                <div className="flex gap-2">
                  <button onClick={cerrarHoja} className="rounded-2xl border-2 border-gray-400 px-4 py-4 text-lg font-bold text-gray-800">
                    Volver
                  </button>
                  <button
                    onClick={() => cobrar("efectivo")}
                    disabled={enviando}
                    className="flex-1 rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white disabled:opacity-40"
                  >
                    {enviando ? "Guardando…" : "Ya me pagaron"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
