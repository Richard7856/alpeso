"use client";

// Catálogo del dueño: agregar y cambiar productos (por kilo o por pieza),
// llevar inventario y registrar la mercancía que llega.
// En la demo solo se puede registrar mercancía: el catálogo lo comparten todos.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatearCentavos } from "@/lib/dinero";
import {
  avisoExistencia,
  formatearCantidad,
  milesimasATexto,
  sufijoUnidad,
  textoAMilesimas,
  type Unidad,
} from "@/lib/producto";
import { COLORES, encabezadosTienda, leerTienda, leerTiendaServidor, suscribirTienda } from "@/lib/tiendaActiva";

interface ProductoCatalogo {
  id: string;
  nombre: string;
  precio_kg_centavos: number;
  unidad: Unidad;
  existencia: number | null;
  minimo: number | null;
  activo: boolean;
}

// Lo que se edita en el formulario, como texto tal cual se teclea.
interface Borrador {
  id: string | null;
  nombre: string;
  precio: string;
  unidad: Unidad;
  llevaInventario: boolean;
  existencia: string;
  minimo: string;
  activo: boolean;
}

type Hoja = { tipo: "editar"; borrador: Borrador } | { tipo: "llego"; producto: ProductoCatalogo } | null;

/** Propósito: precio tecleado ("28.5") a centavos enteros, sin decimales flotantes. */
function precioACentavos(texto: string): number | null {
  const m = /^\s*\$?\s*(\d{1,5})(?:[.,](\d{1,2}))?\s*$/.exec(texto);
  if (!m) return null;
  const c = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
  return c > 0 ? c : null;
}

/** Propósito: centavos a texto editable ("28.50"). */
function centavosATexto(c: number): string {
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
}

/** Propósito: llenar el formulario con un producto existente, o vacío para uno nuevo. */
function aBorrador(p: ProductoCatalogo | null): Borrador {
  if (!p) {
    return { id: null, nombre: "", precio: "", unidad: "kg", llevaInventario: false, existencia: "", minimo: "", activo: true };
  }
  return {
    id: p.id,
    nombre: p.nombre,
    precio: centavosATexto(p.precio_kg_centavos),
    unidad: p.unidad,
    llevaInventario: p.existencia !== null,
    existencia: p.existencia === null ? "" : milesimasATexto(p.existencia, p.unidad),
    minimo: p.minimo === null ? "" : milesimasATexto(p.minimo, p.unidad),
    activo: p.activo,
  };
}

