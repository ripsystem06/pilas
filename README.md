# Pila's Sportfishing — mockup de sitio web

Landing page estática en HTML/CSS/JS para presentar al cliente el MVP: identidad de Ensenada, experiencias, flota y un recorrido de reserva **simulado**. No hay backend, pagos, envío de formularios, integraciones en vivo ni persistencia de datos. El simulador se entrega plegado y cerrado; el formulario solo se habilita cuando el script instala la cancelación del envío.

## Contenido

- `index.html`: estructura y contenido en español, secciones en la misma página.
- `styles.css`: diseño responsive, foco visible, contraste y movimiento reducido.
- `script.js`: menú móvil accesible, estado de navegación, apertura del simulador y validación de la reserva de demostración.
- `assets/`: fotografías ilustrativas; no son imágenes de clientes ni de salidas verificadas.
- `tests/mockup.test.mjs`: pruebas estructurales, HTTP y de comportamiento sin dependencias.

## Ver la demo

La carpeta se puede abrir directamente, pero conviene servirla:

```bash
python3 -m http.server 8080
```

Abre `http://localhost:8080` o la IP LAN configurada. La vista LAN existente (`http://192.168.0.110:8080`) sirve este mismo root; este repo no modifica ese servidor.

## Recorrido de reserva (solo demostración)

1. Elige una experiencia en las tarjetas de experiencias o de la flota. El enlace abre la divulgación **Simular una salida** y preselecciona la experiencia.
2. Indica una fecha de hoy en adelante y un número de personas entre 1 y 8.
3. Pulsa **Ver resumen de la simulación**. El resumen aparece dentro del simulador y recibe el foco: **nada enviado, nada reservado**.

El simulador no pide nombre, teléfono ni correo. No se envía información, no se guarda en el navegador y no se consulta disponibilidad, clima ni mareas reales.

**Cierre por defecto:** el `<details>` del simulador inicia cerrado y el `<form>` está `hidden`, sus controles inician `disabled` y no tienen atributos `name`. Al arrancar, `script.js` registra primero la cancelación de `submit` y solo después habilita los campos; la divulgación permanece cerrada hasta que la persona la abre o llega desde una tarjeta. Las tarjetas apuntan a `#reserva-formulario`, el propio panel plegable: con JavaScript, el clic lo abre antes de mover el foco a la experiencia; sin JavaScript, el enlace llega al panel cerrado y, al abrirlo, se ve un aviso breve y el `<noscript>`. En ningún caso hay datos que un GET nativo pueda transmitir. La navegación, el contenido, **Antes de salir** y el scroll a la reserva siguen funcionando sin JavaScript.

## Pruebas

Requiere Node.js 20 o superior. No hay dependencias ni instalación:

```bash
node --test tests/mockup.test.mjs
```

Las pruebas comprueban:

- estructura, metadatos, enlaces internos, referencias ARIA y navegación progresiva sin JS;
- reserva compacta en una sola sección, con el bloque **Datos de la salida** eliminado y el simulador dentro de un `<details>` cerrado con la etiqueta **Simular una salida**;
- comparación de experiencias y etiquetas de datos de ejemplo;
- formulario cerrado por defecto (`hidden`, `disabled`, sin `name`), habilitado solo después de instalar la prevención de envío, ARIA de errores correcta y ausencia de red/almacenamiento;
- respuestas HTTP 200 de `index.html`, `styles.css`, `script.js` y las fotos, con el HTML/CSS/JS servido idéntico al de disco;
- comportamiento de `script.js` en un DOM mínimo: menú, `aria-expanded`, Escape, apertura del simulador antes del foco, preselección, validación, resumen, arranque ausente y arranque incompleto.

Limitación: este entorno no tiene navegador headless disponible. Las pruebas de comportamiento ejecutan el script contra un DOM mínimo y las comprobaciones de estructura leen el código; no sustituyen una revisión visual en navegador ni una auditoría formal de accesibilidad.

## Datos pendientes de confirmar

- Teléfono, correo, marina exacta, horarios, precios, capacidades y disponibilidad.
- Las duraciones, inclusiones y datos de la flota son ejemplos ilustrativos del mockup.
- Sustituir las fotografías y los textos de ejemplo antes de publicar.
