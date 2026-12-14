"use client";

// QR CoDi en pantalla + espera del pago + resultado (verde / rojo).
// Lo comparten la cuenta por productos y el cobro por monto libre: así solo
// hay un lugar que espera el pago; el resultado lo pinta (y lo vibra) AvisoDePago.

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import AvisoDePago from "@/components/AvisoDePago";
import { formatearCentavos } from "@/lib/dinero";
import { usePantallaEncendida } from "@/lib/usePantallaEncendida";

export interface CobroVista {
  cobro_id: string;
  estado: "creando" | "esperando_pago" | "pagada" | "fallida" | "cancelada";
  monto_centavos: number;
  qr_string: string | null;
  expira_en: string | null;
  requiere_revision: boolean;
  pagos: number;
  // "push": el cobro se mandó al celular del cliente; no hay QR que mostrar.
  tipo?: "qr" | "push";
  celular_final?: string | null;
}

const INTERVALO_SONDEO_MS = 2000;

interface Props {
  cobroId: string;
  // Lo que respondió el servidor al crear el cobro. Si falta (por ejemplo, la
  // página se recargó con un cobro pendiente), se pide al servidor.
  cobroInicial?: CobroVista | null;
  // De quién es la cuenta ("Cliente 2"); se muestra junto al monto.
  nombre?: string;
  textoAlPagar: string;
  textoAlNoPagar: string;
  alTerminar: (resultado: "pagada" | "no_pagada") => void;
  // Si viene, aparece "Seguir atendiendo": el QR queda pendiente y quien usa
  // esta pantalla se encarga de seguir vigilando el cobro.
  alSeguirAtendiendo?: () => void;
}

