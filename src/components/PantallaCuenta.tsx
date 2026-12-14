"use client";

// Cuenta rápida (M2) con pilón (M3): varias cuentas abiertas, botones grandes
// de producto y un renglón en 2 toques (producto → cantidad).
// Aquí solo se arma la cuenta; el total que se cobra lo recalcula el servidor.

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import AvisoDePago from "@/components/AvisoDePago";
import HojaDictado from "@/components/HojaDictado";
import EsperaDePago, { AdvertenciaPagoDoble, type CobroVista } from "@/components/EsperaDePago";
import { puedeVibrar, type TipoAviso } from "@/lib/aviso";
import { useBascula } from "@/lib/useBascula";
import { usePantallaEncendida } from "@/lib/usePantallaEncendida";
import { useVigilanteDeCobros, type CobroConocido } from "@/lib/useVigilanteDeCobros";
import {
  abrirCuenta,
  actualizarCuentas,
  atenderOtraCuenta,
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
import { avisoExistencia, formatearCantidad, sufijoUnidad, type ProductoVenta } from "@/lib/producto";
import {
  COLORES,
  encabezadosTienda,
  leerTienda,
  leerTiendaServidor,
  suscribirTienda,
  TIENDA_DEMO,
} from "@/lib/tiendaActiva";

type Producto = ProductoVenta;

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

// Por pieza: cuántas se piden casi siempre, y el pilón es de una o dos piezas.
const PIEZAS_RAPIDAS = [1, 2, 3, 4, 5, 6];
const PILONES_PIEZA = [1, 2];
const TECLAS_PIEZA = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

type Hoja =
  | { tipo: "agregar"; producto: Producto }
  | { tipo: "editar"; renglonId: string }
  | { tipo: "efectivo" }
  | { tipo: "push" }
  | { tipo: "dictado" }
  | null;

// Propósito: saber si un cobro ya tiene resultado final (pagado, vencido,
// cancelado o desconocido para el servidor) y por lo tanto ya no hay que vigilarlo.
function yaTermino(cobro: CobroConocido | undefined): boolean {
  if (!cobro) return false;
  return cobro === "no_existe" || (cobro.estado !== "esperando_pago" && cobro.estado !== "creando");
}

export default function PantallaCuenta() {
  const estado = useSyncExternalStore(suscribirCuentas, leerCuentas, leerCuentasServidor);
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [errorProductos, setErrorProductos] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [hoja, setHoja] = useState<Hoja>(null);
  // Celular del cliente para CoDi push; vive aquí para no perderlo si falla el envío.
  const [celular, setCelular] = useState("");
  const [pesoTexto, setPesoTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo último que el servidor dijo de cada cobro, por id. De aquí salen los
  // avisos: nunca se guarda "pagado" por separado, se lee de esta respuesta.
  const [cobros, setCobros] = useState<Record<string, CobroConocido>>({});
  const [cobradoEfectivo, setCobradoEfectivo] = useState<number | null>(null);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const [prueba, setPrueba] = useState<TipoAviso | null>(null);
  const bascula = useBascula();
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  // Estado CoDi de la tienda propia (la demo siempre puede cobrar). Mientras
  // Banxico no active la CLABE, el botón de CoDi queda apagado y se cobra en efectivo.
  const [codiEstado, setCodiEstado] = useState<{ tiendaId: string; estado: string } | null>(null);
  const codiListo = tienda.id === TIENDA_DEMO || (codiEstado?.tiendaId === tienda.id && codiEstado.estado === "ACTIVE");
  const tema = COLORES[tienda.color];

  const activa = estado.cuentas.find((c) => c.id === estado.activaId) ?? estado.cuentas[0];
  const total = totalDeCuenta(activa);

  // Cuentas con QR pendiente que no están en pantalla ("Seguir atendiendo").
  // La cuenta activa no entra: su QR está a la vista y EsperaDePago ya pregunta por ella.
  const enSegundoPlano = estado.cuentas.filter((c) => c.id !== activa.id && c.cobroId);
  // La primera que ya tiene resultado es el aviso que interrumpe; las demás
  // esperan su turno (si dos pagos llegan juntos, se muestran uno tras otro).
  const cuentaResuelta = enSegundoPlano.find((c) => yaTermino(cobros[c.cobroId!]));
  const llaveVigilados = enSegundoPlano
    .filter((c) => !yaTermino(cobros[c.cobroId!]))
    .map((c) => c.cobroId)
    .join(",");

  const alSaber = useCallback((cobroId: string, cobro: CobroConocido) => {
    setCobros((actual) => ({ ...actual, [cobroId]: cobro }));
  }, []);
  useVigilanteDeCobros(llaveVigilados, alSaber);
  usePantallaEncendida(llaveVigilados !== "");

  // Carga el catálogo. `intento` cambia al tocar "Reintentar".
  useEffect(() => {
    let vigente = true;
    fetch(`/api/productos?tienda=${tienda.id}`, { cache: "no-store" })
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
  }, [intento, tienda.id]);

  // Pregunta si la CLABE de la tienda ya puede cobrar con CoDi.
  useEffect(() => {
    if (tienda.id === TIENDA_DEMO) return;
    let vigente = true;
    fetch(`/api/tiendas/${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (r) => {
        const datos = await r.json();
        if (vigente && r.ok) setCodiEstado({ tiendaId: tienda.id, estado: datos.tienda.codi_estado as string });
      })
      .catch(() => {
        // Sin conexión el botón sigue apagado; el servidor rechazaría el cobro de todos modos.
      });
    return () => {
      vigente = false;
    };
  }, [tienda]);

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
      unidad: producto.unidad ?? "kg",
    };
    cambiarCuenta(activa.id, (c) => ({ ...c, renglones: [...c.renglones, renglon] }));
    setError(null);
    cerrarHoja();
  }

  // Propósito: meter de una vez los renglones que el vendedor aprobó del dictado.
  function agregarDictados(dictados: { producto: Producto; gramos: number }[]) {
    const nuevos: RenglonLocal[] = dictados.map(({ producto, gramos }) => ({
      id: crypto.randomUUID(),
      productoId: producto.id,
      nombre: producto.nombre,
      precioKgCentavos: producto.precio_kg_centavos,
      gramosCobrados: gramos,
      gramosEntregados: gramos,
      unidad: producto.unidad ?? "kg",
    }));
    cambiarCuenta(activa.id, (c) => ({ ...c, renglones: [...c.renglones, ...nuevos] }));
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
  // celularPush: si viene, el cobro CoDi llega como notificación al celular del cliente (sin QR).
  async function cobrar(formaPago: "codi" | "efectivo", celularPush?: string) {
    if (activa.renglones.length === 0 || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch("/api/cuentas", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify({
          tienda_id: tienda.id,
          forma_pago: formaPago,
          ...(celularPush ? { celular: celularPush } : {}),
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
      setCelular("");
      setCobros((actual) => ({ ...actual, [cobro.cobro_id]: cobro }));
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

  // Aviso que interrumpe: se pagó (o venció) el QR de una cuenta que no está
  // en pantalla. Va antes que todo lo demás porque es lo que el vendedor no puede perderse.
  if (cuentaResuelta) {
    const conocido = cobros[cuentaResuelta.cobroId!];
    const cobro = conocido === "no_existe" ? null : conocido;
    const pagada = cobro?.estado === "pagada";
    // Pagada: la cuenta se cierra. No pagada: se conserva y se abre, para
    // cobrarla de nuevo sin volver a capturar los productos.
    const cerrar = () => {
      if (pagada) return quitarCuenta(cuentaResuelta.id);
      actualizarCuentas((actual) => ({
        activaId: cuentaResuelta.id,
        cuentas: actual.cuentas.map((c) => (c.id === cuentaResuelta.id ? { ...c, cobroId: null } : c)),
      }));
    };
    return (
      <AvisoDePago
        key={cuentaResuelta.cobroId}
        tipo={pagada ? "pagado" : "no_pagado"}
        titulo={pagada ? "PAGADO" : cobro ? "NO SE PAGÓ" : "COBRO NO ENCONTRADO"}
        nombre={cuentaResuelta.nombre}
        montoCentavos={cobro?.monto_centavos}
        detalle={
          pagada
            ? undefined
            : cobro
              ? "El QR venció sin recibir el pago."
              : "Este cobro ya no existe en el servidor. No se recibió ningún pago."
        }
        textoBoton={pagada ? "Listo" : "Ver la cuenta"}
        alCerrar={cerrar}
      >
        {pagada && cobro.pagos > 1 && <AdvertenciaPagoDoble pagos={cobro.pagos} />}
      </AvisoDePago>
    );
  }

  // "Probar aviso": el vendedor aprende los dos patrones y comprueba, antes
  // de vender, que su teléfono sí vibra.
  if (prueba) {
    const pagado = prueba === "pagado";
    return (
      <AvisoDePago
        key={prueba}
        tipo={prueba}
        titulo={pagado ? "PRUEBA: PAGADO" : "PRUEBA: NO SE PAGÓ"}
        nombre="Cliente de prueba"
        detalle={
          pagado
            ? "Así se ve y se siente cuando te pagan: tres golpes cortos."
            : "Así se ve y se siente cuando el QR vence sin pago: un golpe largo."
        }
        textoBoton={pagado ? "Ahora el de no pagado" : "Cerrar prueba"}
        alCerrar={() => setPrueba(pagado ? "no_pagado" : null)}
      >
        {!puedeVibrar() && (
          <p className="rounded-xl bg-white p-4 text-lg font-bold text-red-700">
            Este teléfono o navegador no vibra. El aviso será solo esta pantalla.
          </p>
        )}
      </AvisoDePago>
    );
  }

  if (activa.cobroId) {
    const conocido = cobros[activa.cobroId];
    return (
      <EsperaDePago
        key={activa.cobroId}
        cobroId={activa.cobroId}
        cobroInicial={conocido && conocido !== "no_existe" ? conocido : null}
        nombre={activa.nombre}
        textoAlPagar="Listo"
        textoAlNoPagar="Volver a la cuenta"
        alSeguirAtendiendo={atenderOtraCuenta}
        alTerminar={(resultado) => {
          // Pagada: la cuenta se cierra. No pagada: se conserva para cobrarla
          // de nuevo sin volver a capturar los productos.
          if (resultado === "pagada") quitarCuenta(activa.id);
          else cambiarCuenta(activa.id, (c) => ({ ...c, cobroId: null }));
        }}
      />
    );
  }

  const renglonEditado = hoja?.tipo === "editar" ? activa.renglones.find((r) => r.id === hoja.renglonId) : undefined;
  // Por pieza se teclean piezas enteras (máx. 999) y se guardan en milésimas, como los gramos.
  const esPieza = hoja?.tipo === "agregar" && hoja.producto.unidad === "pieza";
  const gramosTecleados = esPieza
    ? /^\d{1,3}$/.test(pesoTexto) && Number(pesoTexto) > 0
      ? Number(pesoTexto) * 1000
      : null
    : textoAGramos(pesoTexto);

  return (
    <main className="mx-auto flex h-dvh w-full max-w-md flex-col">
      <div className={`flex items-center justify-between gap-2 px-3 py-1.5 text-white ${tema.fuerte}`}>
        <Link href="/mi-tienda" className="truncate text-sm font-black">
          {tienda.nombre} ›
        </Link>
        {/* Se desliza de lado si no cabe: en 360 px de ancho son cinco botones. */}
        <nav className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-bold">
          <Link href="/asistente" className="rounded-full bg-white px-2.5 py-0.5 text-gray-900">
            ✨ Asistente
          </Link>
          <Link href="/pedidos" className="rounded-full bg-white/20 px-2.5 py-0.5">
            Pedidos
          </Link>
          <Link href="/catalogo" className="rounded-full bg-white/20 px-2.5 py-0.5">
            Catálogo
          </Link>
          <Link href="/corte" className="rounded-full bg-white/20 px-2.5 py-0.5">
            Corte
          </Link>
          {tienda.id === TIENDA_DEMO && (
            <Link href="/crear" className="rounded-full bg-white/20 px-2.5 py-0.5">
              Crea tu tienda
            </Link>
          )}
        </nav>
      </div>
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
                {cuenta.cobroId && (
                  <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-amber-950">Esperando pago</span>
                )}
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
                        {formatearCantidad(r.gramosCobrados, r.unidad)} × {formatearCentavos(r.precioKgCentavos)}
                        {sufijoUnidad(r.unidad)}
                      </span>
                      {pilon > 0 && (
                        <span className="mt-1 w-fit rounded-full bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900">
                          + {formatearCantidad(pilon, r.unidad)} de pilón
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
        <div className="flex flex-wrap items-center justify-between gap-1 py-2">
          <button
            onClick={() => setHoja({ tipo: "dictado" })}
            disabled={!productos}
            className="rounded-lg bg-gray-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            Dictar cuenta
          </button>
          <button onClick={() => setPrueba("pagado")} className="rounded-lg px-3 py-2 text-sm font-bold text-gray-600 underline">
            Probar aviso
          </button>
          <button
            onClick={bascula.estado === "conectada" ? bascula.desconectar : bascula.conectar}
            disabled={bascula.estado === "conectando"}
            className={`rounded-lg px-3 py-2 text-sm font-bold ${
              bascula.estado === "conectada" ? "bg-green-100 text-green-800" : "text-gray-600 underline"
            }`}
          >
            {bascula.estado === "conectada"
              ? "Quitar báscula"
              : bascula.estado === "conectando"
                ? "Conectando…"
                : "Conectar báscula"}
          </button>
          {(activa.renglones.length > 0 || estado.cuentas.length > 1) && (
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
          )}
        </div>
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
          {productos?.map((producto) => {
            const aviso = avisoExistencia(producto);
            return (
              <button
                key={producto.id}
                onClick={() => {
                  setPesoTexto("");
                  setHoja({ tipo: "agregar", producto });
                }}
                className={`relative flex h-16 flex-col items-center justify-center rounded-xl border bg-white px-1 active:bg-green-100 ${
                  aviso === "agotado" ? "border-red-400" : aviso === "se_acaba" ? "border-amber-400" : "border-gray-300"
                }`}
              >
                <span className="text-base leading-tight font-bold">{producto.nombre}</span>
                <span className="text-sm text-gray-600 tabular-nums">
                  {formatearCentavos(producto.precio_kg_centavos)}
                  {producto.unidad === "pieza" && <span className="text-xs">/pz</span>}
                </span>
                {/* Avisa sin bloquear: si el vendedor tiene la mercancía, vende aunque el sistema diga 0. */}
                {aviso && (
                  <span
                    className={`absolute -top-1.5 right-1 rounded-full px-1.5 text-[10px] font-black ${
                      aviso === "agotado" ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"
                    }`}
                  >
                    {aviso === "agotado" ? "Agotado" : "Se acaba"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <footer className="flex flex-col gap-2 border-t border-gray-300 p-2">
        {error && <p className="text-center font-semibold text-red-700">{error}</p>}
        {bascula.error && <p className="text-center text-sm font-semibold text-red-700">{bascula.error}</p>}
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
            disabled={activa.renglones.length === 0 || enviando || !codiListo}
            className="flex-1 rounded-2xl bg-green-600 px-4 py-4 text-xl font-bold text-white disabled:opacity-40"
          >
            {enviando ? "Generando QR…" : codiListo ? "Cobrar con CoDi" : "CoDi en trámite"}
          </button>
          {codiListo && (
            <button
              onClick={() => setHoja({ tipo: "push" })}
              disabled={activa.renglones.length === 0 || enviando}
              aria-label="Cobrar con CoDi al celular del cliente"
              className="rounded-2xl border-2 border-green-600 px-3 py-2 text-sm font-black leading-tight text-green-700 disabled:opacity-40"
            >
              📲<span className="block">A su cel</span>
            </button>
          )}
        </div>
        {!codiListo && (
          <Link href="/mi-tienda" className="text-center text-sm text-gray-600">
            Tu CLABE aún no está activa en CoDi. Mientras, cobra en efectivo. <span className="font-bold underline">Ver estado</span>
          </Link>
        )}
      </footer>

      {hoja && (
        <div className="fixed inset-0 z-10 flex items-end bg-black/50" onClick={cerrarHoja}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-white p-4"
          >
            {hoja.tipo === "agregar" && (
              <>
                <div className="flex items-baseline justify-between">
                  <h2 className="text-2xl font-black">{hoja.producto.nombre}</h2>
                  <span className="text-lg text-gray-600">
                    {formatearCentavos(hoja.producto.precio_kg_centavos)}
                    {sufijoUnidad(hoja.producto.unidad)}
                  </span>
                </div>
                {hoja.producto.existencia !== null && hoja.producto.existencia !== undefined && (
                  <p
                    className={`-mt-2 text-sm font-semibold ${
                      avisoExistencia(hoja.producto) ? "text-red-700" : "text-gray-500"
                    }`}
                  >
                    {hoja.producto.existencia > 0
                      ? `Quedan ${formatearCantidad(hoja.producto.existencia, hoja.producto.unidad)}`
                      : "Agotado según tu inventario"}
                  </p>
                )}
                {bascula.estado === "conectada" && !esPieza && (
                  // El peso entra solo, pero se agrega con un toque: sin él se
                  // metería un renglón mientras la báscula todavía se mueve.
                  <button
                    onClick={() => bascula.gramos && agregarRenglon(hoja.producto, bascula.gramos)}
                    disabled={!bascula.gramos}
                    className="flex items-center justify-between rounded-2xl bg-blue-700 px-4 py-4 text-left text-white disabled:opacity-50"
                  >
                    <span className="flex flex-col">
                      <span className="text-sm font-semibold">En la báscula</span>
                      <span className="text-3xl font-black tabular-nums">
                        {bascula.gramos === null ? "Esperando peso…" : formatearGramos(bascula.gramos)}
                      </span>
                    </span>
                    {!!bascula.gramos && (
                      <span className="text-right text-lg font-bold">
                        Usar este peso
                        <span className="block tabular-nums">
                          {formatearCentavos(importeCentavos(bascula.gramos, hoja.producto.precio_kg_centavos))}
                        </span>
                      </span>
                    )}
                  </button>
                )}
                <div className="grid grid-cols-3 gap-2">
                  {(esPieza
                    ? PIEZAS_RAPIDAS.map((n) => ({ texto: `${n} pz`, gramos: n * 1000 }))
                    : CANTIDADES_RAPIDAS
                  ).map((cantidad) => (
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
                  {pesoTexto === "" ? (
                    <span className="text-gray-400">{esPieza ? "Otra cantidad de piezas" : "Otro peso en kg"}</span>
                  ) : (
                    `${pesoTexto} ${esPieza ? "pz" : "kg"}`
                  )}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(esPieza ? TECLAS_PIEZA : TECLAS).map((tecla, i) =>
                    tecla === "" ? (
                      <span key={`vacia-${i}`} />
                    ) : (
                      <button
                        key={tecla}
                        aria-label={tecla === "⌫" ? "Borrar" : tecla}
                        onClick={() =>
                          setPesoTexto((actual) => {
                            if (tecla === "⌫") return actual.slice(0, -1);
                            const siguiente = actual + tecla;
                            // Solo se acepta lo que todavía puede ser una cantidad:
                            // peso con 3 enteros y 3 decimales, o hasta 999 piezas enteras.
                            const patron = esPieza ? /^\d{0,3}$/ : /^\d{0,3}(\.\d{0,3})?$/;
                            return patron.test(siguiente) ? siguiente : actual;
                          })
                        }
                        className="rounded-xl border border-gray-300 py-3 text-2xl font-bold active:bg-gray-200"
                      >
                        {tecla}
                      </button>
                    ),
                  )}
                </div>
                <button
                  onClick={() => gramosTecleados !== null && agregarRenglon(hoja.producto, gramosTecleados)}
                  disabled={gramosTecleados === null}
                  className="rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white disabled:opacity-40"
                >
                  {gramosTecleados === null
                    ? "Agregar"
                    : `Agregar ${formatearCantidad(gramosTecleados, hoja.producto.unidad)} · ${formatearCentavos(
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
                    <dd className="text-2xl font-black">{formatearCantidad(renglonEditado.gramosCobrados, renglonEditado.unidad)}</dd>
                    <dd className="text-gray-600 tabular-nums">
                      {formatearCentavos(importeCentavos(renglonEditado.gramosCobrados, renglonEditado.precioKgCentavos))}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-amber-100 p-3">
                    <dt className="text-sm font-semibold text-amber-900">Entregas</dt>
                    <dd className="text-2xl font-black">
                      {formatearCantidad(renglonEditado.gramosEntregados, renglonEditado.unidad)}
                    </dd>
                    <dd className="text-amber-900 tabular-nums">
                      pilón{" "}
                      {formatearCantidad(
                        renglonEditado.gramosEntregados - renglonEditado.gramosCobrados,
                        renglonEditado.unidad,
                      )}{" "}
                      ·{" "}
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
                  {(renglonEditado.unidad === "pieza" ? PILONES_PIEZA.map((n) => n * 1000) : PILONES).map((gramos) => (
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
                      +{formatearCantidad(gramos, renglonEditado.unidad)}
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

            {hoja.tipo === "dictado" && (
              <HojaDictado productos={productos ?? []} alAgregar={agregarDictados} alCerrar={cerrarHoja} />
            )}

            {hoja.tipo === "push" && (
              <>
                <h2 className="text-2xl font-black">Cobrar al celular del cliente</h2>
                <p className="text-center text-6xl font-black tabular-nums">{formatearCentavos(total)}</p>
                <p className="text-center text-gray-600">
                  Le llega una notificación de su banco (CoDi) y paga con un toque, sin escanear nada.
                </p>
                <input
                  value={celular}
                  onChange={(e) => setCelular(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10 dígitos"
                  aria-label="Celular del cliente"
                  className="rounded-2xl border-2 border-gray-300 px-4 py-4 text-center text-3xl font-black tracking-widest tabular-nums"
                />
                {error && <p className="text-center font-semibold text-red-700">{error}</p>}
                <div className="flex gap-2">
                  <button onClick={cerrarHoja} className="rounded-2xl border-2 border-gray-400 px-4 py-4 text-lg font-bold text-gray-800">
                    Volver
                  </button>
                  <button
                    onClick={() => cobrar("codi", celular)}
                    disabled={enviando || celular.length !== 10}
                    className="flex-1 rounded-2xl bg-green-600 py-4 text-xl font-bold text-white disabled:opacity-40"
                  >
                    {enviando ? "Enviando…" : "Mandar cobro"}
                  </button>
                </div>
                <p className="text-center text-xs text-gray-500">Su banco debe tener su celular registrado en CoDi.</p>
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
