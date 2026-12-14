"use client";

// "Crea tu tienda": 1) cuéntanos de tu puesto (texto o voz), 2) la IA arma el
// catálogo y tú lo corriges, 3) ligas tu CLABE, 4) a vender.
// Nada se guarda hasta el paso 2: lo que propone la IA es solo un borrador.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatearCentavos } from "@/lib/dinero";
import { COLORES, encabezadosTienda, linkDeRespaldo, usarTienda, type ColorTienda, type TiendaLocal } from "@/lib/tiendaActiva";
import EstadoCodi, { type TiendaVista } from "./EstadoCodi";
import FormularioClabe from "./FormularioClabe";

interface ProductoBorrador {
  clave: string;
  nombre: string;
  precio: string; // como lo teclea el vendedor ("28.50"); se pasa a centavos al guardar
  sugerido: boolean;
}

type Paso = "describir" | "pensando" | "revisar" | "clabe" | "listo";

const MENSAJES_PENSANDO = ["Leyendo tu puesto…", "Acomodando tus productos…", "Poniéndole precio por kilo…"];

/** Propósito: convertir el precio tecleado ("28.5") a centavos enteros sin pasar por decimales flotantes. */
function precioACentavos(texto: string): number | null {
  const m = /^\s*\$?\s*(\d{1,5})(?:[.,](\d{1,2}))?\s*$/.exec(texto);
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
  return centavos > 0 ? centavos : null;
}

/** Propósito: centavos a texto editable ("28.50"). */
function centavosATexto(c: number): string {
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
}

type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};

