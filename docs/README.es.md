# <img src="../extension/swipe-48.png" width="32" alt=""> Swipe Fotos · Organiza Google Fotos en Chrome

Desliza para decidir qué conservar, compara duplicados y revisa tus descartes en una papelera local antes de moverlos a la de Google Fotos.

**[Descargar Swipe Fotos 3.4.1](https://github.com/Santiagoc57/SwipeFotos/releases/download/v3.4.1/Swipe-Fotos-3.4.1.zip)** · [Instalar](#inicio-rápido) · [Ver duplicados](#comparar-duplicados) · [Guía de uso](guide.es.md) · [English](../README.md)

[![Pruebas en main](https://github.com/Santiagoc57/SwipeFotos/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Santiagoc57/SwipeFotos/actions/workflows/tests.yml)
[![Licencia MIT](https://img.shields.io/badge/license-MIT-3056D3)](../LICENSE)

![Swipe Fotos en Chrome con un atardecer de prueba, el progreso y los controles de papelera local, deshacer, archivar, proteger, compartir y conservar](assets/swipe.png)

*Interfaz real en español con imágenes de prueba. El ZIP incluye la extensión para Chrome, una guía sin conexión y un [instalador opcional para Mac](guide.es.md#configurar-en-mac).*

- **Revisa a tu ritmo.** Si una foto aparece en otra búsqueda, Swipe Fotos recuerda tu decisión en la misma cuenta y perfil de Chrome.
- **Conserva las dos si quieres.** Compara tomas parecidas lado a lado y verifica los archivos antes de elegir una copia.
- **Cambia de opinión.** Deshaz el último gesto o restaura varios descartes locales antes de iniciar el traslado a Google Fotos.

## Inicio rápido

Necesitas **Google Chrome de escritorio** actualizado, internet y una sesión iniciada en [Google Fotos](https://photos.google.com/). La revisión manual funciona sin complemento para Mac, clave de API, GPU dedicada ni compilación.

1. Descomprime el ZIP en una carpeta que vayas a conservar. Abre `chrome://extensions` y activa **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige la carpeta **`extension`** que contiene `manifest.json`.
3. Recarga Google Fotos. Busca algo con pocos resultados, por ejemplo `montañas`. Cuando veas las miniaturas, pulsa **Swipe**. La página se desplaza sola para leer los resultados.
4. Pulsa **→** para conservar una foto y luego **Z** para deshacer. Deberías volver a ver la misma foto. Puedes terminar aquí sin mover archivos en Google Fotos.

| En el visor | Acción |
| --- | --- |
| ← · Papelera local | Marcar para descartar |
| → o ↑ · Conservar | Mantener la foto |
| ↓ · Archivar | Marcar para archivar |
| Z · Deshacer | Revertir la última decisión |
| Espacio / Enter | Ampliar / ver el resumen |

**El traslado es un paso aparte.** En **Panel → Papelera local**, comprueba el total y los filtros. Si autorizas la cola de **Eliminar todo** o **Eliminar selección**, la extensión puede confirmar automáticamente los traslados aptos a la papelera de Google Fotos. Consulta **Por verificar** si falta una confirmación. Swipe Fotos nunca vacía la papelera de Google Fotos. Archivar sigue ocupando espacio.

## Comparar duplicados

Abre **Panel → Guía inicial** para sincronizar la biblioteca. En **Duplicados globales**, entra en **Casi idénticos** para comparar miniaturas. Elige una foto o haz doble clic en una miniatura para conservar todo el grupo. **Verificar archivos** descarga las copias y compara sus huellas digitales. Dos tomas distintas pueden parecer iguales.

![Dos pares de paisajes de prueba. En el primero hay una foto para conservar y otra para descartar. El segundo sigue sin decidir.](assets/duplicates.png)

### Tres formas de empezar

- **¿Demasiadas capturas?** Filtra **Capturas de pantalla** por fecha y excluye documentos. Revisa los resultados antes de seleccionar un rango con Mayús.
- **¿Organizando un viaje?** Guarda una persona o un lugar como filtro y úsalo en **Filtros y exclusiones**. Cada grupo refleja los resultados que devolvió Google Fotos.
- **¿Poco tiempo?** **5 minutos** propone hasta 300 elementos pendientes. El reloj te acompaña durante la revisión. Puedes seguir cuando llegue a cero.

[Ver el panel](assets/dashboard.png) · [Filtros, respaldo y solución de problemas](guide.es.md) · [Cambios por versión](../CHANGELOG.md)

## Requisitos y datos

| Función | Qué utiliza |
| --- | --- |
| Swipe y decisiones locales | La extensión lee la página de Google Fotos y guarda datos en tu perfil de Chrome. Google sigue sirviendo las fotos. |
| Sugerencias del navegador | Transformers.js descarga el modelo CLIP desde Hugging Face al usarlo por primera vez. El análisis se ejecuta localmente con WebAssembly o WebGPU opcional. |
| Búsqueda visual indexada | Complemento opcional de macOS y DigUp con EmbeddingGemma 2. Los vectores de búsqueda se guardan localmente. [Configurar en Mac](guide.es.md#configurar-en-mac) |
| Lectura de texto y análisis de video | Módulo multimedia opcional de Mac. Para compilarlo desde el repositorio necesitas Swift y el SDK de macOS. |
| Asistente de OpenAI | Configuración opcional en Mac con tu propia clave. Al confirmar, envías la consulta o hasta cuatro miniaturas elegidas a OpenAI. El uso de la API puede tener coste. |

Probado en Chrome de escritorio para macOS. Otros sistemas quedan sin verificar. Los cambios de diseño de Google Fotos, las pilas y las miniaturas que no cargan pueden interrumpir la selección. Las sugerencias pueden equivocarse. Los tamaños parciales no permiten predecir cuánto bajará tu cuota de Google.

**¿Ya usas Swipe Fotos?** [Crea una copia y actualiza en la misma carpeta](guide.es.md#actualizaciones) para conservar la identidad de la extensión y tus decisiones.

## Ayuda y contribuciones

¿Te interesa Swipe Fotos o quieres que trabajemos juntos? [No dudes en contactarme por GitHub](https://github.com/Santiagoc57/SwipeFotos/issues/new?title=Contact%20%7C%20Swipe%20Fotos). Los mensajes son públicos. Evita incluir fotos personales o datos de tu cuenta.

[Reportar un error](https://github.com/Santiagoc57/SwipeFotos/issues/new?template=bug.yml) · [Proponer una mejora](https://github.com/Santiagoc57/SwipeFotos/issues/new?template=feature.yml) · [Preparar el entorno y empezar a contribuir](../CONTRIBUTING.md)

Si Swipe Fotos te ayudó a ordenar tu biblioteca, una estrella en GitHub puede ayudar a que otros lo descubran. Conoce [otros proyectos de Santiagoc57](https://github.com/Santiagoc57), como [LumaPhoto para Android](https://github.com/Santiagoc57/LumaPhoto).

[MIT](../LICENSE) · Proyecto independiente de Santiagoc57. Incluye [Transformers.js](https://github.com/huggingface/transformers.js) ([Apache 2.0](../extension/lib/LICENSE-transformers.txt)) y [ONNX Runtime](https://github.com/microsoft/onnxruntime) ([MIT](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)).
