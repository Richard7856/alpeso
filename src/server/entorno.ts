// Único lugar que lee secretos del entorno. "server-only" hace que el build
// falle si algún componente del navegador llega a importar este archivo:
// así la API key de Pey no puede terminar en el JavaScript que baja el celular.
import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Dependencias } from "./cobros";
import { crearClientePey } from "./pey";
import type { BaseDeDatos } from "./tipos";

// Propósito: leer una variable obligatoria y fallar con un mensaje que diga cuál falta.
function requerida(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}. Revisa .env.example.`);
  return valor;
}

// Propósito: base de datos real. Usa la llave service_role, que salta RLS:
// por eso solo puede existir en el servidor.
function crearBaseSupabase(): BaseDeDatos {
  const cliente = createClient(requerida("SUPABASE_URL"), requerida("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async rpc<T>(funcion: string, argumentos: Record<string, unknown>): Promise<T> {
      const { data, error } = await cliente.rpc(funcion, argumentos);
      if (error) throw new Error(`Supabase ${funcion}: ${error.message}`);
      return data as T;
    },
  };
}

let base: BaseDeDatos | null = null;

// Propósito: reutilizar un solo cliente de base entre peticiones del mismo proceso.
export function obtenerBase(): BaseDeDatos {
  base ??= crearBaseSupabase();
  return base;
}

// Propósito: armar las dependencias reales de la lógica de cobro.
export function obtenerDependencias(): Dependencias {
  const limite = process.env.CODI_LIMITE_CENTAVOS;
  return {
    db: obtenerBase(),
    pey: crearClientePey({
      apiKey: requerida("PEY_API_KEY"),
      baseUrl: process.env.PEY_BASE_URL || "https://api.pey.mx",
    }),
    ahora: () => new Date(),
    limiteCentavos: limite ? Number.parseInt(limite, 10) : null,
  };
}

// Propósito: secreto con el que se verifica la firma de los webhooks de Pey.
export function obtenerSecretoWebhook(): string {
  return requerida("PEY_WEBHOOK_SECRET");
}
