# AlPeso — brief para Claude Code

> Entrega: Hackatón México (CoDi vía Pey API). Demo el **12 dic 2026**. Hoy: 6 dic. Quedan 6 días y pocas horas reales (HDI es el trabajo principal de Richard). Recortar es parte del plan.

## Qué es

Cobro por peso para tianguis y recauderías. Arma la cuenta rápido con varios clientes a la vez, calcula con **pilón** (se cobra 1.0 kg, se entrega 1.2 kg) y cobra con **CoDi** vía Pey API. Avisa el pago **sin sonido** (vibración + pantalla completa verde/roja + monto grande) para mercados ruidosos y personas sordas.

## Problema (lo vivió el fundador en un POS propio)

- Con más de 5 productos, agregar uno por uno y buscar se vuelve lento.
- Con 3+ clientes preguntando precios y disponibilidad a la vez, se pierde la cuenta.
- El cliente repite las cantidades al final, cuando ya se pesó todo.
- Solo generar un QR no es motivo para cambiar de sistema. El valor es: **cuenta rápida + cobro sin comisión + control del pilón**.

## Reglas de trabajo (leer primero)

1. **Primero, auditoría de solo lectura** del POS existente (M0). Entregar un informe corto y esperar confirmación antes de tocar código.
2. **Cambio complejo** (multi-archivo, módulo nuevo, arquitectura): explicar enfoque y riesgos ANTES de escribir y esperar el OK de Richard.
3. **Comentarios:** el POR QUÉ, nunca el qué. Cada función lleva una línea de propósito.
   - Mal: `// recorre los productos`. Bien: `// filtramos productos sin precio: el cobro por kg falla si price_per_kg es null`.
4. **Al explicar código**, en este orden: 1) qué puede fallar, 2) qué hace cada bloque, 3) por qué esta solución, 4) cómo conecta con el sistema.
5. Richard quiere entender, no solo recibir: cuando pregunte "por qué" o "cómo funciona", explicar desde primeros principios con analogías de n8n, APIs y WhatsApp.
6. **No inventar la API de Pey.** Leer `https://docs.pey.mx` (openapi.json y changelog) y usar eso, no resúmenes de segunda mano.
7. **Transparencia sobre código previo:** antes de empezar, `git tag pre-hackathon-baseline`. La entrega debe poder mostrar qué existía y qué se construyó en el hackatón.
8. Si ves un hueco o una mejor opción, dilo (máx. 2-3 objeciones, las que más pesan). Si la idea es buena, avanza.
9. Separar hecho, estimación y opinión. No inventar cifras.

## Seguridad (no negociable)

- La API key de Pey y el secreto del webhook viven **solo en el backend** (`.env`). Nunca en el frontend, nunca en el repo. Incluir `.gitignore` y un `.env.example` sin valores.
- Verificar la **firma del webhook** (Standard Webhooks) y **deduplicar por `webhook-id`**: el mismo evento puede llegar dos veces y no debe marcar ni cobrar dos veces.
- Montos en **enteros (centavos)**; pesos en gramos enteros. Nunca floats para dinero.
- El estado de pago lo decide el backend (webhook o consulta a Pey), nunca el cliente.
- Verificar en la documentación de Pey el límite por operación de CoDi (referencia: 1,500 UDIS por operación/día; **por confirmar**) y mostrar un mensaje claro si una cuenta lo excede.

## Arquitectura (supuestos — M0 los confirma o corrige)

- Web app en Chrome Android, **sin instalar nada** (un link). iOS queda fuera para la demo.
- Backend propio con URL pública (necesaria para recibir webhooks).
- Estado de pago: `abierta → esperando_pago → pagada | fallida | cancelada`.
- Plan B si el webhook falla en la demo: consultar `GET /transaction/codi/qr/{id}` cada pocos segundos.
- Endpoints de Pey a verificar contra openapi.json: `POST /codi/qr`, `POST /codi/pn`, `GET /transaction/codi/qr/{id}`, `GET /transaction/{id}`. Eventos: `codi.qr.payment_received`, `codi.pn.payment_received`. Notas de terceros (**no verificadas**): un cobro sin `numRef` puede ser rechazado por el banco.

## Módulos y criterio de "terminado"

