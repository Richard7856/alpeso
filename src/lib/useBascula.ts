"use client";

// Conexión con una báscula Bluetooth (M5) usando Web Bluetooth.
// Solo existe en Chrome/Edge de Android y de computadora: en iPhone ningún
// navegador lo ofrece, así que ahí la app sigue funcionando con teclado.
//
// COMPONENTE PREVIO: adaptado del POS anterior (Richard7856/POS,
// src/hooks/useBluetoothScale.ts, commit 867aaf2). Ver src/lib/basculas.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { BASCULAS } from "@/lib/basculas";

export type EstadoBascula = "desconectada" | "conectando" | "conectada";

export interface Bascula {
  estado: EstadoBascula;
  // Última lectura en gramos; null mientras no llega ninguna.
  gramos: number | null;
  nombre: string | null;
  error: string | null;
  conectar: () => Promise<void>;
  desconectar: () => void;
}

// Propósito: engancharse al canal de peso de la báscula. Devuelve false si
// el aparato elegido no es de un modelo conocido.
async function escucharPeso(servidor: BluetoothRemoteGATTServer, alPesar: (gramos: number) => void): Promise<boolean> {
  for (const servicio of await servidor.getPrimaryServices()) {
    const modelo = BASCULAS.find((b) => b.servicio === servicio.uuid);
    if (!modelo) continue;
    const canales = await servicio.getCharacteristics();
    const canal = modelo.canal
      ? canales.find((c) => c.uuid === modelo.canal)
      : canales.find((c) => c.properties.notify || c.properties.indicate);
    if (!canal) continue;
    canal.addEventListener("characteristicvaluechanged", (evento) => {
      const valor = (evento.target as BluetoothRemoteGATTCharacteristic).value;
      if (!valor) return;
      const gramos = modelo.interpretar(new Uint8Array(valor.buffer, valor.byteOffset, valor.byteLength));
      // Los mensajes que no traen peso (estado, batería) se ignoran: se conserva la última lectura buena.
      if (gramos !== null) alPesar(gramos);
    });
    await canal.startNotifications();
    return true;
  }
  return false;
}

// Propósito: dar a la pantalla el peso en vivo de la báscula y los botones para conectarla.
export function useBascula(): Bascula {
  const [estado, setEstado] = useState<EstadoBascula>("desconectada");
  const [gramos, setGramos] = useState<number | null>(null);
  const [nombre, setNombre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aparato = useRef<BluetoothDevice | null>(null);

  // Propósito: dejar todo como "sin báscula". Un peso viejo en pantalla podría cobrarse por error.
  const limpiar = useCallback(() => {
    aparato.current = null;
    setEstado("desconectada");
    setGramos(null);
    setNombre(null);
  }, []);

  const conectar = useCallback(async () => {
    setError(null);
    if (!("bluetooth" in navigator)) {
      setError("Este navegador no puede usar básculas. Usa Chrome en Android o en computadora; en iPhone no se puede.");
      return;
    }
    try {
      setEstado("conectando");
      // Se listan todos los aparatos porque estas básculas no anuncian su
      // servicio; hay que declarar los servicios que se van a leer o el
      // navegador los bloquea aun estando conectado.
      const elegido = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BASCULAS.map((b) => b.servicio),
      });
      if (!elegido.gatt) throw new Error("sin conexión");
      const servidor = await elegido.gatt.connect();
      if (!(await escucharPeso(servidor, setGramos))) {
        servidor.disconnect();
        limpiar();
        setError(`"${elegido.name ?? "Ese aparato"}" no es una báscula que AlPeso sepa leer. Captura el peso con el teclado.`);
        return;
      }
      // Se apagó o se alejó: se avisa en vez de dejar el último peso congelado.
      elegido.addEventListener("gattserverdisconnected", () => {
        // Si el vendedor la desconectó a propósito, ya no es la báscula en uso y no hay nada que avisar.
        if (aparato.current !== elegido) return;
        limpiar();
        setError("Se desconectó la báscula.");
      });
      aparato.current = elegido;
      setNombre(elegido.name ?? "Báscula");
      setEstado("conectada");
    } catch (causa) {
      limpiar();
      // Cerrar la lista de aparatos sin elegir no es un error que haya que mostrar.
      if (causa instanceof DOMException && causa.name === "NotFoundError") return;
      setError("No se pudo conectar la báscula. Revisa que esté encendida y cerca.");
    }
  }, [limpiar]);

  const desconectar = useCallback(() => {
    const actual = aparato.current;
    limpiar();
    setError(null);
    actual?.gatt?.disconnect();
  }, [limpiar]);

  // Al salir de la pantalla se suelta la báscula para que otro teléfono pueda usarla.
  useEffect(() => () => aparato.current?.gatt?.disconnect(), []);

  return { estado, gramos, nombre, error, conectar, desconectar };
}
