# DECISIONS — AlPeso

## D-001 — El producto es "cuenta rápida + cobro CoDi", no solo el cobro
**Contexto:** otros equipos ya hacen "monto → QR → pago confirmado". Un vendedor tiene QR de su banco y no cambia de sistema solo por eso. El dolor real que vivió el fundador es armar la cuenta con varios clientes a la vez.
**Decisión:** el centro es capturar cuentas rápido (botones, varias cuentas abiertas, pilón) y cobrar con CoDi sin comisión.
**Alternativas:**
- Solo cobro CoDi: sin razón de cambio frente al QR del banco.
- POS completo con inventario: Abarpay ya cubre catálogo/inventario/corte, y no cabe en 6 días.
- Tanda/cobranza grupal: se traslapa con Coperacha.
**Riesgos:** que el vendedor no cambie de hábito aunque sea más rápido; la adopción no se puede probar antes del 12 dic.
**Mejoras:** pedidos por peso con anticipo y ajuste al pesar; reportes de mermas y pilón.

## D-002 — Reusar el POS propio, con transparencia
**Contexto:** ya existe un POS web que lee una báscula de cocina por Bluetooth.
**Decisión:** usarlo como base, con tag `pre-hackathon-baseline` y README que separe lo previo de lo nuevo.
**Alternativas:** reescribir desde cero (tiempo que no hay); ocultar lo previo (riesgo reputacional ante el jurado).
**Riesgos:** las reglas del hackatón podrían limitar código previo (por confirmar); deuda técnica del POS.
**Mejoras:** modularizar la captura de cuenta para reusarla en otros giros.

## D-003 — Voz después de botones y cuentas múltiples
**Contexto:** dictar un renglón ahorra poco; dictar la cuenta completa al final sí ahorra, porque el cliente repite cantidades. Pero la voz falla con ruido y con frases como "kilo y cuarto".
**Decisión:** M6 (dictado) es la primera cosa que se recorta; siempre se confirma en pantalla antes de cobrar.
**Alternativas:** voz como entrada principal (frágil, no sirve a personas sordas); sin voz (se pierde un diferenciador).
**Riesgos:** reconocimiento de voz depende de internet y del navegador; un producto mal interpretado es un cobro mal hecho.
**Mejoras:** vocabulario del catálogo del vendedor como contexto; medir tasa de correcciones.

## D-004 — Aviso de pago silencioso (vibración + pantalla)
**Contexto:** mercados ruidosos y personas sordas; el sonido no es confiable.
**Decisión:** patrones de vibración distintos para pagado/fallido, pantalla completa verde/roja con monto grande y Wake Lock.
**Alternativas:** sonido (ruido); clave Morse (curva de aprendizaje, sin ventaja clara sobre patrones simples); notificaciones push (requiere instalación/permisos).
**Riesgos:** la vibración y el Wake Lock dependen de Chrome Android y no están en iOS; hay que probar en un dispositivo real.
**Mejoras:** accesorio con pulsera vibratoria; modo de prueba para que el vendedor sienta cada patrón.

## D-005 — Seguridad del cobro
**Decisión:** API key y secreto de webhook solo en backend; firma verificada; deduplicación por `webhook-id`; montos en centavos; consulta a Pey como plan B si el webhook falla.
**Alternativas:** confiar en el cliente para marcar "pagado" (descartada: cualquiera podría falsear un pago).
**Riesgos:** webhooks requieren URL pública y pueden retrasarse; el plan B de consulta añade carga.
**Mejoras:** conciliación diaria contra el listado de transacciones de Pey.

## D-006 — Repo nuevo e independiente; el POS es solo referencia (reemplaza D-002)
**Contexto:** la auditoría M0 (6 dic) mostró que el POS previo (`Richard7856/POS`) no tiene backend propio, guarda dinero en floats y deja que el navegador decida que una venta se pagó. Richard aclaró que AlPeso es un proyecto aparte: el POS solo sirve para no partir de cero en ideas.
**Decisión:** AlPeso nace en un repo nuevo, sin historial del POS y sin tag `pre-hackathon-baseline`. Lo que se tome del POS (por ejemplo el lector de báscula BLE) se copia de forma explícita y se nombra en el README.
**Alternativas:** repo nuevo con el historial del POS y tag (más trazabilidad, pero arrastra módulos que no se usan); rama dentro del POS (riesgo de desplegar cambios a las tiendas).
**Riesgos:** sin tag, la separación "previo vs. hackatón" depende de que el README lo diga con honestidad; las reglas del hackatón sobre código previo siguen por confirmar.
**Mejoras:** anotar en cada commit que copie código del POS el archivo y commit de origen.

## D-007 — Reglas del hackatón leídas (7 dic): qué cambia el plan
**Contexto:** se leyó `hackatonmexico.com/reglas` (versión del 4 nov 2026). Resuelve el pendiente "reglas oficiales".
**Hechos:**
- **La postulación y la entrega cierran el 15 dic a las 23:59 (CDMX)** en `pey.build`; resultados el 19 dic. Un proyecto no postulado al cierre no se puede entregar aunque esté terminado. (Releído el 13 dic: el 7 dic se anotaron 10 y 12 dic; hoy la página dice 15.)
- Código previo permitido si se declara (qué existía y qué se construyó). La integración con CoDi debe ser nueva. Un punto de venta que integra el API está permitido de forma explícita.
- Entrega obligatoria: descripción (máx. 500 palabras), demo pública sin invitación, video de máx. 3 min con el cobro completo, declaración de componentes previos, instrucciones de prueba (máx. 1000 palabras), lista de integrantes. Repo opcional.
- Criterios: uso de CoDi y del API 30 %, impacto 25 %, ejecución técnica 15 %, experiencia y diseño 15 %, originalidad 15 %.
- Tras el cierre no se despliegan cambios sustanciales hasta los resultados (19 dic).
**Decisión:** postular cuanto antes (hecho el 13 dic, según Richard); el video se graba de 90 s pero puede llegar a 3 min.
**Riesgos:** Abarpay (punto de venta con CoDi para tienditas) ya ganó un hackatón previo de la misma serie: en originalidad hay que mostrar lo que no tiene (cobro por peso, pilón, aviso sin sonido, varias cuentas).

