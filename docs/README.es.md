# Swipe Fotos

[English](../README.md) · **Español**

Extensión de Chrome para depurar resultados de búsqueda de Google Fotos foto por foto.
**Nunca borra nada:** al final solo deja seleccionadas las fotos que marcaste, y tú pulsas la papelera.

## Instalar (una sola vez)

1. En Chrome abre `chrome://extensions`.
2. Activa **Modo de desarrollador** (arriba a la derecha).
3. Pulsa **Cargar descomprimida** y elige la carpeta `extension` de este proyecto
   .
4. Si cambias el código o actualizas a una versión nueva, pulsa el botón ↻ de la extensión en esa página y recarga Google Fotos.

## Usar

1. Entra a [photos.google.com](https://photos.google.com) y busca un tema (por ejemplo "carros").
2. Pulsa el botón rojo **🔥 Revisar** (abajo a la derecha). Se abre el panel de inicio:
   - **Revisar estos resultados** (o **Continuar**, si ya habías empezado esta búsqueda)
   - **📅 Revisar por fecha**: abre la búsqueda de un mes o año (por ejemplo "noviembre 2022") y empieza sola.
     Al terminar un mes, el resumen ofrece **Siguiente mes →**.
   - **⚙️ Ajustes**, **📊 Estadísticas**, **🛟 Selección y respaldo** (ver abajo)
3. La extensión baja sola por los resultados para leer todas las fotos y luego las analiza con la IA.
4. En **🤖 Lo que vio la IA** eliges por dónde empezar: cuadrículas de **Basura**, **Archivar**, **Repetidas** y
   **Borrosas u oscuras**, o **🔎 Buscar con palabras** dentro de los resultados (mejor en inglés: *people*, *night*, *red car*).
   En las cuadrículas, cada clic cambia la foto: 🗑 eliminar → ✓ conservar → 📦 archivar.
5. En el swipe:

   | Acción | Teclado | Mouse/trackpad |
   |---|---|---|
   | Eliminar | ← | arrastrar a la izquierda |
   | Conservar | ↑ (o →) | arrastrar hacia arriba |
   | Archivar | ↓ | arrastrar hacia abajo |
   | Deshacer la última | Z o ⌫ | botón "Deshacer" |
   | Ampliar la foto | Espacio | — |
   | Sonido del video | M | — |
   | Ver resumen | Enter | botón "Terminar" |
   | Pausar | Esc | botón "Pausar" |

   Los videos se reproducen solos, sin sonido, en calidad baja. Arriba se ve la fecha de cada foto.
6. **Memoria entre búsquedas:** lo que decides vale para todas tus búsquedas. Si una foto sale en "carros" y en "autos",
   solo la decides una vez.
7. En el **resumen** hay dos tandas: **🗑 Para eliminar** y **📦 Para archivar**. Marca una tanda a la vez:
   - Eliminar: la extensión selecciona las fotos y **tú pulsas la papelera** (quedan 60 días en la papelera).
   - Archivar: la extensión selecciona las fotos y **tú eliges ⋮ → Archivar** (o Mayús + A). Las fotos archivadas
     no se borran; solo salen de la vista principal.

## Por peso

**⚖️ Por peso** (en el panel de inicio de una búsqueda ya leída y en “Lo que vio la IA”) le pregunta a Google el tamaño del
archivo original de cada foto y video, sin descargarlo, y los muestra de mayor a menor. En la cuadrícula, el botón de confirmar
dice cuánto espacio liberas. También puedes hacer el swipe con las más pesadas primero. Los tamaños se guardan y aparecen en el swipe
y en Estadísticas.

## Ajustes

- **Qué hacer con cada tipo de foto:** por ejemplo, que los documentos se sugieran para *archivar* en vez de eliminar.
- **Tus propias categorías:** escribe un nombre y una descripción (mejor también en inglés), por ejemplo
  “Pantallas de TV — a photo of a TV screen”, y elige si se sugieren para eliminar, archivar o solo mostrar.
  Con **Probar con esta búsqueda** ves las 24 fotos que la IA considera más parecidas.
- **Usar la tarjeta gráfica (GPU):** analiza más rápido; la primera vez descarga 176 MB más. Si la GPU falla, vuelve sola al modo normal.

## Estadísticas y respaldo

- **📊 Estadísticas:** fotos decididas, para eliminar, para archivar, conservadas, marcadas, por tipo y por búsqueda.
- **🛟 Selección y respaldo:**
  - **Quitar la selección** que hizo Swipe Fotos la última vez en esta búsqueda (si te arrepentiste antes de pulsar el botón de Google).
  - **Exportar lista (CSV):** guarda en Descargas una lista con el enlace, la fecha y la decisión de cada foto. Se abre con Excel o Google Sheets.

## Límites conocidos

- Depende del diseño interno de photos.google.com. Si Google lo cambia, puede que la extensión diga "No encontré fotos"
  o no logre seleccionar algunas. En ese caso **no marca nada que no sea seguro** y te dice cuántas faltaron.
- Con miles de resultados, leer y marcar toma unos minutos porque la página tiene que bajar hasta el final.
  Para búsquedas enormes conviene ir por tandas.
- Los videos se muestran con su portada.
- Mientras la ventana de revisión está abierta se bloquean los atajos de teclado de Google Fotos
  (por ejemplo, `#` = borrar), para que una tecla no haga nada inesperado.

## Probar sin tocar tu cuenta

```bash
python3 test/mock_server.py
```

Abre `http://localhost:8765/search/carros` (o `?n=60` para menos fotos): es una copia simulada de la cuadrícula,
con fotos reales de picsum (algunas repetidas, borrosas u oscuras a propósito) y basura generada (chats, memes, facturas),
que se usa para probar la extensión.
`http://localhost:8765/test/ai-test.html` prueba solo el motor de IA.
