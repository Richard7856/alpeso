# AlPeso

Cobro por peso con CoDi para tianguis y recauderías. Arma la cuenta rápido con varios clientes a la vez, anota el pilón y cobra con CoDi mediante el API de Pey, por QR o directo al celular del cliente. El aviso de pago llega sin sonido: vibra y la pantalla se pone verde.

Proyecto para el Hackatón México 2026.

- **App:** https://alpeso.vercel.app (Chrome para Android; sin instalar nada)
- **Tienda en línea de ejemplo:** https://alpeso.vercel.app/t/00000000-0000-4000-8000-000000000001
- **Landing:** https://alpeso.vercel.app/idea
- **Demo animada (simulación):** https://alpeso.vercel.app/demo
- **Materiales de la entrega:** carpeta [`entrega/`](entrega/)

## Cómo usa el API de Pey

| Qué | Endpoint o evento | Código |
|---|---|---|
| QR CoDi por el monto que calcula el servidor | `POST /codi/qr` | `src/server/pey.ts`, `src/server/cobros.ts` |
| Cobro al celular (CoDi push) | `POST /codi/pn` | ídem |
| CLABE de cada vendedor | `POST /bank-account`, `GET /bank-account/{id}`, `bank.account.updated` | `src/server/tiendas.ts`, `src/server/webhook.ts` |
| Pago recibido | `codi.qr.payment_received`, `codi.pn.payment_received` | `src/server/webhook.ts` |
| Plan B si el webhook no llega | `GET /transaction/codi/qr/{id}`, `GET /transaction/{id}` | `src/server/cobros.ts` |

**Reglas de seguridad:**
- La API key y el secreto del webhook viven solo en el servidor.
- La firma del webhook se verifica (Standard Webhooks) y se deduplica por `webhook-id` y por `transactionId`.
- Los montos van en centavos enteros y los pesos en gramos enteros.
- El estado "pagado" lo decide la base de datos (`registrar_pago`), nunca el navegador.

## Arquitectura

- **Next.js 16 (App Router) + React 19 + Tailwind 4**, desplegado en Vercel.
- **Supabase (Postgres).** La lógica de dinero vive en funciones SQL (`supabase/migrations/`), que solo puede llamar el servidor (`service_role`).
- **Cuentas abiertas en el celular** (localStorage). El servidor entra al cobrar: recibe producto y gramos y calcula el total con sus propios precios.
- **IA (Claude, API de Anthropic)** para el asistente del vendedor, el agente de la tienda en línea y la propuesta de catálogo. La IA no decide totales ni pagos.
- **Voz y báscula:** la voz usa el reconocimiento y la síntesis de voz del navegador; la báscula usa Web Bluetooth.

Las decisiones y sus razones están en [`DECISIONS.md`](DECISIONS.md).

## Correrlo localmente

Sin llaves reales: un servidor de prueba imita a Supabase y a Pey con Postgres en memoria.

```bash
npm install
```

```bash
npm run servidor:local
```

```bash
npm run dev:local
```

Abre http://localhost:3211. Para simular que alguien pagó un cobro, abre `http://127.0.0.1:54399/pagar/<id>`, donde `<id>` es `local1`, `local2`… para QR o `localpn1`… para push.

Con llaves reales: copia `.env.example` a `.env` y llena los valores. Luego aplica las migraciones de `supabase/migrations/` en orden y corre `npm run dev`.

## Pruebas

```bash
npm test
```

Son 107 pruebas con Postgres en memoria y un Pey simulado. Cubren pago por webhook, webhook duplicado, webhook más consulta sin doble conteo, monto distinto, push, límites e inventario.

## Qué existía antes del Hackatón

Este repositorio es nuevo: su historial empieza el 6 dic 2026. Lo único que viene de código previo del autor es el lector de básculas Bluetooth. Se adaptó del POS anterior (`Richard7856/POS`, `src/hooks/useBluetoothScale.ts`, commit `867aaf2`) a gramos enteros y con pruebas. El detalle completo está en [`entrega/3-declaracion.md`](entrega/3-declaracion.md).

## Límites

- La vibración, el Wake Lock y la báscula dependen de Chrome para Android. En iPhone el aviso es solo visual.
- CoDi push solo llega si el celular del pagador está registrado en CoDi con su banco.
- "No pagado" se avisa al vencer el cobro (6 min).
- Pey no tiene reembolsos: las devoluciones van en efectivo y se restan del corte.
- La báscula está probada con una báscula simulada. La voz no está probada en el ruido real de un mercado.
