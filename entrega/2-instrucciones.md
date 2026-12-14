# Instrucciones para probar AlPeso

<!-- Para el campo "Instrucciones" del Portal. Máximo 1000 palabras. -->

**Demo pública:** https://alpeso.vercel.app — sin cuenta ni contraseña. Funciona mejor en **Chrome para Android**. En computadora también funciona; la vibración y la báscula Bluetooth solo están en Chrome Android.

Al abrir el link entras a la **Recaudería demo**, una tienda de prueba abierta. Los cobros CoDi son **reales**: se generan con el API de Pey en producción y el dinero llega a la cuenta del equipo. Para probar un pago, usa montos mínimos como $0.01.

## 1. Cobro CoDi real por $0.01 (2 minutos)

1. Abre https://alpeso.vercel.app/cobro. El monto ya viene en $0.01.
2. Toca **Cobrar con CoDi**. El servidor pide el QR a Pey (`POST /codi/qr`).
3. Escanéalo con la app de tu banco (opción CoDi) y paga.
4. En segundos, la pantalla se pone **verde** con el monto y el celular vibra. El pago lo confirma el webhook de Pey con firma verificada. Si el webhook tardara, el servidor consulta a Pey por su cuenta.

## 2. Cuenta rápida con pilón y varios clientes

1. En https://alpeso.vercel.app toca **Jitomate**, luego **1 kg**: el renglón entra en 2 toques.
2. Toca el renglón y en **Pilón** elige **200 g**: se cobra 1 kg, se entregan 1.2 kg y la diferencia queda anotada como pilón.
3. Toca **+** para abrir otra cuenta (Cliente 2) y agrega otro producto. Cada cuenta tiene su total y puedes cambiar entre ellas.
4. Toca **Cobrar con CoDi**. Con **Seguir atendiendo** el cobro queda pendiente mientras atiendes otra cuenta; cuando se paga, una pantalla verde interrumpe con el nombre de la cuenta y el monto.
5. Para cobrar sin QR, toca **📲 A su cel** y escribe el celular (10 dígitos) de quien paga. Le llega el cobro como notificación de su banco (**CoDi push**, `POST /codi/pn`). Ese celular debe estar registrado en CoDi con su banco.
6. **Efectivo** cierra la cuenta sin CoDi. **Ventas de hoy** muestra CoDi y efectivo por separado y el pilón regalado en pesos.

Sin báscula a la mano, el peso se escribe con el teclado. **Dictar cuenta** permite decir "dos kilos de jitomate y uno de cebolla"; siempre se revisa antes de agregar.

## 3. Tienda en línea: el cliente le habla a la página

1. Abre https://alpeso.vercel.app/t/00000000-0000-4000-8000-000000000001 (la tienda en línea de la Recaudería demo).
2. Toca **🎤 Hablar** y di, por ejemplo, "quiero un kilo de jitomate y medio de cebolla". Un agente con IA arma el pedido y contesta en voz alta. También se puede escribir o tocar los productos.
3. Escribe tu nombre y elige cómo pagar:
   - **Pagar con CoDi en mi celular**: escribe tu número y te llega el cobro push.
   - **Pagar con QR CoDi**.
   - **Pedir y pagar al recoger**.
4. La pantalla del pedido cambia sola a verde cuando llega el pago.
5. El vendedor ve el pedido en https://alpeso.vercel.app/pedidos.

## 4. Crear tu propia tienda (opcional)

1. Abre https://alpeso.vercel.app/crear y di o escribe qué vendes y a cuánto ("jitomate a 28 el kilo, plátano a 22, limón a 35").
2. Revisa lo que propone la IA y guarda.
3. Liga una CLABE: se registra en Pey y la pantalla muestra en vivo cuando Banxico la activa (puede tardar hasta 5 días hábiles; mientras tanto la tienda cobra en efectivo). También se hace después en **Mi tienda**.
4. Tu tienda en línea queda en su propio link.

La llave de tu tienda se guarda en ese navegador: solo ese celular puede venderle.

## 5. Asistente

En https://alpeso.vercel.app/asistente pregunta en voz alta "¿cuánto vendí hoy?" o "¿qué me queda de aguacate?". Responde con los datos de la tienda. Si propone un cambio de precio o existencia, el vendedor lo confirma antes de guardar.

## Límites conocidos

- La vibración, el Wake Lock y la báscula Bluetooth dependen de Chrome para Android. En iPhone el aviso es solo visual.
- El reconocimiento de voz es el del navegador y necesita internet y permiso de micrófono.
- CoDi push solo llega si el celular del pagador está registrado en CoDi con su banco.
- "No pagado" se avisa cuando el cobro vence (6 minutos), porque CoDi no manda evento de rechazo.
- Pey no tiene reembolsos: las devoluciones se entregan en efectivo y se restan del corte.
- Báscula probada con una báscula simulada; los modelos soportados vienen del POS previo del autor (ver declaración).

## Para revisar el código

- Repositorio público: https://github.com/Richard7856/alpeso
- Integración con Pey: `src/server/pey.ts`, `src/server/cobros.ts`, `src/server/webhook.ts` y `supabase/migrations/`.
- Pruebas: `npm test` (107 pruebas, con Postgres en memoria y un Pey simulado).
