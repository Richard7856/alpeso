# Declaración de componentes previos y de terceros

<!-- Para el campo "Declaración" del Portal (sección 9 de las reglas). -->

**Equipo:** [TU NOMBRE COMPLETO] (único integrante).

## Qué se construyó durante el Hackatón

Todo el código de AlPeso se escribió durante el Periodo de Construcción, en un repositorio nuevo. Su historial empieza el 6 de diciembre de 2026: https://github.com/Richard7856/alpeso. Eso incluye:

- la integración con CoDi a través del API de Pey: QR, push, CLABE por vendedor, webhooks y consulta de respaldo;
- la base de datos;
- la cuenta rápida, el pilón y el aviso de pago;
- la tienda en línea, los agentes con IA, la landing y la demo.

## Componentes previos propios

- **Lector de básculas Bluetooth.** Lo tomé de mi punto de venta anterior (repositorio `Richard7856/POS`, archivo `src/hooks/useBluetoothScale.ts`, commit `867aaf2`), anterior al Hackatón. Lo reutilicé así:
  - adapté los protocolos de los modelos Femmto BWS12 y Arboleaf QN-KS a gramos enteros y les añadí pruebas;
  - el modelo Assistrus B03H va con un formato sin confirmar.
- **Ideas y experiencia del negocio.** Del mismo punto de venta tomé solo ideas, no código; su arquitectura se descartó (ver `DECISIONS.md`, D-006). También viene de ahí mi experiencia como dueño de una recaudería, que hoy lleva mi hermano.

## Terceros

Servicios:
- **Pey**: API CoDi para cobros y registro de CLABE.
- **Supabase**: base de datos Postgres.
- **Vercel**: hospedaje.
- **Anthropic (API de Claude)**: el asistente del vendedor, el agente de la tienda en línea y la propuesta de catálogo.
- **Reconocimiento y síntesis de voz del navegador**: en Chrome los provee Google.

Librerías de código abierto, usadas según sus licencias:
- Next.js, React, Tailwind CSS, TypeScript
- `@supabase/supabase-js`, `@anthropic-ai/sdk`
- `standardwebhooks`, `qrcode`, `zod`
- Vitest y PGlite (solo pruebas)

**Herramientas de IA para desarrollar:** usé Claude Code (Anthropic) como asistente de programación y redacción. Las reglas no obligan a declararlo; lo menciono por transparencia.

**Otros concursos:** [CONFIRMAR] AlPeso no se ha presentado en otros programas o concursos.
