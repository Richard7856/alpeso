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

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 bg-white px-4 pb-8 pt-4 text-gray-900">
      <section className={`rounded-2xl ${tema.fuerte} px-5 py-4 text-white`}>
        <p className="text-sm font-semibold opacity-90">Pide en línea</p>
        <h1 className="text-3xl font-black leading-tight">{catalogo.tienda.nombre}</h1>
        <p className="mt-1 opacity-90">Dinos lo que quieres hablando o tocando los productos. Lo recoges en el puesto.</p>
      </section>

      <ChatAgente
        claseFuerte={tema.fuerte}
        saludo={`¡Buenas! ¿Qué le damos hoy? Dígame, por ejemplo: "dos kilos de ${catalogo.productos[0]?.nombre.toLowerCase() ?? "jitomate"}".`}
        sugerencias={catalogo.productos.slice(0, 3).map((p) => `Quiero ${p.unidad === "pieza" ? "3" : "un kilo de"} ${p.nombre.toLowerCase()}`)}
        enviar={enviar}
        placeholder="Escribe tu pedido"
      />

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-black">Tu pedido</h2>
        {lineas.length === 0 ? (
          <p className="text-gray-500">Todavía no llevas nada.</p>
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
          <p className="flex justify-between px-1 text-2xl font-black">
            <span>Total</span>
            <span className="tabular-nums">{formatearCentavos(total)}</span>
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-black">Productos</h2>
        <div className="grid grid-cols-2 gap-2">
          {catalogo.productos.map((p) => (
            <button
              key={p.id}
              onClick={() => mover(p, 1)}
              disabled={p.agotado}
              className="rounded-2xl border-2 border-gray-200 px-3 py-3 text-left disabled:opacity-40"
            >
              <span className="block font-bold">{p.nombre}</span>
              <span className="text-sm text-gray-600">
                {p.agotado ? "Agotado" : `${formatearCentavos(p.precio_centavos)}${sufijoUnidad(p.unidad)} · +${p.unidad === "pieza" ? "1 pz" : "½ kg"}`}
              </span>
            </button>
          ))}
        </div>
      </section>

      {lineas.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl border-2 border-gray-900 p-4">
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
        </section>
      )}
    </main>
  );
}