/** Propósito: asistente de alta de tienda de principio a fin. */
export default function CrearTienda() {
  const [paso, setPaso] = useState<Paso>("describir");
  const [descripcion, setDescripcion] = useState("");
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState<ColorTienda>("emerald");
  const [productos, setProductos] = useState<ProductoBorrador[]>([]);
  const [deIa, setDeIa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState(0);
  const [tienda, setTienda] = useState<TiendaLocal | null>(null);
  const [vista, setVista] = useState<TiendaVista | null>(null);

  // Al terminar, si la CLABE quedó en trámite, se vuelve a leer cada 10 s: hay CLABEs que
  // Banxico activa al momento y el vendedor debe verlo sin recargar. El servidor limita
  // las consultas a Pey a una cada 30 s.
  const enTramite = vista?.codi_estado === "PENDING" || vista?.codi_estado === "PROCESSING";
  useEffect(() => {
    if (!enTramite || !tienda) return;
    const reloj = setInterval(() => {
      fetch(`/api/tiendas/${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
        .then((r) => (r.ok ? r.json() : null))
        .then((datos) => datos?.tienda && setVista(datos.tienda as TiendaVista))
        .catch(() => {});
    }, 10_000);
    return () => clearInterval(reloj);
  }, [enTramite, tienda]);
  const [escuchando, setEscuchando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const reconocedor = useRef<Reconocedor | null>(null);

  // Propósito: dictar la descripción. Mismo motor de voz del navegador que el dictado de cuentas.
  function dictar() {
    if (escuchando) {
      reconocedor.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
    const Motor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Motor) {
      setError("Este navegador no reconoce voz. Escríbelo, por favor.");
      return;
    }
    const r = new Motor();
    r.lang = "es-MX";
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      const texto = Array.from(e.results)
        .map((res) => res[0].transcript)
        .join(" ");
      setDescripcion((d) => (d ? `${d} ${texto}` : texto).slice(0, 800));
    };
    r.onend = () => setEscuchando(false);
    r.onerror = () => {
      setEscuchando(false);
      setError("No se pudo usar el micrófono. Revisa el permiso o escríbelo.");
    };
    reconocedor.current = r;
    setError(null);
    setEscuchando(true);
    r.start();
  }

  // Propósito: pedir a la IA el borrador de la tienda y pasar a revisarlo.
  async function armarConIa() {
    if (descripcion.trim().length < 3) return;
    setPaso("pensando");
    setError(null);
    setMensaje(0);
    const reloj = setInterval(() => setMensaje((m) => Math.min(m + 1, MENSAJES_PENSANDO.length - 1)), 1800);
    try {
      const respuesta = await fetch("/api/tiendas/sugerir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ descripcion }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error);
      const lista = datos.productos as Array<{ nombre: string; precio_kg_centavos: number; sugerido: boolean }>;
      if (datos.nombre) setNombre(datos.nombre);
      if (datos.color && datos.color in COLORES) setColor(datos.color);
      setDeIa(datos.origen === "ia");
      setProductos(
        lista.map((p) => ({
          clave: crypto.randomUUID(),
          nombre: p.nombre,
          precio: centavosATexto(p.precio_kg_centavos),
          sugerido: p.sugerido,
        })),
      );
      if (lista.length === 0) {
        setError("No encontramos productos con precio en tu descripción. Agrégalos abajo.");
      }
      setPaso("revisar");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo armar la tienda. Intenta de nuevo.");
      setPaso("describir");
    } finally {
      clearInterval(reloj);
    }
  }

  // Propósito: cambiar un campo de un producto del borrador. Editar el precio quita la marca de "sugerido".
  function editar(clave: string, cambio: Partial<ProductoBorrador>) {
    setProductos((lista) => lista.map((p) => (p.clave === clave ? { ...p, ...cambio } : p)));
  }

  // Propósito: guardar la tienda en el servidor y quedarse con la llave del dueño en este celular.
  async function crear() {
    const catalogo = productos
      .filter((p) => p.nombre.trim())
      .map((p) => ({ nombre: p.nombre.trim(), precio_kg_centavos: precioACentavos(p.precio) }));
    const sinPrecio = catalogo.find((p) => p.precio_kg_centavos === null);
    if (sinPrecio) {
      setError(`Revisa el precio de ${sinPrecio.nombre}.`);
      return;
    }
    setError(null);
    try {
      const respuesta = await fetch("/api/tiendas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, color, productos: catalogo }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) {
        setError(datos.error ?? "No se pudo crear la tienda.");
        return;
      }
      const nueva: TiendaLocal = { id: datos.tienda_id, llave: datos.llave, nombre: nombre.trim(), color };
      usarTienda(nueva);
      setTienda(nueva);
      setPaso("clabe");
    } catch {
      setError("Sin conexión. Intenta de nuevo.");
    }
  }

  // Propósito: copiar el link de respaldo para guardarlo (por ejemplo, mandárselo por WhatsApp a uno mismo).
  async function copiarRespaldo() {
    if (!tienda) return;
    try {
      await navigator.clipboard.writeText(linkDeRespaldo(tienda));
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  const tema = COLORES[color];

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm font-bold text-gray-500">
          ← Volver
        </Link>
        <span className="text-xs font-bold uppercase tracking-widest text-gray-400">
          {paso === "describir" || paso === "pensando" ? "Paso 1 de 3" : paso === "revisar" ? "Paso 2 de 3" : "Paso 3 de 3"}
        </span>
      </header>

      {(paso === "describir" || paso === "pensando") && (
        <>
          <div>
            <h1 className="text-3xl font-black leading-tight">Crea tu tienda en un minuto</h1>
            <p className="mt-2 text-gray-600">
              Cuéntanos qué vendes, como se lo dirías a un cliente. Si quieres, di tus precios.
            </p>
          </div>
          <div className="relative">
            <textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value.slice(0, 800))}
              disabled={paso === "pensando"}
              rows={6}
              placeholder="Soy Lupita, tengo una recaudería en el tianguis de los martes. Vendo jitomate a 28, cebolla, papa, aguacate a 65, limón y chiles."
              className="w-full rounded-3xl border-2 border-gray-200 p-4 pb-16 text-lg focus:border-gray-900 focus:outline-none"
            />
            <button
              type="button"
              onClick={dictar}
              disabled={paso === "pensando"}
              aria-pressed={escuchando}
              className={`absolute bottom-3 left-3 rounded-full px-4 py-2 font-bold ${escuchando ? "animate-pulse bg-red-600 text-white" : "bg-gray-100 text-gray-800"}`}
            >
              {escuchando ? "● Escuchando… toca para parar" : "🎙️ Dictar"}
            </button>
          </div>
          {error && <p className="font-semibold text-red-700">{error}</p>}
          <button
            onClick={armarConIa}
            disabled={descripcion.trim().length < 3 || paso === "pensando"}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 py-5 text-xl font-black text-white shadow-lg shadow-emerald-600/30 disabled:opacity-50"
          >
            {paso === "pensando" ? (
              <span className="animate-pulse">{MENSAJES_PENSANDO[mensaje]}</span>
            ) : (
              "✨ Armar mi tienda con IA"
            )}
          </button>
          <button
            onClick={() => {
              setProductos([{ clave: crypto.randomUUID(), nombre: "", precio: "", sugerido: false }]);
              setDeIa(false);
              setPaso("revisar");
            }}
            disabled={paso === "pensando"}
            className="font-bold text-gray-500"
          >
            Prefiero capturarla yo
          </button>
        </>
      )}

      {paso === "revisar" && (
        <>
          <div>
            <h1 className="text-3xl font-black leading-tight">Así quedaría tu tienda</h1>
            <p className="mt-2 text-gray-600">
              {deIa
                ? "La IA la armó con lo que nos contaste. Cambia lo que quieras."
                : "Escribe tus productos y su precio por kilo."}
            </p>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold text-gray-700">Nombre de tu tienda</span>
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value.slice(0, 60))}
              placeholder="Frutas Lupita"
              className="rounded-2xl border-2 border-gray-200 px-4 py-3 text-xl font-bold focus:border-gray-900 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Color de tu tienda">
            {(Object.keys(COLORES) as ColorTienda[]).map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={color === c}
                aria-label={COLORES[c].nombre}
                onClick={() => setColor(c)}
                className={`h-11 w-11 rounded-full ${COLORES[c].fuerte} ${color === c ? `ring-4 ring-offset-2 ${COLORES[c].anillo}` : ""}`}
              />
            ))}
          </div>

          {/* Vista previa: así se verán los botones al vender. */}
          <div className={`rounded-3xl ${tema.suave} p-3`}>
            <div className="flex items-center justify-between px-1">
              <span className={`text-sm font-black ${tema.texto}`}>{nombre || "Tu tienda"}</span>
              <span className="text-xs text-gray-500">Vista previa</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {productos.slice(0, 6).map((p) => (
                <div key={p.clave} className="rounded-xl bg-white p-2 text-center shadow-sm">
                  <div className="truncate text-sm font-bold">{p.nombre || "…"}</div>
                  <div className="text-xs text-gray-500">
                    {precioACentavos(p.precio) ? formatearCentavos(precioACentavos(p.precio)!) : "$—"}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <ul className="flex flex-col gap-2">
            {productos.map((p) => (
              <li key={p.clave} className="flex items-center gap-2">
                <input
                  value={p.nombre}
                  onChange={(e) => editar(p.clave, { nombre: e.target.value.slice(0, 40) })}
                  placeholder="Producto"
                  aria-label="Producto"
                  className="min-w-0 flex-1 rounded-xl border-2 border-gray-200 px-3 py-2 font-bold focus:border-gray-900 focus:outline-none"
                />
                <div className="relative w-28 shrink-0">
                  <input
                    value={p.precio}
                    onChange={(e) => editar(p.clave, { precio: e.target.value.slice(0, 8), sugerido: false })}
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Precio por kilo de ${p.nombre || "producto"}`}
                    className={`w-full rounded-xl border-2 py-2 pr-2 pl-5 text-right tabular-nums focus:outline-none ${
                      p.sugerido ? "border-amber-400 bg-amber-50" : "border-gray-200 focus:border-gray-900"
                    }`}
                  />
                  <span className="absolute top-1/2 left-2 -translate-y-1/2 text-gray-400">$</span>
                </div>
                <button
                  onClick={() => setProductos((lista) => lista.filter((x) => x.clave !== p.clave))}
                  aria-label={`Quitar ${p.nombre}`}
                  className="h-10 w-10 shrink-0 rounded-xl bg-gray-100 text-xl font-bold text-gray-500"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {productos.some((p) => p.sugerido) && (
            <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
              Los precios en amarillo son sugeridos por la IA. Cámbialos por los tuyos.
            </p>
          )}
          <button
            onClick={() => setProductos((l) => [...l, { clave: crypto.randomUUID(), nombre: "", precio: "", sugerido: false }])}
            className="rounded-2xl border-2 border-dashed border-gray-300 py-3 font-bold text-gray-600"
          >
            + Agregar producto
          </button>

          {error && <p className="font-semibold text-red-700">{error}</p>}
          <button
            onClick={crear}
            disabled={!nombre.trim() || !productos.some((p) => p.nombre.trim())}
            className={`rounded-2xl ${tema.fuerte} py-5 text-xl font-black text-white disabled:opacity-40`}
          >
            Crear mi tienda
          </button>
        </>
      )}

      {paso === "clabe" && tienda && (
        <>
          <div>
            <h1 className="text-3xl font-black leading-tight">Liga tu CLABE para cobrar con CoDi</h1>
            <p className="mt-2 text-gray-600">
              Tus clientes pagan desde la app de su banco y el dinero llega directo a tu cuenta, no a la de AlPeso.
            </p>
          </div>
          <FormularioClabe
            tienda={tienda}
            alLigar={(v) => {
              setVista(v);
              setPaso("listo");
            }}
            alOmitir={() => setPaso("listo")}
          />
        </>
      )}

      {paso === "listo" && tienda && (
        <>
          <div className={`rounded-3xl ${tema.fuerte} p-6 text-white`}>
            <p className="text-sm font-bold uppercase tracking-widest opacity-80">Tu tienda está lista</p>
            <h1 className="mt-1 text-4xl font-black">{tienda.nombre}</h1>
          </div>
          {vista && <EstadoCodi tienda={vista} />}
          <section className="rounded-3xl bg-gray-100 p-5">
            <h2 className="font-black">Guarda tu link de respaldo</h2>
            <p className="mt-1 text-sm text-gray-600">
              Es la llave de tu tienda. Con él la abres en otro celular. No lo compartas: quien lo tenga puede cambiar tu CLABE.
            </p>
            <button onClick={copiarRespaldo} className="mt-3 w-full rounded-2xl bg-white py-3 font-bold">
              {copiado ? "✓ Copiado" : "Copiar link de respaldo"}
            </button>
          </section>
          <Link href="/" className={`rounded-2xl ${tema.fuerte} py-5 text-center text-xl font-black text-white`}>
            Empezar a vender
          </Link>
        </>
      )}
    </main>
  );
}
