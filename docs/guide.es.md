# Cómo usar Swipe Fotos

[Inicio rápido](README.es.md#inicio-rápido) · [English](guide.md) · [Configurar en Mac](#configurar-en-mac) · [Actualizaciones](#actualizaciones) · [Solución de problemas](#solución-de-problemas)

## Elige por dónde empezar

**Swipe** lee la cuadrícula actual. Prueba con una búsqueda pequeña y espera a que aparezcan las miniaturas. **Revisar** abre las herramientas de esa página, incluida la revisión por fecha. **Panel** abre la biblioteca local de la cuenta activa. También puedes abrir `EMPIEZA-AQUI.html` desde la carpeta que descargaste.

![Panel con buscador, exclusiones, sesión de cinco minutos y categorías en una biblioteca de seis elementos de prueba](assets/dashboard.png)

### Encuentra una captura antigua

1. En **Panel → Guía inicial**, comprueba la cuenta y pulsa **Sincronizar Google Fotos**. Deja la pestaña visible mientras avanza. Recorrer una biblioteca grande lleva tiempo. Con **Indexar por meses** puedes empezar por un intervalo pequeño usando DigUp.
2. Abre **Capturas de pantalla**. En **Filtros y exclusiones**, fija la fecha final y excluye documentos. Las fotos sin fecha pueden quedar fuera. Comprueba las coincidencias.
3. Selecciona un rango con Mayús y clic, o arrastra sobre las miniaturas. Abre **Revisar con swipe**. Usa **Espacio** para ampliar, **M** para el sonido del video y **Esc** para volver.
4. En **Sugerencias**, escribe para filtrar por texto y grupos guardados. Para un tema visual como `montañas`, pulsa **Buscar** con DigUp. Los resultados dependen de lo indexado. Selecciona una imagen y pulsa **Buscar similares** para buscar por ejemplo visual.

### Protege un grupo en varias búsquedas

Abre una persona, mascota o lugar en Google Fotos. Pulsa **Revisar → Guardar como filtro** y dale un nombre. En el panel usa **+** para exigir que aparezca ese grupo o **−** para excluirlo. Guarda tus combinaciones en **Perfiles de filtros**. **Pausar aquí** suspende las condiciones compartidas en esa vista.

Usa **Exclusiones** para proteger grupos de forma permanente y **Personas importantes** para recibir avisos. Los grupos guardan identificadores conocidos. Actualízalos si añades fotos. Un rostro que Google no detectó o un grupo desactualizado pueden dejar fotos fuera del filtro.

### Revisa los duplicados sugeridos

**Exactos** reúne coincidencias verificadas. Revisa **Casi idénticos**, **Visualmente similares** y **Videos duplicados**. **Conservar todas las sugeridas** prepara las decisiones de la pestaña actual. Comprueba colores y etiquetas antes de guardar. Con **••• → Desmarcar desde aquí** puedes retirar los cambios sin guardar a partir de ese grupo.

La verificación compara las huellas SHA-256 de lo que entrega Google. Admite hasta 10 fotos por grupo y 40 MiB por archivo. Haz doble clic si prefieres conservar todo el grupo. La poca luz, el desenfoque o los posibles ojos cerrados son pistas que conviene comprobar.

## Papelera local y Google Fotos

- **Antes de mover**, busca en **Papelera local**, selecciona una o varias fotos y pulsa **Restaurar** para retirar el descarte local. Si ya se movieron en Google Fotos, recupéralas en la papelera de Google.
- **Para inspeccionar los lotes**, abre **Opciones** y revisa las fotos aptas. Comprueba la cuenta, los identificadores cuando aparezcan, el total y los filtros. Quita cualquier selección previa de Google.
- **Para autorizar una cola**, lee la confirmación de **Eliminar todo** o **Eliminar selección**. Puede confirmar automáticamente varios lotes y movimientos individuales. Algunas protegidas o pilas sin resolver pueden quedar fuera. Deja desactivado **Incluir protegidas** salvo que quieras autorizar las excepciones indicadas.
- **Si se interrumpe**, mira **Historial** y **Por verificar**. Sincroniza antes de repetir. **Continuar donde quedó**, cuando esté disponible, requiere revisar de nuevo. Si Google propone eliminar una pila completa en lugar de una sola foto, cancela. Si hubo un traslado equivocado, usa Deshacer o la papelera de Google Fotos.

El traslado a la papelera cambia tu cuenta. El historial cuenta movimientos confirmados y estima tamaños conocidos. No puede anticipar cuándo cambiará tu cuota de almacenamiento.

## Configurar en Mac

Puedes omitir este paso para usar Swipe. Para la búsqueda visual local, instala DigUp por separado en `/Applications` y prepara EmbeddingGemma 2. El complemento está diseñado para el proceso local de DigUp 0.6.2. El instalador requiere `/usr/bin/python3`. Para compilar el módulo multimedia desde el código fuente necesitas además las herramientas de línea de comandos de Xcode con `swiftc`. El [ZIP del instalador 3.4.1](https://github.com/Santiagoc57/SwipeFotos/releases/download/v3.4.1/Swipe-Fotos-3.4.1.zip) incluye `native/media-mac`, compilado para macOS 14 o posterior en Apple Silicon e Intel. Las descargas automáticas **Source code** traen solo el código Swift. El módulo lleva una firma local y carece de notarización de Apple. Si macOS lo bloquea, usa la instalación manual en Chrome o compila el código tras revisarlo.

- **Primera instalación en un Mac nuevo.** Revisa [el instalador](../native/setup.py) antes de ejecutar `Instalar Swipe Fotos.command`. Copia la aplicación a `~/Applications/Swipe Fotos`, asigna la clave de la extensión instalada y registra el puente para tu usuario. Carga en Chrome la carpeta `extension` de **esa copia**.
- **Si ya cargaste la extensión manualmente**, conserva esa carpeta. Ejecuta `Instalar complemento Mac.command` desde la carpeta que la contiene. El puente se registra en esa ubicación. Una segunda instalación puede entrar en conflicto con la primera.
- **Comprueba la conexión** en **Panel → Guía inicial → Volver a comprobar**. Para retirar solo el registro del complemento, ejecuta `python3 native/install.py --remove` desde la instalación registrada.

## Dónde se procesan los datos

Google Fotos entrega la cuadrícula, las vistas previas y las descargas solicitadas mediante tu sesión del navegador. Chrome guarda decisiones, identificadores de grupos, metadatos y análisis en tu perfil. El complemento opcional usa `~/Library/Application Support/SwipeFotos` para sus archivos, incluido el índice SQLite. La lectura de texto puede extraer información sensible. Protege tu equipo, tu perfil y las copias.

**OpenAI es opcional.** En Mac, `Configurar IA.command` guarda tu clave en el Llavero y establece un límite mensual de solicitudes y un presupuesto estimado compartido por ese usuario del Mac. Antes de pulsar **Enviar a OpenAI**, revisa la vista previa. La consulta escrita o las miniaturas de una a cuatro imágenes pueden revelar información privada. Consulta las [condiciones de datos de la API](https://developers.openai.com/api/docs/guides/your-data). Para desactivar el asistente introduce `0` en el configurador. La estimación local puede diferir del importe facturado.

## Actualizaciones

1. Termina las colas y guarda tus cambios. En **Respaldo y restauración** elige una contraseña de al menos 12 caracteres y pulsa **Descargar copia cifrada**. Guarda el archivo `.swipe` y la contraseña por separado. Para respaldar solo Chrome, desmarca el índice DigUp. La copia no contiene tus fotos originales.
2. Conserva el perfil de Chrome y la carpeta de la extensión. Actualiza en esa ubicación y conserva el campo `key` de `extension/manifest.json` si lo añadió el instalador. Otra identidad puede ocultar los datos guardados. Actualiza el complemento de Mac si cambió su código.
3. Recarga Swipe Fotos en `chrome://extensions` y luego Google Fotos. Para combinar una copia, abre la misma cuenta y pulsa **Restaurar esta cuenta**. Vuelve a indexar si omitiste el índice.

## Solución de problemas

| Síntoma | Qué hacer |
| --- | --- |
| Falta Swipe | Abre una búsqueda con miniaturas visibles, sal del visor individual y recarga la pestaña. Comprueba que la extensión esté activa. |
| Biblioteca vacía o pocas coincidencias | Revisa la cuenta, las exclusiones y la sincronización. Espera al análisis y prueba con un mes pequeño. |
| El Mac no conecta | Revisa **Guía inicial**, el modelo y la carpeta registrada. Si el ID de Chrome es distinto, ejecuta `python3 native/install.py --id TU_ID_DE_EXTENSION` desde esa carpeta. |
| Selección detenida o recuento distinto | Detén el proceso. Evita confirmar selecciones parciales. Cierra la pestaña del lote, comprueba Google Fotos y sincroniza antes de reintentar. |

[Reportar el problema sin datos personales](../CONTRIBUTING.md#report-a-problem)
