"use client";

// "Mi tienda": estado de CoDi, ligar o cambiar CLABE, link de respaldo y
// cambiar de tienda. También recibe el link de respaldo (#t=<id>.<llave>)
// para abrir la tienda en otro celular.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  COLORES,
  encabezadosTienda,
  leerTienda,
  leerTiendaServidor,
  linkDeRespaldo,
  suscribirTienda,
  TIENDA_DEMO,
  usarTienda,
  type ColorTienda,
} from "@/lib/tiendaActiva";
import EstadoCodi, { type TiendaVista } from "./EstadoCodi";
import FormularioClabe from "./FormularioClabe";

/** Propósito: panel del dueño de la tienda. */
export default function MiTienda() {
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  const [vista, setVista] = useState<TiendaVista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cambiarClabe, setCambiarClabe] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [vuelta, setVuelta] = useState(0);

  // Link de respaldo: la llave viene después del "#", así nunca llegó al servidor.
  // Se guarda en este celular y se borra de la barra de direcciones.
  useEffect(() => {
    const m = /^#t=([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,100})$/.exec(window.location.hash);
    if (!m) return;
    usarTienda({ id: m[1], llave: m[2], nombre: "Mi tienda", color: "emerald" });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // Lee la tienda del servidor (y de paso actualiza el estado CoDi con Pey).
  useEffect(() => {
    if (tienda.id === TIENDA_DEMO) return;
    let vigente = true;
    fetch(`/api/tiendas/${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (r) => {
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        const v = datos.tienda as TiendaVista;
        setVista(v);
        setError(null);
        // El nombre y color reales vienen del servidor (importante al recuperar con el link).
        if (v.nombre !== tienda.nombre || v.color !== tienda.color) {
          usarTienda({ ...tienda, nombre: v.nombre, color: v.color as ColorTienda });
        }
      })
      .catch((e: unknown) => {
        if (vigente) setError(e instanceof Error && e.message ? e.message : "No se pudo leer tu tienda.");
      });
    return () => {
      vigente = false;
    };
  }, [tienda, vuelta]);

  // Mientras la CLABE está en trámite, se vuelve a leer cada 10 s para que el cambio a
  // "activa" se vea sin recargar. El servidor solo consulta a Pey cada 30 s como máximo.
  const enTramite = vista?.codi_estado === "PENDING" || vista?.codi_estado === "PROCESSING";
  useEffect(() => {
    if (!enTramite) return;
    const reloj = setInterval(() => setVuelta((v) => v + 1), 10_000);
    return () => clearInterval(reloj);
  }, [enTramite]);

  const tema = COLORES[tienda.color];
  const esDemo = tienda.id === TIENDA_DEMO;

  // Propósito: copiar el link que abre esta tienda en otro celular.
  async function copiar() {
    try {
      await navigator.clipboard.writeText(linkDeRespaldo(tienda));
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm font-bold text-gray-500">
          ← Vender
        </Link>
        <span className="text-xs font-bold uppercase tracking-widest text-gray-400">Mi tienda</span>
      </header>

      <div className={`rounded-3xl ${tema.fuerte} p-6 text-white`}>
        <p className="text-sm font-bold uppercase tracking-widest opacity-80">{esDemo ? "Estás usando" : "Tu tienda"}</p>
        <h1 className="mt-1 text-4xl font-black">{tienda.nombre}</h1>
      </div>

      {esDemo ? (
        <section className="rounded-3xl border border-gray-200 p-5">
          <p className="text-gray-700">
            La tienda demo sirve para probar AlPeso: sus cobros llegan a la cuenta del equipo de AlPeso. Crea la tuya para
            cobrar a tu propia CLABE.
          </p>
          <Link href="/crear" className="mt-4 block rounded-2xl bg-gray-900 py-4 text-center text-lg font-black text-white">
            ✨ Crear mi tienda
          </Link>
        </section>
      ) : (
        <>
          {error && <p className="font-semibold text-red-700">{error}</p>}
          {vista && <EstadoCodi tienda={vista} />}
          {vista && (vista.codi_estado === "PENDING" || vista.codi_estado === "PROCESSING") && (
            <button onClick={() => setVuelta((v) => v + 1)} className="font-bold text-gray-500">
              Revisar de nuevo
            </button>
          )}
          {vista && (vista.codi_estado === "sin_cuenta" || vista.codi_estado === "ERROR" || cambiarClabe) && (
            <section className="rounded-3xl border border-gray-200 p-5">
              <h2 className="mb-4 text-lg font-black">{vista.clabe_ultimos4 ? "Cambiar CLABE" : "Ligar mi CLABE"}</h2>
              <FormularioClabe
                tienda={tienda}
                alLigar={(v) => {
                  setVista(v);
                  setCambiarClabe(false);
                }}
              />
            </section>
          )}
          {vista?.clabe_ultimos4 && !cambiarClabe && vista.codi_estado !== "ERROR" && (
            <button onClick={() => setCambiarClabe(true)} className="font-bold text-gray-500">
              Cambiar CLABE
            </button>
          )}
          <section className="rounded-3xl bg-gray-100 p-5">
            <h2 className="font-black">Link de respaldo</h2>
            <p className="mt-1 text-sm text-gray-600">
              Ábrelo en otro celular para usar tu tienda ahí. No lo compartas: quien lo tenga puede cambiar tu CLABE.
            </p>
            <button onClick={copiar} className="mt-3 w-full rounded-2xl bg-white py-3 font-bold">
              {copiado ? "✓ Copiado" : "Copiar link de respaldo"}
            </button>
          </section>
        </>
      )}

      <nav className="grid grid-cols-2 gap-2">
        <Link href="/catalogo" className="rounded-2xl bg-gray-900 py-4 text-center font-black text-white">
          Catálogo e inventario
        </Link>
        <Link href="/corte" className="rounded-2xl bg-gray-900 py-4 text-center font-black text-white">
          Corte de caja
        </Link>
      </nav>

      <div className="mt-auto flex flex-col gap-2 pt-4 text-center">
        {!esDemo && (
          <Link href="/crear" className="font-bold text-gray-500">
            Crear otra tienda
          </Link>
        )}
        {!esDemo && (
          <button onClick={() => usarTienda(null)} className="font-bold text-gray-500">
            Usar la tienda demo
          </button>
        )}
      </div>
    </main>
  );
}
