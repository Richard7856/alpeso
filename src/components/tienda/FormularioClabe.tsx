"use client";

// Formulario para ligar la CLABE de la tienda. Valida el dígito verificador
// mientras se escribe: un número mal tecleado se detecta antes de mandar nada,
// en vez de esperar días a que Banxico lo rechace.

import { useState } from "react";
import { clabeValida, limpiarClabe } from "@/lib/clabe";
import { encabezadosTienda, type TiendaLocal } from "@/lib/tiendaActiva";
import type { TiendaVista } from "./EstadoCodi";

/** Propósito: mostrar la CLABE en grupos (3-3-11-1) como la imprimen los bancos, para revisarla de un vistazo. */
function agrupar(clabe: string): string {
  return [clabe.slice(0, 3), clabe.slice(3, 6), clabe.slice(6, 17), clabe.slice(17)].filter(Boolean).join(" ");
}

/** Propósito: capturar titular, tipo y CLABE, y registrarla en Pey por medio del servidor. */
export default function FormularioClabe({
  tienda,
  alLigar,
  alOmitir,
}: {
  tienda: TiendaLocal;
  alLigar: (vista: TiendaVista) => void;
  alOmitir?: () => void;
}) {
  const [titular, setTitular] = useState("");
  const [entidad, setEntidad] = useState<"PERSON" | "BUSINESS">("PERSON");
  const [clabe, setClabe] = useState("");
  const [rfc, setRfc] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const digitos = limpiarClabe(clabe);
  const completa = digitos.length === 18;
  const valida = completa && clabeValida(digitos);

  // Propósito: mandar la CLABE al servidor; el servidor la vuelve a validar y la registra en Pey.
  async function ligar(e: React.FormEvent) {
    e.preventDefault();
    if (!valida || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch(`/api/tiendas/${tienda.id}/clabe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify({ titular, entidad, clabe: digitos, rfc, alias: tienda.nombre }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) {
        setError(datos.error ?? "No se pudo registrar la CLABE.");
        return;
      }
      // Se borra del formulario en cuanto Pey la tiene: no tiene por qué quedarse en pantalla.
      setClabe("");
      alLigar(datos.tienda as TiendaVista);
    } catch {
      setError("Sin conexión. Intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={ligar} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold text-gray-700">Titular de la cuenta</span>
        <input
          value={titular}
          onChange={(e) => setTitular(e.target.value)}
          autoComplete="name"
          placeholder="Como aparece en tu banco"
          className="rounded-2xl border-2 border-gray-200 px-4 py-3 text-lg focus:border-gray-900 focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de titular">
        {(
          [
            ["PERSON", "Persona"],
            ["BUSINESS", "Empresa"],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            aria-checked={entidad === valor}
            onClick={() => setEntidad(valor)}
            className={`rounded-2xl border-2 py-3 font-bold ${entidad === valor ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-700"}`}
          >
            {texto}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold text-gray-700">CLABE (18 dígitos)</span>
        <input
          value={agrupar(digitos)}
          onChange={(e) => setClabe(e.target.value.replace(/\D/g, "").slice(0, 18))}
          inputMode="numeric"
          autoComplete="off"
          placeholder="000 000 00000000000 0"
          className={`rounded-2xl border-2 px-4 py-3 font-mono text-xl tracking-wider focus:outline-none ${
            completa ? (valida ? "border-emerald-500" : "border-red-500") : "border-gray-200 focus:border-gray-900"
          }`}
        />
        <span className={`text-sm ${completa && !valida ? "font-bold text-red-700" : "text-gray-500"}`}>
          {completa
            ? valida
              ? "✓ CLABE correcta"
              : "El último dígito no cuadra: revisa que esté bien copiada."
            : `${digitos.length} de 18`}
        </span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold text-gray-700">RFC (opcional)</span>
        <input
          value={rfc}
          onChange={(e) => setRfc(e.target.value.toUpperCase().slice(0, 13))}
          autoComplete="off"
          className="rounded-2xl border-2 border-gray-200 px-4 py-3 text-lg uppercase focus:border-gray-900 focus:outline-none"
        />
      </label>

      {error && <p className="font-semibold text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={!valida || titular.trim().length < 3 || enviando}
        className="rounded-2xl bg-gray-900 py-4 text-lg font-black text-white disabled:opacity-40"
      >
        {enviando ? "Registrando en CoDi…" : "Ligar mi CLABE"}
      </button>
      {alOmitir && (
        <button type="button" onClick={alOmitir} className="py-2 font-bold text-gray-500">
          Lo hago después
        </button>
      )}
      <p className="text-xs text-gray-500">
        Tu CLABE se registra en CoDi a través de Pey. AlPeso solo guarda los últimos 4 dígitos.
      </p>
    </form>
  );
}
