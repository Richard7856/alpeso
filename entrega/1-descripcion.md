# AlPeso — cobro por peso con CoDi para tianguis y recauderías

<!-- Para el campo "Nombre y descripción" del Portal. Máximo 500 palabras. -->

## El problema

Tuve una recaudería en la CDMX; hoy la lleva mi hermano y conozco su operación por dentro. En un puesto que vende por kilo pasa esto todos los días:

- Tres clientes preguntan precios a la vez y se pierde la cuenta de quién lleva qué.
- Con más de cinco productos, buscar uno por uno es lento.
- El pilón (se cobra un kilo, se entrega más) es dinero regalado que nadie cuenta.
- En el mercado el sonido de "pago recibido" no se oye, y un vendedor sordo no lo oye nunca.

Un QR solo no hace que un vendedor cambie de sistema. AlPeso junta cuenta rápida, cobro CoDi sin comisión y control del pilón en un link, sin instalar nada.

## Qué hace

- **Cuenta rápida:** botones grandes con los productos del puesto, peso por báscula Bluetooth o teclado, y varias cuentas abiertas a la vez (Cliente 1, 2, 3) con su total siempre visible.
- **Pilón anotado:** cada renglón guarda lo cobrado y lo entregado. El cobro sale de lo cobrado y el corte del día dice cuánto pilón se regaló, en pesos.
- **Aviso de pago sin sonido:** el celular vibra con un patrón distinto para pagado y no pagado, y la pantalla completa se pone verde o roja con el monto grande.
- **Arranca hablando:** el vendedor dice qué vende y a cuánto, la IA propone el catálogo y él lo confirma.
- **Tienda en línea por voz:** cada tienda tiene un link donde el cliente le habla a la página (sin WhatsApp ni app); un agente con IA arma el pedido con los precios del puesto y el total lo calcula el servidor.
- Además: ticket por WhatsApp, corte de caja y un asistente que responde por voz.

## Cómo usa el API de Pey

- **QR CoDi** (`POST /codi/qr`) por el monto exacto que calcula el servidor, con `numRef` propio, expiración mínima y `metadata` para rastrear cada cobro.
- **CoDi push** (`POST /codi/pn`): el vendedor escribe el celular del cliente y el cobro le llega como notificación de su banco. Del número solo se guardan los últimos 4 dígitos.
- **CLABE de cada vendedor** (`POST /bank-account`, `GET /bank-account/{id}` y el webhook `bank.account.updated`): cada cobro usa su `bankAccountId` y el dinero llega directo a su cuenta.
- **Webhooks** `codi.qr.payment_received` y `codi.pn.payment_received`: se verifica la firma (Standard Webhooks) y se deduplica por `webhook-id` y por `transactionId`, así que un evento repetido no marca ni cobra dos veces.
- **Plan B:** si el webhook no llega, el servidor consulta `GET /transaction/codi/qr/{id}` o `GET /transaction/{id}`.
- La API key vive solo en el servidor, los montos van en centavos enteros y "pagado" lo decide el backend, nunca el celular.

## Para quién

Puestos de tianguis, recauderías y fruterías que venden por peso y hoy cobran en efectivo o con terminal y comisión.