export default function EsperaDePago({
  cobroId,
  cobroInicial,
  nombre,
  textoAlPagar,
  textoAlNoPagar,
  alTerminar,
  alSeguirAtendiendo,
}: Props) {
  const [cobro, setCobro] = useState<CobroVista | null>(
    cobroInicial && cobroInicial.cobro_id === cobroId ? cobroInicial : null,
  );
  const [qrImagen, setQrImagen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noExiste, setNoExiste] = useState(false);
  const [segundosRestantes, setSegundosRestantes] = useState<number | null>(null);

  const cargando = cobro === null;
  const esperando = cobro?.estado === "esperando_pago";
  const qrString = cobro?.qr_string ?? null;
  const expiraEn = cobro?.expira_en ?? null;

  // Con el celular bloqueado no hay sondeo ni vibración: pantalla encendida mientras se espera.
  usePantallaEncendida(esperando || (cargando && !noExiste));

  // Dibuja el QR en el celular a partir del texto que dio Pey (Pey recomienda
  // esto en vez de pedirle la imagen, que hace más lenta su respuesta).
  useEffect(() => {
    if (!qrString) return;
    let vigente = true;
    QRCode.toDataURL(qrString, { errorCorrectionLevel: "M", margin: 4, width: 640 })
      .then((url) => {
        if (vigente) setQrImagen(url);
      })
      .catch(() => {
        if (vigente) setError("No se pudo dibujar el QR.");
      });
    return () => {
      vigente = false;
    };
  }, [qrString]);

  // Pregunta al servidor cada 2 s mientras se espera el pago. El estado "pagada"
  // solo sale de esta respuesta: el navegador nunca lo decide por su cuenta.
  useEffect(() => {
    if (noExiste || (!cargando && !esperando)) return;
    let vigente = true;

    const sondear = async () => {
      try {
        const respuesta = await fetch(`/api/cobros/${cobroId}`, { cache: "no-store" });
        if (!vigente) return;
        if (respuesta.status === 404) {
          // El celular recordaba un cobro que el servidor no conoce: sin esto
          // la pantalla se quedaría "cargando" para siempre.
          setNoExiste(true);
          return;
        }
        if (!respuesta.ok) return;
        const datos = (await respuesta.json()) as CobroVista;
        if (vigente) setCobro(datos);
      } catch {
        // Sin señal un momento: se reintenta en el siguiente ciclo, sin asustar al vendedor.
      }
    };

    // Si no hay datos todavía, la primera pregunta sale de inmediato.
    const primero = cargando ? setTimeout(sondear, 0) : null;
    const intervalo = setInterval(sondear, INTERVALO_SONDEO_MS);
    return () => {
      vigente = false;
      if (primero) clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [cobroId, cargando, esperando, noExiste]);

  // Cuenta regresiva: el vendedor necesita saber cuánto le queda al QR para decidir si genera otro.
  useEffect(() => {
    if (!esperando || !expiraEn) return;
    const vence = new Date(expiraEn).getTime();
    const actualizar = () => setSegundosRestantes(Math.max(0, Math.round((vence - Date.now()) / 1000)));
    const primero = setTimeout(actualizar, 0);
    const intervalo = setInterval(actualizar, 1000);
    return () => {
      clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [esperando, expiraEn]);

  // Propósito: dejar de esperar este pago.
  async function cancelar() {
    try {
      const respuesta = await fetch(`/api/cobros/${cobroId}/cancelar`, { method: "POST" });
      if (respuesta.ok) setCobro((await respuesta.json()) as CobroVista);
      else setError("No se pudo cancelar. Intenta de nuevo.");
    } catch {
      setError("No se pudo cancelar. Revisa tu internet.");
    }
  }

  if (noExiste) {
    return (
      <AvisoDePago
        tipo="no_pagado"
        titulo="COBRO NO ENCONTRADO"
        nombre={nombre}
        detalle="Este cobro ya no existe en el servidor. No se recibió ningún pago."
        textoBoton={textoAlNoPagar}
        alCerrar={() => alTerminar("no_pagada")}
      />
    );
  }

  if (!cobro) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-2xl font-bold text-gray-600">Cargando cobro…</p>
      </main>
    );
  }

  if (cobro.estado === "pagada") {
    return (
      <AvisoDePago
        tipo="pagado"
        titulo="PAGADO"
        nombre={nombre}
        montoCentavos={cobro.monto_centavos}
        textoBoton={textoAlPagar}
        alCerrar={() => alTerminar("pagada")}
      >
        {cobro.pagos > 1 && <AdvertenciaPagoDoble pagos={cobro.pagos} />}
      </AvisoDePago>
    );
  }

  if (cobro.estado === "fallida" || cobro.estado === "cancelada") {
    const vencio = cobro.estado === "fallida";
    return (
      <AvisoDePago
        tipo="no_pagado"
        titulo={vencio ? "NO SE PAGÓ" : "CANCELADO"}
        nombre={nombre}
        montoCentavos={cobro.monto_centavos}
        detalle={vencio ? (cobro.tipo === "push" ? "El cobro venció sin recibir el pago." : "El QR venció sin recibir el pago.") : "Cancelaste este cobro."}
        textoBoton={textoAlNoPagar}
        alCerrar={() => alTerminar("no_pagada")}
        sinVibrar={!vencio}
      />
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      {nombre && <p className="rounded-full bg-gray-900 px-5 py-1 text-xl font-bold text-white">{nombre}</p>}
      <p className="text-xl font-semibold text-gray-600">
        {cobro.tipo === "push" ? "Cobro enviado a su celular" : "Escanea con la app de tu banco"}
      </p>
      <p className="text-6xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
      {cobro.tipo === "push" ? (
        <div className="flex w-full max-w-xs flex-col items-center gap-3 rounded-3xl bg-green-50 p-6 text-green-900">
          <span className="text-6xl">📲</span>
          <p className="text-2xl font-black tabular-nums">••••{cobro.celular_final}</p>
          <p className="text-lg">Pídele que abra la notificación de su banco y toque Pagar.</p>
        </div>
      ) : qrImagen ? (
        // eslint-disable-next-line @next/next/no-img-element -- es un data: URL generado en el celular; next/image no aporta nada aquí
        <img src={qrImagen} alt="Código QR de CoDi para pagar" className="w-full max-w-xs" />
      ) : (
        <div className="flex aspect-square w-full max-w-xs items-center justify-center text-gray-400">
          Dibujando QR…
        </div>
      )}
      <p className="text-lg text-gray-600">
        Esperando pago
        {segundosRestantes !== null &&
          ` · vence en ${Math.floor(segundosRestantes / 60)}:${String(segundosRestantes % 60).padStart(2, "0")}`}
      </p>
      {cobro.requiere_revision && (
        <p className="rounded-xl bg-amber-100 p-4 text-lg font-bold text-amber-900">
          Llegó un pago por otro monto. Revisa con el cliente antes de entregar.
        </p>
      )}
      {error && <p className="text-lg font-semibold text-red-700">{error}</p>}
      {alSeguirAtendiendo && (
        <button
          onClick={alSeguirAtendiendo}
          className="w-full max-w-sm rounded-2xl bg-gray-900 px-8 py-4 text-xl font-bold text-white"
        >
          Seguir atendiendo
          <span className="block text-sm font-semibold text-gray-300">Te aviso cuando paguen</span>
        </button>
      )}
      <button onClick={cancelar} className="rounded-2xl border-2 border-gray-300 px-8 py-4 text-xl font-bold text-gray-700">
        Cancelar cobro
      </button>
    </main>
  );
}

// Propósito: avisar que el mismo QR se pagó más de una vez (Pey lo permite
// hasta que vence) para que el vendedor devuelva la diferencia.
export function AdvertenciaPagoDoble({ pagos }: { pagos: number }) {
  return (
    <p className="rounded-xl bg-white p-4 text-lg font-bold text-red-700">
      Este QR se pagó {pagos} veces. Hay que devolver la diferencia al cliente.
    </p>
  );
}