**M0 — Auditoría + baseline.** Terminado = informe de 1 página: stack, qué módulos funcionan hoy, cómo lee la báscula (BLE vs Bluetooth clásico/serial), qué se reutiliza, qué se descarta. Tag `pre-hackathon-baseline` creado.

**M1 — Gate de Pey (primero, antes de todo lo demás).** Terminado = se genera un QR por $0.01 real, se paga desde una app bancaria real, llega el webhook con firma válida, el ticket pasa a `pagada`, y reenviar el mismo webhook no duplica nada.

**M2 — Cuenta rápida.**
- Botones grandes de los 12-20 productos más vendidos con precio/kg, sin pasar por el buscador (el buscador queda como respaldo).
- Teclado numérico grande para los kg; un renglón se agrega en 2 toques.
- **Varias cuentas abiertas a la vez** (Cliente 1, 2, 3) con total siempre visible.
- Terminado = armar una cuenta de 6 productos en un tiempo claramente menor que con el flujo actual, medido con el mismo pedido en ambos flujos.

**M3 — Pilón.** Cada renglón guarda `kg_entregados`, `kg_cobrados` y `pilon_kg = entregados − cobrados`. El monto sale de lo cobrado. Terminado = resumen del día con kg de pilón regalados y su valor en pesos.

**M4 — Aviso silencioso de pago.**
- Vibración con patrón distinto para pagado y fallido, más pantalla completa verde/roja con el monto grande.
- Mantener la pantalla encendida (Wake Lock) mientras hay cobros pendientes.
- Terminado = en un Android real, con el sonido apagado, el vendedor percibe el pago sin mirar el historial. **Verificar en el dispositivo:** la vibración y el Wake Lock dependen del navegador.

**M5 — Báscula en celular.** Solo si M0 confirma que la lectura funciona en Chrome Android (Web Bluetooth = BLE). Si la báscula usa Bluetooth clásico/serial, probablemente solo funciona en computadora: entonces se demuestra en computadora y se dice así. Terminado = el peso entra solo al renglón.

**M6 — Dictado de la cuenta completa (recortar primero si falta tiempo).** El vendedor dicta la cuenta entera ("dos kilos de jitomate, kilo y medio de cebolla, tres limones") y la app la convierte en una lista editable contra su catálogo; siempre se confirma en pantalla antes del cobro. Terminado = cuentas dictadas en ruido real se corrigen en menos pasos que capturarlas a mano.

**M7 — Entrega.** README (qué es, cómo correrlo, qué existía antes), video/demo de 90 s, nota de límites.

## Orden de recorte si falta tiempo

M6 → M5 → (nunca M1–M4). M1 a M4 son la demo.

## Plan por día

| Día | Qué | Hecho cuando |
|---|---|---|
| Lun 7 | M0 + M1 | Cobro real de $0.01 y webhook verificado |
| Mar 8 | M2 + M3 | Cuenta múltiple con pilón y cobro desde el ticket |
| Mié 9 | M4 + estados/idempotencia | Aviso silencioso en un Android real; prueba 1 en recaudería |
| Jue 10 | M5 (si pasa M0) + arreglos de la prueba | Báscula en renglón o decisión de mostrarla en computadora |
| Vie 11 | M6 si hay tiempo; si no, pulido. **Congelar funciones al terminar el día** | Demo ensayada |
| Sáb 12 | README, video, entrega | Enviado (con holgura) |

## Prueba con usuarios reales

El hermano de Richard tiene recauderías en CDMX. Mandarles el link y pedir una prueba con una cuenta real de 6+ productos, cronometrando el flujo viejo y el nuevo. Ojo: una recaudería no es un tianguis (menos clientes simultáneos y sin ruido de mercado); anotarlo como limitación al presentar.

## Demo de 90 segundos

Producto en la báscula (o teclado) → total con pilón → varias cuentas abiertas → QR CoDi → pago real de $0.01 → el celular vibra y la pantalla se pone verde, sin sonido → "ventas de hoy" con el pilón regalado.

## Pendiente por confirmar (no asumir)

- Si la lectura de báscula funcionó en computadora o en celular, y en qué navegador.
- Reglas oficiales del hackatón: si permiten partir de código previo y qué criterios evalúa el jurado.
- Si Pey tiene sandbox; si no, el gate de M1 es el cobro real de $0.01.
- Disponibilidad del nombre "AlPeso" (dominio, Instagram, marca).
- Horas reales de Richard hasta el 12 dic.
