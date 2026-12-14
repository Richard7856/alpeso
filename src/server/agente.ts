// Ciclo de un agente con herramientas: Claude pide una herramienta, el servidor
// la ejecuta con SUS reglas (precios de la base, validaciones, tienda
// autorizada) y le devuelve el resultado, hasta que Claude contesta con texto.
// El agente nunca toca dinero ni guarda nada por su cuenta: las herramientas
// solo leen o arman PROPUESTAS que la persona confirma con un toque.
import "server-only";

import Anthropic from "@anthropic-ai/sdk";

export const MODELO_AGENTE = "claude-opus-5-5";

// Topes: una conversación de puesto es corta. Sin tope, alguien podría mandar
// un historial enorme y cada mensaje costaría como un libro.
export const MAX_TURNOS_HISTORIAL = 16;
export const MAX_LETRAS_MENSAJE = 1500;
// Vueltas de herramienta por mensaje: si a la sexta no terminó, algo se ciclo.
const MAX_VUELTAS = 6;

export interface MensajeChat {
  rol: "persona" | "agente";
  texto: string;
}

export interface Herramienta {
  definicion: Anthropic.Tool;
  // Devuelve texto (normalmente JSON) para Claude. Un error de validación se
  // devuelve como texto también: así Claude lo corrige en vez de rendirse.
  ejecutar: (entrada: Record<string, unknown>) => Promise<string>;
}

// Propósito: una llamada al modelo. Inyectable para probar el ciclo sin red ni costo.
export type LlamarModelo = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

// Propósito: cliente real de Anthropic, o null si el servidor no tiene llave.
export function modeloReal(): LlamarModelo | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  // 45 s y un reintento: la persona está esperando la respuesta en el celular.
  const cliente = new Anthropic({ timeout: 45_000, maxRetries: 1 });
  return (params) => cliente.messages.create(params);
}

// Propósito: revisar el historial que manda el navegador. Solo texto y roles
// conocidos: nada de bloques de herramienta inventados por el cliente.
export function validarHistorial(entrada: unknown): MensajeChat[] | string {
  if (!Array.isArray(entrada) || entrada.length === 0) return "Escribe o di algo.";
  const recientes = entrada.slice(-MAX_TURNOS_HISTORIAL);
  const mensajes: MensajeChat[] = [];
  for (const crudo of recientes) {
    const m = crudo as Partial<MensajeChat> | null;
    if ((m?.rol !== "persona" && m?.rol !== "agente") || typeof m.texto !== "string") {
      return "Mensaje inválido.";
    }
    const texto = m.texto.trim().slice(0, MAX_LETRAS_MENSAJE);
    if (texto) mensajes.push({ rol: m.rol, texto });
  }
  // La API exige que la conversación empiece con la persona y termine con ella.
  while (mensajes.length && mensajes[0].rol !== "persona") mensajes.shift();
  if (!mensajes.length || mensajes[mensajes.length - 1].rol !== "persona") return "Escribe o di algo.";
  return mensajes;
}

// Propósito: correr el ciclo de herramientas y devolver la respuesta final en texto.
export async function correrAgente(opciones: {
  modelo: LlamarModelo;
  instrucciones: string;
  historial: MensajeChat[];
  herramientas: Herramienta[];
}): Promise<string> {
  const porNombre = new Map(opciones.herramientas.map((h) => [h.definicion.name, h]));
  const mensajes: Anthropic.MessageParam[] = [];
  // Dos mensajes seguidos del mismo rol se juntan: la API pide que alternen.
  for (const m of opciones.historial) {
    const rol = m.rol === "persona" ? "user" : "assistant";
    const ultimo = mensajes[mensajes.length - 1];
    if (ultimo?.role === rol) ultimo.content = `${ultimo.content as string}\n${m.texto}`;
    else mensajes.push({ role: rol, content: m.texto });
  }

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const respuesta = await opciones.modelo({
      model: MODELO_AGENTE,
      max_tokens: 4000,
      // Razonamiento corto: es una conversación de mostrador y la persona espera.
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
      system: opciones.instrucciones,
      tools: opciones.herramientas.map((h) => h.definicion),
      messages: mensajes,
    });

    if (respuesta.stop_reason === "refusal") {
      return "No puedo ayudarte con eso. Pregúntame de tu tienda, tus ventas o tus productos.";
    }

    const usos = respuesta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (respuesta.stop_reason !== "tool_use" || usos.length === 0) {
      const texto = respuesta.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return textoPlano(texto) || "Listo.";
    }

    // El turno del asistente va completo (con su razonamiento): la API lo pide
    // para continuar después de una herramienta.
    mensajes.push({ role: "assistant", content: respuesta.content });
    const resultados: Anthropic.ToolResultBlockParam[] = [];
    for (const uso of usos) {
      const herramienta = porNombre.get(uso.name);
      let contenido: string;
      let esError = false;
      try {
        contenido = herramienta
          ? await herramienta.ejecutar((uso.input ?? {}) as Record<string, unknown>)
          : `No existe la herramienta ${uso.name}.`;
        esError = !herramienta;
      } catch (error) {
        console.error("[agente] herramienta falló", { nombre: uso.name, error });
        contenido = "La herramienta falló. Dile a la persona que lo intente en un momento.";
        esError = true;
      }
      resultados.push({ type: "tool_result", tool_use_id: uso.id, content: contenido, is_error: esError });
    }
    mensajes.push({ role: "user", content: resultados });
  }
  return "Me enredé con esa petición. ¿Me la dices de otra forma?";
}

// Propósito: quitar formato markdown de la respuesta. El chat la muestra como
// texto simple y el celular la lee en voz alta: los ** o # saldrían tal cual.
export function textoPlano(texto: string): string {
  return texto
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .trim();
}

// Propósito: describir un error de Anthropic en el log sin tirar la petición.
export function registrarErrorModelo(donde: string, error: unknown): void {
  if (error instanceof Anthropic.RateLimitError) {
    console.warn(`[${donde}] límite de peticiones de Anthropic`);
  } else if (error instanceof Anthropic.APIError) {
    console.error(`[${donde}] error de Anthropic`, { status: error.status, mensaje: error.message });
  } else {
    console.error(`[${donde}] error del agente`, error);
  }
}
