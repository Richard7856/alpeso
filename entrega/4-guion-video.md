# Guion del video (máx. 3 min; objetivo ~2:45)

Lo que exigen las reglas: que se vea el flujo completo de un cobro CoDi **real**, desde que AlPeso genera el cobro hasta que reacciona al pago. No se exige calidad profesional.

**Idea central:** de cero a cobrar con CoDi, hablando, en menos de 3 minutos.

## Antes de grabar

- **Pantalla del vendedor:** AlPeso en un Android con grabación de pantalla (ajustes rápidos → "Grabar pantalla"), o en la laptop con QuickTime.
- **Celular que paga:** el tuyo, con la app de tu banco. Grábalo con otro celular o pide que te graben; si solo tienes uno, AlPeso va en la laptop.
- **CLABE de prueba de Pey:** tenla a la mano para teclearla. ⚠️ Confirma con Pey si un pago real a esa CLABE se completa y a dónde llega el dinero. Si no lo sabes, haz el pago real en la tienda demo (ver la escena 4).
- **Ensayo:** haz una corrida completa sin grabar. Esa tienda de ensayo queda creada y no pasa nada.
- **Precios por kilo:** al dictar, di los precios por kilo. Hoy el alta de tienda arma el catálogo por kilo; las piezas se ajustan después en Catálogo.
- **Navegador:** abre la app en Chrome, en una pestaña donde no hayas creado otra tienda, o usa el modo incógnito.

---

**0:00–0:15 · Quién y qué problema** (tu cara)
> "Soy Richard. Tuve una recaudería en la CDMX; hoy la lleva mi hermano. Con tres clientes a la vez la cuenta se pierde, el pilón se regala sin anotar y el 'pago recibido' no se oye. Hice AlPeso."

**0:15–0:50 · Tu tienda, hablando** (pantalla: alpeso.vercel.app/crear)
- Toca **Dictar** y di: *"Soy Rosa, tengo una frutería en el mercado de la colonia. Vendo jitomate a 28 el kilo, plátano a 22, limón a 35 y papa a 30."*
- Toca **✨ Armar mi tienda con IA**.
> "Le digo qué vendo, como se lo diría a un cliente, y la IA arma mi tienda: nombre, productos y precios."
- Quita algún producto sugerido que no vendas (tienen la marca "sugerido") y toca **Crear mi tienda**.

**0:50–1:15 · CoDi con tu CLABE** (misma pantalla)
- Escribe el titular y la CLABE de prueba, y toca **Ligar mi CLABE**.
> "AlPeso registra mi CLABE en CoDi con la API de Pey. El dinero llega directo a mi cuenta, sin comisión."
- Espera en la pantalla a que la barra llegue a **Listo para cobrar**. Se actualiza sola en unos 30–40 s; puedes cortar esa espera en la edición.
> "Ya está activa. Ya tengo tienda y ya cobro con CoDi."

**1:15–1:55 · Venta en el puesto con cobro real** (toca **Empezar a vender**)
- Toca **Jitomate → 1 kg**, toca el renglón y elige **Pilón 200 g**.
> "Se cobra un kilo, se entrega kilo doscientos. El pilón queda anotado."
- Toca **📲 A su cel**, escribe tu número y toca **Mandar cobro**.
- En el celular que paga, abre la notificación del banco y paga. **Que se vean las dos pantallas.**
- En AlPeso, la pantalla **se pone verde y vibra**.
> "No sonó nada: vibra y se pone verde. Sirve en el ruido del mercado y para vendedores sordos. El pago lo confirma el servidor con el webhook firmado de Pey."

**Si con la CLABE de prueba el pago no se completa:** abre alpeso.vercel.app/cobro (tienda demo, $0.01), toca **Cobrar con CoDi** y paga el QR con tu banco. Es igual de válido y garantiza el pago real en cámara.

**1:55–2:25 · El cliente le habla a la página** (celular)
- En AlPeso, entra a **Pedidos** y toca el link de tu tienda en línea (ahí también está **Copiar link para clientes**).
- Toca **🎤 Hablar** y di: *"quiero un kilo de jitomate y medio de plátano"*. El agente contesta en voz alta.
> "Sin WhatsApp ni app: el cliente le habla a la página, la IA arma el pedido y el total lo calcula el servidor. Paga con CoDi a su celular o al recoger."

**2:25–2:40 · Cierre del día**
- Abre **Ventas de hoy**.
> "CoDi y efectivo por separado, y cuánto pilón regalé hoy, en pesos."

**2:40–2:50 · Cierre**
> "AlPeso: de cero a cobrar con CoDi, hablando. Sin terminal, sin comisión, sin instalar nada."

---

**Al subirlo:** YouTube "No listado" o Google Drive con "cualquiera con el enlace". Prueba el enlace en una ventana de incógnito antes de entregarlo.