/** Propósito: pantalla de catálogo e inventario de la tienda activa. */
export default function Catalogo() {
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  const [productos, setProductos] = useState<ProductoCatalogo[] | null>(null);
  const [esDemo, setEsDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [hoja, setHoja] = useState<Hoja>(null);
  const [llegoTexto, setLlegoTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorHoja, setErrorHoja] = useState<string | null>(null);
  const tema = COLORES[tienda.color];

  // Carga el catálogo al entrar y después de cada cambio.
  useEffect(() => {
    let vigente = true;
    fetch(`/api/catalogo?tienda=${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (r) => {
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        setProductos(datos.productos as ProductoCatalogo[]);
        setEsDemo(Boolean(datos.es_demo));
        setError(null);
      })
      .catch((e: unknown) => {
        if (vigente) setError(e instanceof Error && e.message ? e.message : "No se pudo cargar el catálogo.");
      });
    return () => {
      vigente = false;
    };
  }, [tienda, vuelta]);

  // Propósito: abrir una hoja limpia de errores.
  function abrir(nueva: Hoja) {
    setErrorHoja(null);
    setLlegoTexto("");
    setHoja(nueva);
  }

  // Propósito: mandar el producto al servidor; el servidor vuelve a validar todo.
  async function guardar(b: Borrador) {
    const precio = precioACentavos(b.precio);
    if (!b.nombre.trim()) return setErrorHoja("Ponle nombre al producto.");
    if (precio === null) return setErrorHoja("Revisa el precio.");
    let existencia: number | null = null;
    let minimo: number | null = null;
    if (b.llevaInventario) {
      existencia = textoAMilesimas(b.existencia || "0", b.unidad);
      if (existencia === null) return setErrorHoja(`Revisa cuánto tienes (${b.unidad === "pieza" ? "piezas enteras" : "en kg"}).`);
      if (b.minimo.trim()) {
        minimo = textoAMilesimas(b.minimo, b.unidad);
        if (minimo === null) return setErrorHoja("Revisa el mínimo para el aviso.");
      }
    }
    setGuardando(true);
    setErrorHoja(null);
    try {
      const r = await fetch("/api/catalogo", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify({
          tienda_id: tienda.id,
          producto: {
            id: b.id,
            nombre: b.nombre,
            precio_centavos: precio,
            unidad: b.unidad,
            existencia,
            minimo,
            activo: b.activo,
          },
        }),
      });
      const datos = await r.json();
      if (!r.ok) return setErrorHoja(datos.error ?? "No se pudo guardar.");
      setHoja(null);
      setVuelta((v) => v + 1);
    } catch {
      setErrorHoja("Sin conexión. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  // Propósito: sumar la mercancía que llegó. Suma (no reemplaza) para no pisar ventas recientes.
  async function registrarLlegada(p: ProductoCatalogo) {
    const cantidad = textoAMilesimas(llegoTexto, p.unidad);
    if (!cantidad) return setErrorHoja(p.unidad === "pieza" ? "Escribe cuántas piezas llegaron." : "Escribe cuántos kilos llegaron.");
    setGuardando(true);
    setErrorHoja(null);
    try {
      const r = await fetch("/api/catalogo/existencia", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify({ tienda_id: tienda.id, producto_id: p.id, cantidad }),
      });
      const datos = await r.json();
      if (!r.ok) return setErrorHoja(datos.error ?? "No se pudo registrar.");
      setHoja(null);
      setVuelta((v) => v + 1);
    } catch {
      setErrorHoja("Sin conexión. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  // Los que se acaban primero: es lo que el vendedor tiene que resurtir.
  const ordenados = [...(productos ?? [])].sort((a, b) => {
    const peso = (p: ProductoCatalogo) =>
      !p.activo ? 3 : avisoExistencia(p) === "agotado" ? 0 : avisoExistencia(p) === "se_acaba" ? 1 : 2;
    return peso(a) - peso(b);
  });
  const porAcabarse = (productos ?? []).filter((p) => p.activo && avisoExistencia(p)).length;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm font-bold text-gray-500">
          ← Vender
        </Link>
        <span className="text-xs font-bold uppercase tracking-widest text-gray-400">Catálogo</span>
      </header>

      <div className={`rounded-3xl ${tema.fuerte} p-5 text-white`}>
        <p className="text-sm font-bold opacity-80">{tienda.nombre}</p>
        <h1 className="text-3xl font-black">Productos e inventario</h1>
        {porAcabarse > 0 && (
          <p className="mt-2 w-fit rounded-full bg-white px-3 py-1 text-sm font-black text-red-700">
            {porAcabarse} {porAcabarse === 1 ? "producto se acaba" : "productos se acaban"}
          </p>
        )}
      </div>

      {esDemo && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          Estás en la tienda demo: puedes registrar mercancía que llega, pero no cambiar productos ni precios.{" "}
          <Link href="/crear" className="font-bold underline">
            Crea tu tienda
          </Link>{" "}
          para tener tu propio catálogo.
        </p>
      )}

      {error && <p className="font-semibold text-red-700">{error}</p>}
      {productos === null && !error && <p className="text-center text-gray-500">Cargando…</p>}

      {!esDemo && productos && (
        <button
          onClick={() => abrir({ tipo: "editar", borrador: aBorrador(null) })}
          className="rounded-2xl border-2 border-dashed border-gray-300 py-3 font-bold text-gray-600"
        >
          + Agregar producto
        </button>
      )}

      <ul className="flex flex-col gap-2">
        {ordenados.map((p) => {
          const aviso = avisoExistencia(p);
          return (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-2xl border p-3 ${p.activo ? "bg-white" : "bg-gray-50 opacity-60"} ${
                aviso === "agotado" ? "border-red-300" : aviso === "se_acaba" ? "border-amber-300" : "border-gray-200"
              }`}
            >
              <button
                onClick={() => (esDemo ? abrir({ tipo: "llego", producto: p }) : abrir({ tipo: "editar", borrador: aBorrador(p) }))}
                className="flex min-w-0 flex-1 flex-col text-left"
              >
                <span className="truncate text-lg font-bold">
                  {p.nombre} {!p.activo && <span className="text-xs font-bold text-gray-500">(oculto)</span>}
                </span>
                <span className="text-sm text-gray-600 tabular-nums">
                  {formatearCentavos(p.precio_kg_centavos)}
                  {sufijoUnidad(p.unidad)}
                  {p.existencia !== null && (
                    <span className={aviso ? "font-bold text-red-700" : ""}>
                      {" · "}
                      {p.existencia > 0 ? `quedan ${formatearCantidad(p.existencia, p.unidad)}` : "agotado"}
                    </span>
                  )}
                </span>
              </button>
              {p.existencia !== null && p.activo && (
                <button
                  onClick={() => abrir({ tipo: "llego", producto: p })}
                  className="shrink-0 rounded-xl bg-gray-900 px-3 py-2 text-sm font-bold text-white"
                >
                  + Llegó
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {hoja && (
        <div className="fixed inset-0 z-10 flex items-end bg-black/50" onClick={() => setHoja(null)}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-white p-4"
          >
            {hoja.tipo === "llego" && (
              <>
                <h2 className="text-2xl font-black">Llegó {hoja.producto.nombre}</h2>
                <p className="text-gray-600">
                  Tienes{" "}
                  {hoja.producto.existencia === null
                    ? "sin registrar"
                    : formatearCantidad(Math.max(hoja.producto.existencia, 0), hoja.producto.unidad)}
                  . ¿Cuánto llegó?
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={llegoTexto}
                    onChange={(e) => setLlegoTexto(e.target.value.slice(0, 9))}
                    inputMode={hoja.producto.unidad === "pieza" ? "numeric" : "decimal"}
                    autoFocus
                    placeholder="0"
                    className="min-w-0 flex-1 rounded-2xl border-2 border-gray-200 px-4 py-3 text-right text-3xl font-black tabular-nums focus:border-gray-900 focus:outline-none"
                  />
                  <span className="text-2xl font-bold text-gray-500">{hoja.producto.unidad === "pieza" ? "pz" : "kg"}</span>
                </div>
                {errorHoja && <p className="font-semibold text-red-700">{errorHoja}</p>}
                <button
                  onClick={() => registrarLlegada(hoja.producto)}
                  disabled={guardando}
                  className="rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white disabled:opacity-40"
                >
                  {guardando ? "Guardando…" : "Sumar al inventario"}
                </button>
              </>
            )}

            {hoja.tipo === "editar" && (
              <FormularioProducto
                borrador={hoja.borrador}
                cambiar={(cambio) => setHoja({ tipo: "editar", borrador: { ...hoja.borrador, ...cambio } })}
                guardar={() => guardar(hoja.borrador)}
                guardando={guardando}
                error={errorHoja}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

/** Propósito: campos de alta o edición de un producto. */
function FormularioProducto({
  borrador: b,
  cambiar,
  guardar,
  guardando,
  error,
}: {
  borrador: Borrador;
  cambiar: (cambio: Partial<Borrador>) => void;
  guardar: () => void;
  guardando: boolean;
  error: string | null;
}) {
  const unidadCorta = b.unidad === "pieza" ? "pz" : "kg";
  return (
    <>
      <h2 className="text-2xl font-black">{b.id ? "Cambiar producto" : "Nuevo producto"}</h2>
      <input
        value={b.nombre}
        onChange={(e) => cambiar({ nombre: e.target.value.slice(0, 40) })}
        placeholder="Nombre (ej. Aguacate)"
        aria-label="Nombre"
        className="rounded-2xl border-2 border-gray-200 px-4 py-3 text-xl font-bold focus:border-gray-900 focus:outline-none"
      />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Se vende por">
        {(
          [
            ["kg", "Por kilo"],
            ["pieza", "Por pieza"],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            role="radio"
            aria-checked={b.unidad === valor}
            // Cambiar la unidad borra cantidades: 2.5 kg no se convierte en piezas.
            onClick={() => b.unidad !== valor && cambiar({ unidad: valor, existencia: "", minimo: "" })}
            className={`rounded-2xl border-2 py-3 font-bold ${b.unidad === valor ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-700"}`}
          >
            {texto}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <span className="w-32 text-sm font-bold text-gray-700">Precio {b.unidad === "pieza" ? "por pieza" : "por kilo"}</span>
        <span className="text-xl text-gray-400">$</span>
        <input
          value={b.precio}
          onChange={(e) => cambiar({ precio: e.target.value.slice(0, 9) })}
          inputMode="decimal"
          placeholder="0.00"
          className="min-w-0 flex-1 rounded-xl border-2 border-gray-200 px-3 py-2 text-right text-xl tabular-nums focus:border-gray-900 focus:outline-none"
        />
      </label>

      <label className="flex items-center justify-between rounded-2xl bg-gray-50 p-3">
        <span className="font-bold">Llevar inventario</span>
        <input
          type="checkbox"
          checked={b.llevaInventario}
          onChange={(e) => cambiar({ llevaInventario: e.target.checked })}
          className="h-6 w-6"
        />
      </label>
      {b.llevaInventario && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold text-gray-700">Tienes ahora ({unidadCorta})</span>
            <input
              value={b.existencia}
              onChange={(e) => cambiar({ existencia: e.target.value.slice(0, 9) })}
              inputMode={b.unidad === "pieza" ? "numeric" : "decimal"}
              placeholder="0"
              className="rounded-xl border-2 border-gray-200 px-3 py-2 text-right text-xl tabular-nums focus:border-gray-900 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold text-gray-700">Avisar con ({unidadCorta})</span>
            <input
              value={b.minimo}
              onChange={(e) => cambiar({ minimo: e.target.value.slice(0, 9) })}
              inputMode={b.unidad === "pieza" ? "numeric" : "decimal"}
              placeholder="opcional"
              className="rounded-xl border-2 border-gray-200 px-3 py-2 text-right text-xl tabular-nums focus:border-gray-900 focus:outline-none"
            />
          </label>
        </div>
      )}
      {b.id && (
        <label className="flex items-center justify-between rounded-2xl bg-gray-50 p-3">
          <span className="font-bold">Mostrar al vender</span>
          <input type="checkbox" checked={b.activo} onChange={(e) => cambiar({ activo: e.target.checked })} className="h-6 w-6" />
        </label>
      )}
      {error && <p className="font-semibold text-red-700">{error}</p>}
      <button
        onClick={guardar}
        disabled={guardando}
        className="rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white disabled:opacity-40"
      >
        {guardando ? "Guardando…" : "Guardar"}
      </button>
    </>
  );
}