## D-008 — Efectivo como salida secundaria; cuentas abiertas en el celular
**Contexto:** las reglas no prohíben el efectivo; solo exigen que el cobro CoDi sea real y parte central.
**Decisión:** "Cobrar con CoDi" es el botón principal y "Efectivo" el secundario. Sin efectivo, "ventas de hoy" y el pilón del día saldrían incompletos. Las cuentas abiertas viven en el celular (localStorage) y el servidor solo entra al cobrar: recibe producto y gramos y calcula el total con sus precios.
**Alternativas:** solo CoDi (resumen del día incompleto); cuentas abiertas en el servidor (cada toque dependería de la señal del mercado).
**Riesgos:** las cuentas abiertas no se ven desde otro teléfono; el efectivo lo declara el vendedor, nadie lo verifica.
**Mejoras:** pantalla de precios con PIN (hoy el catálogo es de demo y se cambia en la base); productos por pieza.

## D-009 — Aviso silencioso (M4) con "Seguir atendiendo"
**Contexto:** con el QR ocupando toda la pantalla, el vendedor no podía atender a otro cliente mientras el primero pagaba, y el aviso solo confirmaba algo que ya estaba mirando.
**Decisión:** el QR tiene un botón "Seguir atendiendo": el cobro queda pendiente en su pestaña ("Esperando pago") y la app sigue preguntando al servidor cada 2 s por cada cobro pendiente. Cuando uno se resuelve, una pantalla completa verde o roja interrumpe con el nombre de la cuenta y el monto, y el teléfono vibra (pagado = tres golpes cortos; no pagado = uno largo). Mientras hay cobros pendientes se pide el Wake Lock. Todo vive en el celular; el servidor, Pey y el webhook no cambian.
**Alternativas:** solo vibración sobre la pantalla del QR (más simple, pero no resuelve varios clientes a la vez); notificaciones push (funcionan con la app cerrada, pero requieren permisos, service worker y otro secreto: fuera del alcance del hackatón).
**Riesgos:** con el celular bloqueado o la app en segundo plano no hay aviso; la vibración depende del teléfono (no en iPhone; "No molestar" sin verificar); "no pagado" llega hasta que el QR vence (6 min) porque Pey no manda evento de fallo. **Sin verificar en un Android real al 10 dic.**
**Mejoras:** lista de cobros pendientes con su cuenta regresiva; push para avisar con la pantalla apagada.

## D-010 — Báscula Bluetooth (M5): peso en vivo, se agrega con un toque
**Contexto:** el POS previo ya leía básculas por Web Bluetooth. Richard pidió reutilizar esos modelos.
**Decisión:** se adaptan los protocolos del POS (`Richard7856/POS`, `src/hooks/useBluetoothScale.ts`, commit 867aaf2) a gramos enteros, con pruebas. Modelos: Femmto BWS12 y Arboleaf QN-KS (confirmados en el POS) y Assistrus B03H (formato sin confirmar). El peso aparece en vivo al tocar un producto y el renglón se agrega con un toque; el teclado queda como respaldo.
**Alternativas:** agregar el renglón solo al estabilizarse el peso (cero toques, pero mete renglones mientras la báscula se mueve); copiar también la Etekcity "da" (su fórmula en el POS era una aproximación: un peso mal leído es un cobro mal hecho).
**Riesgos:** solo Chrome/Edge en Android o computadora; en iPhone no existe Web Bluetooth ni vibración. **Probado solo con una báscula simulada al 13 dic**, no con una real.
**Mejoras:** detectar peso estable; recordar la última báscula para reconectar sin elegirla.

## D-011 — Dictado de la cuenta (M6): intérprete propio y revisión obligatoria
**Contexto:** capturar una cuenta larga a toques es lento; el vendedor ya la dice en voz alta.
**Decisión:** el reconocedor de voz del navegador (Chrome, `es-MX`) convierte la voz en texto y un intérprete propio (`src/lib/dictado.ts`, sin IA ni llaves nuevas) lo convierte en renglones contra el catálogo. El texto queda a la vista y editable; nada entra a la cuenta sin que el vendedor toque "Agregar". Lo que no se entiende (producto fuera del catálogo, piezas sin peso) se marca y no se agrega. Se escucha por tandas, no de corrido.
**Alternativas:** mandar el texto a un modelo de lenguaje (entiende más formas de hablar, pero agrega una llave, costo y respuestas que cambian); modo continuo del reconocedor (menos toques, pero en Chrome Android repite palabras y duplicaría renglones).
**Riesgos:** Chrome manda el audio a Google para transcribirlo y necesita internet y permiso de micrófono; en ruido de mercado el reconocedor falla más. **Probado con texto simulado al 13 dic; sin probar con voz real ni en ruido.** El criterio de "terminado" de M6 (menos pasos que a mano, en ruido real) no está medido.
**Mejoras:** editar el peso de cada renglón dentro de la revisión; sinónimos por región ("tomate" rojo, "jitomate bola").
