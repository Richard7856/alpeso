"use client";

// Link público de la tienda: el cliente pide hablando con el agente o
// tocando productos, revisa su pedido y lo manda. Paga con CoDi o al recoger.
// Precios y total los vuelve a calcular el servidor al guardar el pedido.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ChatAgente, { type Mensaje } from "@/components/ChatAgente";
import { importeCentavos } from "@/lib/cuenta";
import { formatearCentavos } from "@/lib/dinero";
import { formatearCantidad, sufijoUnidad, type Unidad } from "@/lib/producto";
import { COLORES, type ColorTienda } from "@/lib/tiendaActiva";

interface Producto {
  id: string;
  nombre: string;
  precio_centavos: number;
  unidad: Unidad;
  agotado: boolean;
}

interface Catalogo {
  tienda: { id: string; nombre: string; color: ColorTienda; acepta_codi: boolean };
  productos: Producto[];
}

interface Linea {
  producto_id: string;
  cantidad: number;
}

// Cuánto suma o resta cada toque: medio kilo o una pieza.
const PASO: Record<Unidad, number> = { kg: 500, pieza: 1000 };

/** Propósito: pantalla pública de la tienda para clientes. */
export default function TiendaPublica({ tiendaId }: { tiendaId: string }) {
  const router = useRouter();
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [cliente, setCliente] = useState("");
  // Para CoDi push: el cobro le llega como notificación de su banco, sin escanear.
  const [celular, setCelular] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [avisoPedido, setAvisoPedido] = useState<string | null>(null);

  // Carga la tienda una vez.
  useEffect(() => {
    let vigente = true;
    fetch(`/api/publico/${tiendaId}`, { cache: "no-store" })
      .then(async (r) => {
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        setCatalogo(datos as Catalogo);
      })
      .catch((e) => vigente && setError(e instanceof Error && e.message ? e.message : "No se pudo cargar la tienda."));
    return () => {
      vigente = false;
    };
  }, [tiendaId]);

  if (error) return <main className="p-6 text-xl font-bold text-red-700">{error}</main>;
  if (!catalogo) return <main className="p-6 text-gray-500">Cargando la tienda…</main>;

  const tema = COLORES[catalogo.tienda.color] ?? COLORES.emerald;
  const porId = new Map(catalogo.productos.map((p) => [p.id, p]));
  const lineas = carrito.flatMap((l) => {
    const p = porId.get(l.producto_id);
    return p ? [{ ...l, producto: p, importe: importeCentavos(l.cantidad, p.precio_centavos) }] : [];
  });
  const total = lineas.reduce((s, l) => s + l.importe, 0);

  // Propósito: sumar o restar un paso de un producto; en cero sale del pedido.
  function mover(producto: Producto, signo: 1 | -1) {
    setCarrito((actual) => {
      const previo = actual.find((l) => l.producto_id === producto.id)?.cantidad ?? 0;
      const nueva = previo + signo * PASO[producto.unidad];
      const resto = actual.filter((l) => l.producto_id !== producto.id);
      return nueva > 0 ? (previo ? actual.map((l) => (l.producto_id === producto.id ? { ...l, cantidad: nueva } : l)) : [...resto, { producto_id: producto.id, cantidad: nueva }]) : resto;
    });
  }

  // Propósito: hablar con el agente; él devuelve el carrito actualizado.
  async function enviar(historial: Mensaje[]): Promise<string> {
    const r = await fetch(`/api/publico/${tiendaId}/agente`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ historial, carrito }),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.error ?? "No hubo respuesta.");
    if (Array.isArray(datos.carrito)) setCarrito(datos.carrito as Linea[]);
    return String(datos.respuesta ?? "");
  }

  // Propósito: mandar el pedido y pasar a la pantalla de seguimiento (y pago).
  // conCelular: pagar con CoDi push al número escrito, en vez de QR.
  async function pedir(forma: "codi" | "al_recoger", conCelular = false) {
    setAvisoPedido(null);
    if (!cliente.trim()) return setAvisoPedido("Escribe tu nombre para que te llamen en el puesto.");
    if (conCelular && celular.length !== 10) return setAvisoPedido("Escribe tu celular a 10 dígitos.");
    setEnviando(true);
    try {
      const r = await fetch(`/api/publico/${tiendaId}/pedidos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente, forma, renglones: carrito, ...(conCelular ? { celular } : {}) }),
      });
      const datos = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(datos.error ?? "No se pudo enviar el pedido.");
      router.push(`/pedido/${datos.id}`);
    } catch (e) {
      setAvisoPedido(e instanceof Error ? e.message : "No se pudo enviar el pedido.");
      setEnviando(false);
    }
  }

  const piezas = lineas.length;
  const cantidadDe = (id: string) => carrito.find((l) => l.producto_id === id)?.cantidad ?? 0;

  // Propósito: llevar al cliente al bloque pedido sin que tenga que buscarlo al final de la página.
  function irA(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    // pb-32: la barra fija del carrito no debe tapar los botones de pago.
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col bg-gray-50 pb-32 text-gray-900">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tema.fuerte} text-lg font-black text-white`}>
          {catalogo.tienda.nombre.trim().charAt(0).toUpperCase()}
        </span>
        <p className="min-w-0 flex-1 truncate font-black">{catalogo.tienda.nombre}</p>
        <button onClick={() => irA("pedido")} className="rounded-full bg-gray-900 px-3 py-1.5 text-sm font-bold text-white">
          🛒 {piezas > 0 ? formatearCentavos(total) : "Pedido"}
        </button>
      </header>

      <section className={`mx-4 mt-4 overflow-hidden rounded-3xl ${tema.fuerte} px-6 py-7 text-white`}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] opacity-80">Tienda en línea</p>
        <h1 className="mt-1 text-4xl font-black leading-tight">{catalogo.tienda.nombre}</h1>
        <p className="mt-2 text-lg opacity-90">Pide desde tu celular y recoge en el puesto, sin filas. Precios del día, pesados al momento.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
          {catalogo.tienda.acepta_codi && <span className="rounded-full bg-white/20 px-3 py-1">📲 Paga con CoDi</span>}
          <span className="rounded-full bg-white/20 px-3 py-1">🎤 Pide hablando</span>
          <span className="rounded-full bg-white/20 px-3 py-1">🛍️ Recoge en el puesto</span>
        </div>
        <button onClick={() => irA("productos")} className="mt-5 rounded-2xl bg-white px-5 py-3 font-black text-gray-900 active:scale-95">
          Ver productos
        </button>
      </section>

      <section className="mx-4 mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ["1", "Elige", "Tocando o hablando"],
          ["2", "Paga", catalogo.tienda.acepta_codi ? "CoDi o al recoger" : "Al recoger"],
          ["3", "Recoge", "Te lo pesan en el puesto"],
        ].map(([n, titulo, texto]) => (
          <div key={n} className="rounded-2xl bg-white px-2 py-3 shadow-sm">
            <span className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${tema.suave} ${tema.texto} text-sm font-black`}>{n}</span>
            <p className="mt-1 font-black">{titulo}</p>
            <p className="text-xs text-gray-500">{texto}</p>
          </div>
        ))}
      </section>

      <section className="mx-4 mt-6 flex flex-col gap-2">
        <h2 className="text-2xl font-black">Pide hablando</h2>
        <p className="text-gray-600">Dile al asistente lo que quieres, como se lo dirías al marchante.</p>
        <ChatAgente
          claseFuerte={tema.fuerte}
          saludo={`¡Buenas! ¿Qué le damos hoy? Dígame, por ejemplo: "dos kilos de ${catalogo.productos[0]?.nombre.toLowerCase() ?? "jitomate"}".`}
          sugerencias={catalogo.productos.slice(0, 3).map((p) => `Quiero ${p.unidad === "pieza" ? "3" : "un kilo de"} ${p.nombre.toLowerCase()}`)}
          enviar={enviar}
          placeholder="Escribe tu pedido"
        />
      </section>

      <section id="productos" className="mx-4 mt-6 flex scroll-mt-20 flex-col gap-3">
        <h2 className="text-2xl font-black">Productos</h2>
        <div className="grid grid-cols-2 gap-3">
          {catalogo.productos.map((p) => {
            const cantidad = cantidadDe(p.id);
            return (
              <article key={p.id} className={`flex flex-col rounded-2xl bg-white p-3 shadow-sm ${p.agotado ? "opacity-50" : ""}`}>
                <div className={`flex h-20 items-center justify-center rounded-xl ${tema.suave} ${tema.texto} text-4xl font-black`}>
                  {p.nombre.trim().charAt(0).toUpperCase()}
                </div>
                <p className="mt-2 font-black leading-tight">{p.nombre}</p>
                <p className="text-sm text-gray-500">
                  <span className="text-base font-black text-gray-900">{formatearCentavos(p.precio_centavos)}</span>
                  {sufijoUnidad(p.unidad)}
                </p>
                {p.agotado ? (
                  <span className="mt-2 rounded-xl bg-gray-100 py-2 text-center text-sm font-bold text-gray-500">Agotado</span>
                ) : cantidad > 0 ? (
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-gray-100">
                    <button onClick={() => mover(p, -1)} aria-label={`Menos ${p.nombre}`} className="h-10 w-10 text-2xl font-black">−</button>
                    <span className="text-sm font-black tabular-nums">{formatearCantidad(cantidad, p.unidad)}</span>
                    <button onClick={() => mover(p, 1)} aria-label={`Más ${p.nombre}`} className="h-10 w-10 text-2xl font-black">+</button>
                  </div>
                ) : (
                  <button onClick={() => mover(p, 1)} className={`mt-2 rounded-xl ${tema.fuerte} py-2 font-black text-white active:scale-95`}>
                    Agregar
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section id="pedido" className="mx-4 mt-6 flex scroll-mt-20 flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm">
        <h2 className="text-2xl font-black">Tu pedido</h2>
        {lineas.length === 0 ? (
          <p className="text-gray-500">Todavía no llevas nada. Agrega productos o pídelos hablando.</p>
        ) : (
          lineas.map((l) => (
            <div key={l.producto_id} className="flex items-center gap-2 rounded-2xl bg-gray-100 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{l.producto.nombre}</p>
                <p className="text-sm text-gray-600">
                  {formatearCantidad(l.cantidad, l.producto.unidad)} × {formatearCentavos(l.producto.precio_centavos)}
                  {sufijoUnidad(l.producto.unidad)}
                </p>
              </div>
              <button onClick={() => mover(l.producto, -1)} aria-label={`Menos ${l.producto.nombre}`} className="h-10 w-10 rounded-xl bg-white text-2xl font-black">−</button>
              <button onClick={() => mover(l.producto, 1)} aria-label={`Más ${l.producto.nombre}`} className="h-10 w-10 rounded-xl bg-white text-2xl font-black">+</button>
              <span className="w-20 text-right font-black tabular-nums">{formatearCentavos(l.importe)}</span>
            </div>
          ))
        )}
        {lineas.length > 0 && (
          <>
            <p className="flex justify-between px-1 text-2xl font-black">
              <span>Total</span>
              <span className="tabular-nums">{formatearCentavos(total)}</span>
            </p>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Tu nombre</span>
              <input
                value={cliente}
                onChange={(e) => setCliente(e.target.value.slice(0, 40))}
                placeholder="Para llamarte en el puesto"
                className="rounded-xl border-2 border-gray-200 px-3 py-3 text-lg"
              />
            </label>
            {avisoPedido && <p className="font-semibold text-red-700">{avisoPedido}</p>}
            {catalogo.tienda.acepta_codi && (
              <>
                <label className="flex flex-col gap-1">
                  <span className="font-bold">Tu celular (para pagar con CoDi)</span>
                  <input
                    value={celular}
                    onChange={(e) => setCelular(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10 dígitos"
                    className="rounded-xl border-2 border-gray-200 px-3 py-3 text-lg tabular-nums"
                  />
                </label>
                <button
                  onClick={() => void pedir("codi", true)}
                  disabled={enviando}
                  className={`rounded-2xl ${tema.fuerte} py-4 text-xl font-black text-white disabled:opacity-50`}
                >
                  📲 Pagar con CoDi en mi celular · {formatearCentavos(total)}
                  <span className="block text-sm font-semibold opacity-90">Te llega la notificación de tu banco</span>
                </button>
                <button
                  onClick={() => void pedir("codi")}
                  disabled={enviando}
                  className="rounded-2xl border-2 border-gray-300 py-3 font-black disabled:opacity-50"
                >
                  Pagar con QR CoDi
                </button>
              </>
            )}
            <button
              onClick={() => void pedir("al_recoger")}
              disabled={enviando}
              className="rounded-2xl border-2 border-gray-900 py-4 text-lg font-black disabled:opacity-50"
            >
              Pedir y pagar al recoger
            </button>
            <p className="text-sm text-gray-500">
              Te lo preparan y pesan en el puesto. Con CoDi pagas desde la app de tu banco.
            </p>
          </>
        )}
      </section>

      <footer className="mt-8 text-center text-sm text-gray-400">
        Tienda hecha con{" "}
        <a href="/idea" className="font-bold text-gray-600 underline">
          AlPeso
        </a>
      </footer>

      {piezas > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl px-4 pb-4">
          <button
            onClick={() => irA("pedido")}
            className="flex w-full items-center justify-between rounded-2xl bg-gray-900 px-5 py-4 text-white shadow-xl active:scale-[0.98]"
          >
            <span className="font-bold">
              🛒 {piezas} {piezas === 1 ? "producto" : "productos"}
            </span>
            <span className="font-black tabular-nums">Ver pedido · {formatearCentavos(total)}</span>
          </button>
        </div>
      )}
    </main>
  );
}
