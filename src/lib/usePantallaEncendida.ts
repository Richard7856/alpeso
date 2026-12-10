"use client";

import { useEffect } from "react";

// Propósito: mantener la pantalla encendida mientras hay cobros pendientes.
// Si el celular se bloquea, el navegador deja de preguntar al servidor y el
// aviso de pago nunca llega; por eso se pide el "Wake Lock" mientras se espera.
export function usePantallaEncendida(activo: boolean): void {
  useEffect(() => {
    if (!activo || !("wakeLock" in navigator)) return;
    let centinela: WakeLockSentinel | null = null;
    let vigente = true;

    const pedir = async () => {
      // El navegador solo lo concede con la página al frente, y no hace falta pedir dos.
      if (document.visibilityState !== "visible" || (centinela && !centinela.released)) return;
      try {
        const nuevo = await navigator.wakeLock.request("screen");
        if (vigente) centinela = nuevo;
        else void nuevo.release().catch(() => {});
      } catch {
        // Batería baja o ahorro de energía: el teléfono lo niega. Se sigue sin él.
      }
    };

    // El navegador suelta el permiso al cambiar de app (por ejemplo, al abrir
    // WhatsApp): hay que pedirlo otra vez al regresar.
    const alVolver = () => void pedir();

    void pedir();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vigente = false;
      document.removeEventListener("visibilitychange", alVolver);
      void centinela?.release().catch(() => {});
    };
  }, [activo]);
}
