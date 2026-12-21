# Swipe Fotos

[English](../README.md) · **Español**

Extensión de Chrome para depurar resultados de búsqueda de Google Fotos foto por foto.
La confirmación es manual por defecto. Puedes autorizar el traslado automático de una cola concreta. Swipe Fotos nunca vacía la papelera de Google.

## Swipe Fotos 3.4.1

En **Papelera local → Todas**, comprueba los filtros, activa **Incluir protegidas** si procede y pulsa **Eliminar todo**. Una sola confirmación autoriza los lotes y la revisión automática de fotos agrupadas. **Eliminar selección** se limita a las fotos seleccionadas. El número es el máximo que se intentará mover. Mantén la pestaña visible. Los archivos con cambios, posibles documentos, bloqueos o datos insuficientes quedan fuera. Las pilas completas o las confirmaciones ambiguas se omiten. Cada foto agrupada requiere una coincidencia por identificador en la papelera para darse por trasladada.

En **Papelera local → Revisión individual**, pulsa **Eliminar** debajo de una foto agrupada o selecciona varias y pulsa **Opciones → Eliminar una a una**. Se abre el enlace directo a cada foto. Pulsa **Eliminar esta foto** y confirma en Google Fotos solo si el diálogo corresponde a esa imagen. Si aparece la pila completa, cancela y pulsa **Saltar**. Cuando la extensión no reconoce un control individual, usa la papelera de Google Fotos solo sobre la foto elegida.

Tras un aviso reconocido de una foto trasladada, se espera a que termine Deshacer y se comprueba el identificador en la papelera. También puedes pulsar **Verificar y seguir**. Una eliminación sin comprobar queda pendiente de sincronización en **Por verificar**. La revisión individual mantiene fuera las protegidas, selecciones previas, archivos modificados y operaciones activas.

- **Rostros en el Mac**. Abre **Ráfagas**, **Casi idénticos** o **Visualmente similares**, ajusta los filtros y pulsa **Analizar rostros → Analizar pendientes**. Para ampliar la revisión usa **Inicio → Memoria local → Analizar texto y videos**. El análisis facial es opcional. Apple Vision procesa vistas previas y solo conserva recuentos y nitidez por imagen. Los perfiles, las gafas o las caras pequeñas pueden dar resultados imprecisos. Busca **Ojos cerrados** en Sugerencias o filtra por motivo en Biblioteca.
- **Comparación**. En **••• → Comparar**, revisa los indicios de recorte, edición de color o compresión. Solo la verificación de archivos confirma copias exactas. Los ojos se comparan cuando todas las fotos tienen el mismo número de rostros evaluados sin ambigüedad. La protección, tu elección y los favoritos tienen prioridad.
- **Dos formas de personalizar**. **Como las que borré** compara huellas visuales con hasta 1.000 descartes y 1.000 fotos conservadas de tus decisiones manuales recientes. Incluye descartes locales y aparta las coincidencias detectadas con fotos conservadas. **Según mis descartes** aprende con al menos 8 fotos conservadas y 8 descartadas. Ajusta el orden por tipo cuando hay 8 ejemplos del tipo. Para ver los recuentos o desactivar ambas funciones abre **Inicio → Personas importantes y aprendizaje**. Ninguna sugerencia mueve fotos por sí sola.

- **Mac nuevo**. Descomprime el ZIP, ejecuta `Instalar Swipe Fotos.command` y carga en Chrome la carpeta `~/Applications/Swipe Fotos/extension`. El instalador utiliza una identidad fija para las instalaciones nuevas. Mantén la carpeta y el identificador de cualquier instalación anterior. Haz una copia antes de actualizar y conserva el campo `key` si ya existe.
- **Duplicados**. DigUp aporta hasta cinco vecinos por foto. Los grupos se forman alrededor de una foto central con coincidencias directas. En **•••** puedes comparar dos fotos con zoom sincronizado u ocultar un grupo con **No son duplicados**. Verificar por lotes admite hasta diez grupos por turno y requiere autorización para descargar archivos temporales.
- **Sugerencias**. En **Detalles** activa categoría y prioridad. El nivel alto requiere dos señales y sigue siendo orientativo. **Biblioteca → Filtros y exclusiones → Motivo de revisión** distingue saludos, memes, fotos temporales y posibles capturas caducadas.
- **Papelera local**. Si se interrumpe una cola usa **Continuar donde quedó** en los siete días siguientes y vuelve a autorizar la selección. Durante un día, la sincronización permite saltar a posiciones compatibles. Cada casilla se confirma de nuevo. El progreso desglosa la búsqueda y la selección. La estimación depende de cuánto tarden los lotes anteriores.


Abre **Inicio → Duplicados globales**. La sensibilidad **Equilibrada** viene activa. **Conservadora** limita los parecidos y **Profunda** amplía la revisión para incluir más recortes y ediciones. La elección se guarda por cuenta. Los contadores de cada pestaña muestran grupos con al menos dos elementos visibles.

- **Exactos** reúne fotos cuyos archivos entregados por Google coinciden al verificar SHA-256. La primera vez puede estar vacío.
- **Casi idénticos** compara miniaturas y versiones con diferencias de color, compresión o encuadre. Pulsa **Verificar archivos** en el grupo que quieres comprobar.
- **Visualmente similares** usa el índice de DigUp. Elige conservar 1, 2, 3 o 5 fotos. Por defecto el botón en lote solo prepara posibles ráfagas de hasta diez segundos. Para ampliar la selección activa **Incluir también fotos fuera de ráfagas**. Revisa las propuestas antes de guardarlas.
- **Videos duplicados** encuentra copias de la misma descarga o clips de duración parecida con al menos tres escenas coincidentes. Para preparar las escenas, pulsa **Analizar videos → Analizar pendientes** y vuelve al panel. El límite de descarga temporal es de 64 MiB por copia. La sugerencia de cuál conservar se basa en la portada. Pulsa ▶ para abrir el video en Google Fotos y comprobar el audio.

En cualquiera de las cuatro pestañas, pulsa **Conservar todas las sugeridas** para preparar los grupos elegibles del filtro en esa pestaña, incluidos los que faltan por cargar. Las decisiones manuales se conservan. Revisa el borrador, pulsa otra miniatura para cambiar la elegida y usa **Deshacer selección** para recuperar el borrador anterior al lote. **A papelera local** guarda los descartes que se muestran en el contador.

Al terminar de indexar, Chrome programa la comparación local tras un minuto sin incorporaciones. Mientras haya un lote activo, aplaza esa tarea. Al abrir el panel se comprueba si los resultados corresponden al índice actual. Una revisión abierta conserva su borrador. Para leer el índice actualizado guarda tus decisiones y pulsa **Volver a comparar**. No se necesitan consultas a OpenAI. Sin el complemento local se mantienen las coincidencias de miniaturas y las verificaciones guardadas.

**Inicio** y **Sugerencias** tienen un solo botón **Buscar**. Prueba «gato entre 2021 y 2024». Pulsa Enter para combinar reglas locales con DigUp en los pendientes elegibles. Si alguna condición parece ambigua, puedes seguir en local o pulsar **Ver propuesta con OpenAI**. Revisa el texto y el presupuesto. Solo **Enviar a OpenAI** comparte la consulta que estás viendo. Comprueba los filtros antes de aplicarlos.

**Según mis descartes** usa tus decisiones anteriores. **Contenido temporal** busca señales de promociones, chats, noticias y QR de hace más de seis meses. Comprueba su vigencia. **Organizar documentos** ordena por tipo y respeta «Sin documentos». **Liberar 1 GB sin perder recuerdos** prioriza posibles descartes con tamaño conocido y aparta grupos guardados, posibles viajes, documentos detectados y fotos parecidas a las que tiendes a conservar. Es una estimación.

Prueba «De mis viajes conserva los mejores momentos» para ordenar viajes y eventos por calidad estimada. Marca de dos a cuatro imágenes y pulsa **Analizar selección** para comparar su calidad. También puedes identificar contenido temporal o clasificar documentos desde una sola foto. Verás las miniaturas exactas antes de autorizar el envío. Los videos aportan solo su portada. Las protecciones se vuelven a comprobar antes de enviar. La IA nunca marca ni borra fotos.

La reserva de USD 0,01 por consulta se ajusta al consumo que devuelve la API. El contador orientativo y los intentos se comparten entre perfiles de un mismo usuario de macOS. Si agotas el presupuesto o se interrumpe la conexión, sigue en local.

Haz clic directamente en una foto para marcarla o desmarcarla. Arrastra sobre las miniaturas para seleccionar un rectángulo, o usa Mayús + clic para marcar un intervalo. Si empiezas el arrastre sobre una foto marcada, quitarás las que cubras. Amplía con la lupa de la esquina o Espacio. En Sugerencias, DigUp y las categorías con selección, elige una foto y pulsa **Buscar similares**. DigUp compara el contenido visual en tu Mac. Si vienes de una búsqueda, se da prioridad a las coincidencias que también encajan con el tema. La referencia queda fuera de las coincidencias.

En **Sugerencias** se cargan hasta 24 miniaturas más al acercarte al final. **Solo fotos** es la vista inicial. Pulsa **Detalles** para elegir categoría, fecha, tamaño, prioridad, motivo personal, Revisar o Explicar con IA. Cierra las opciones con **Listo** o Esc. El icono de ajustes vuelve a abrirlas. Chrome recuerda la vista y los campos por cuenta. **Explicar con IA** solo envía una miniatura a OpenAI cuando pulsas ese botón y confirmas la consulta. Puede tener coste.

Usa la barra junto al contador para ordenar, ajustar las columnas, sincronizar, seleccionar o revisar con swipe. **Mostrar más** aparece arriba y abajo si quedan resultados. La selección abarca las miniaturas cargadas y no añade las siguientes de forma automática. **A papelera local** guarda tu decisión tras confirmar. Puedes restaurar desde el panel.

En **Inicio** verás primero el buscador, los filtros activos y las categorías. **Filtros y exclusiones** abre el buscador avanzado con tu consulta. Usa el icono de barras para ir a **Actividad y espacio** y consultar el análisis y la sincronización.

- **2.1** incorpora búsqueda visual dentro de categorías, vista ampliada con Espacio, barra de selección fija, regreso a la posición de revisión y modo oscuro del sistema.
- **2.2** reutiliza lecturas y resultados por cuenta durante un máximo de 60 segundos. Comprueba las miniaturas modificadas, adapta el ritmo y limita los nodos de las cuadrículas grandes de elementos individuales.
- **2.3** separa los resultados visibles de la papelera en Listas, Sincronizar, Revisión individual y Protegidas. Las decisiones excluidas por el perfil se cuentan aparte.
- **2.4** combina categorías, señales locales de prioridad y la opción Apartar recuerdos. OpenAI puede interpretar el texto que autorizas antes de buscar el tema con DigUp. El complemento calcula un presupuesto mensual estimado. La clave y el consumo pertenecen al usuario de macOS.

### Primeros pasos

Abre la [guía de primeros pasos](../EMPIEZA-AQUI.html). Prueba con cinco pendientes antes de preparar una cola.

- **Sugerencias** filtra mientras escribes. **Buscar** usa DigUp para escenas. Para explorar también fuera de los pendientes, usa **Más herramientas → Explorar índice**.
- **Guardar álbum** crea un filtro dinámico para la cuenta. **Compartir filtro** genera un código con categoría, orden, meses y tamaños. Configura personas, protecciones y exclusiones en el equipo de destino.
- **5 minutos** reúne hasta 300 pendientes en una sesión. La barra cuenta las revisadas y las enviadas a la papelera local por separado. Puedes continuar al terminar los cinco minutos. El reloj nunca descarta fotos. La revisión evita personas importantes, protecciones y las últimas 1.000 restauraciones y sus miniaturas idénticas. Puedes borrar esta memoria en **Personas importantes y aprendizaje**.
- La cola agrupa hasta 500 elementos por lote aunque se haya interrumpido una cola anterior. En **Opciones** puedes reducir el tamaño. **Solo reintentos** permite revisar por separado las fotos omitidas durante los últimos siete días. Las posiciones guardadas caducan en 24 horas y solo ayudan a desplazarse. Se vuelven a comprobar las fotos antes del traslado.
- **Configurar IA.command** es opcional para Mac. El asistente manda a OpenAI la consulta escrita o hasta cuatro miniaturas cuando confirmas cada envío. Puede tener costo. El límite mensual cuenta intentos y se comparte en el usuario de macOS. Introduce 0 para desactivarlo. La IA nunca autoriza traslados.

## Instalar (una sola vez)

1. En Chrome abre `chrome://extensions`.
2. Activa **Modo de desarrollador** (arriba a la derecha).
3. Pulsa **Cargar descomprimida** y elige la carpeta `extension` de este proyecto.
4. Si cambias el código o actualizas a una versión nueva, pulsa el botón ↻ de la extensión en esa página y recarga Google Fotos.

## Swipe Fotos 1.14.7 en Chrome para Mac

Pulsa el logo **Swipe Fotos** para volver al panel principal. Si estás editando un grupo, podrás cancelar la salida para conservar tu borrador.

**Administrar índice local** permite añadir al buscador de este Mac los elementos leídos en la página de Google Fotos. Se reutilizan los análisis guardados. **Vaciar índice** borra el índice de la cuenta y desactiva la sincronización diaria. Conserva los originales y las decisiones. Para volver a buscar tendrás que indexar de nuevo.

### Tu rutina de limpieza

- **Inicio → Limpieza diaria** propone hasta 50 fotos pendientes al abrir el panel. La tanda se conserva durante el día según el reloj del Mac. Si empiezas con pocas fotos, puede completarse hasta 50. Al cambiar de día vuelve a abrir Inicio o pulsa **Actualizar panel**. Los filtros y protecciones pueden reducir el número visible.
- **Inicio → Limpieza rápida** prioriza hasta 100 posibles descartes. Busca copias, memes y problemas de calidad. Deja fuera los documentos identificados y reserva una foto por grupo de duplicados. Cada miniatura muestra el motivo. Puedes revisar con swipe o usar la selección múltiple.
- **Inicio → Personas importantes y aprendizaje** permite activar o desactivar la personalización de la limpieza rápida. A partir de 8 fotos conservadas y 8 descartadas con análisis visual, usa hasta 1.000 decisiones recientes de cada clase en esta cuenta. Compara categoría, nitidez, luz y formato en el Mac. Omite fotos bloqueadas y decisiones con motivo automático. Las sugerencias no cambian tus decisiones.
- **Personas importantes** utiliza los grupos que tú elijas. Para añadir uno, abre la persona en Google Fotos y pulsa **Revisar → Guardar como filtro**. Luego marca su nombre en Inicio y pulsa **Guardar ajustes**. Quedará fuera de las dos tandas sugeridas y recibirás un aviso al descartar coincidencias o preparar una cola. Cancelar deja el borrador sin guardar. El aviso depende de los identificadores guardados en el grupo y puede omitir fotos que Google aún no haya agrupado. Para bloquear el descarte usa **Exclusiones permanentes**.
- **Filtros y exclusiones → ★ Perfiles de filtros** guarda los criterios compartidos por nombre. Prueba «Familia» con dos personas incluidas o «Limpieza segura» sin capturas ni documentos. Elige el perfil en **Mis perfiles** para recuperarlo. En DigUp pulsa **Aplicar filtros** para repetir la búsqueda. **Pausar aquí** permite probar cambios en una vista. Borrar un perfil conserva los filtros activos hasta que los limpies. El texto de búsqueda, el orden, los límites de peso y las selecciones temporales quedan fuera del perfil. «Sin personas» se aplica en DigUp.
- **Buscar similares** se abre desde la lupa al pasar sobre una miniatura de DigUp o desde **•••** en una categoría. Compara fotos y portadas de video con el índice local de DigUp. Si falta la referencia en el índice o el complemento está desconectado, la comparación se limita al color y la composición cuando hay miniaturas analizadas. Omite la referencia y la papelera. Las coincidencias visuales pueden ser fotos diferentes. Usa la flecha para volver.

### Historial y espacio recuperado

En **Inicio → Historial** abre un lote para ver fecha, origen, número de elementos y estado. El anillo verde muestra qué proporción tiene tamaños conocidos. El total es una estimación histórica del peso de los originales trasladados a la papelera de Google. Cuenta cada foto una vez, aunque aparezca en varios intentos. Excluye miniaturas, selecciones sin confirmar y tamaños desconocidos. La cuota de Google puede ser distinta. Si restauras una foto, el historial del traslado se conserva.

Se registran los lotes preparados desde la versión 1.11 en este perfil y cuenta. Una decisión anterior o el simple hecho de que una foto desaparezca de la cuadrícula no demuestra un traslado. Las decisiones de swipe se consultan por separado, debajo de los lotes.

### Por verificar

Si cierras la pestaña después de seleccionar el lote o Google informa un total diferente, abre **Por verificar**. Espera a que termine la cola activa y pulsa **Sincronizar**. Si la foto es antigua o estaba archivada, elige **Revisión completa → Completa**. Solo se cuentan los identificadores encontrados en la papelera. Los originales localizados en la biblioteca o el archivo en un recorrido completado pueden prepararse otra vez. Las fotos sin evidencia permanecen bloqueadas. Una selección manual antigua se comprueba en Google Fotos y puede retirarse desde la página de origen.

### Exclusiones permanentes

1. En Google Fotos, abre una persona, mascota o búsqueda y pulsa **Revisar → Guardar como filtro**.
2. En **Panel → Exclusiones** marca los grupos y tipos de documento que quieras proteger. Puedes añadir palabras o frases detectables en las fotos, separadas por comas.
3. Revisa la cantidad y pulsa **Guardar exclusiones**. Las coincidencias se ocultan de DigUp y de las categorías de limpieza y se consultan en **Protegidas**. Si quitas una regla, las protecciones individuales se mantienen hasta que tú las retires.

La cobertura depende de los identificadores del grupo guardado y del texto y categorías que reconozca el análisis local. Un grupo automático incorpora las fotos que se detecten al actualizarlo. Revisa los resultados si faltan personas o el texto es difícil de leer.

### Atajos de DigUp

Pasa el cursor por cada icono para leer su función. En orden encontrarás **Ordenar**, **Fotos por fila**, **Seleccionar todas** y **Revisar con swipe**. Al seleccionar fotos aparecen **Cancelar** y **Enviar a papelera local**. **Mostrar más** está debajo de la última fila. Al llegar a 160 y 500 resultados se puede ampliar el límite. «Fin de los resultados» indica que la búsqueda se agotó.

En **Filtros y exclusiones**, pulsa el avatar o **−** para excluir un grupo y **+** para incluir solo a sus miembros. Repite el clic para quitar la condición. Si incluyes varios grupos, se requieren todos. El avatar usa una miniatura representativa o iniciales. El botón de ajustes permite actualizar o quitar el grupo. Usa la goma para quitar los filtros compartidos. Las exclusiones permanentes se editan aparte, en el panel.

### Filtros que te acompañan

En **Filtros y exclusiones**, elige una combinación una sola vez. Chrome la guarda en este perfil para la cuenta de Google Fotos abierta. En **Sugerencias** se cargan hasta 24 miniaturas más al acercarte al final. **Solo fotos** es la vista inicial. Pulsa **Detalles** para elegir categoría, fecha, tamaño, prioridad, motivo personal, Revisar o Explicar con IA. Cierra las opciones con **Listo** o Esc. El icono de ajustes vuelve a abrirlas. Chrome recuerda la vista y los campos por cuenta. **Explicar con IA** solo envía una miniatura a OpenAI cuando pulsas ese botón y confirmas la consulta. Puede tener coste.

Usa la barra junto al contador para ordenar, ajustar las columnas, sincronizar, seleccionar o revisar con swipe. **Mostrar más** aparece arriba y abajo si quedan resultados. La selección abarca las miniaturas cargadas y no añade las siguientes de forma automática. **A papelera local** guarda tu decisión tras confirmar. Puedes restaurar desde el panel.

En **Inicio** verás etiquetas y cantidades filtradas en las tarjetas de **Revisar por categoría**. Las cifras generales siguen mostrando toda la biblioteca. Puedes abrir incluso una categoría con cero coincidencias si contiene fotos fuera del filtro.

Por ejemplo, abre **Memes y cadenas**, marca **−** en un grupo guardado y elige **Incluir → Sin revisar**. Al entrar en **Capturas** o **Biblioteca** se aplican ambas reglas. Las vistas ya abiertas mantienen su selección. Vuelve a entrar para recoger los cambios de otra pestaña.

- **Pausar aquí** permite probar otros filtros solo en la vista actual. **Recuperar filtros** vuelve a la combinación que tenías al pausar. Al salir se descartan los filtros de prueba.
- La **goma** quita las condiciones compartidas que se muestran en esa vista. Con los filtros pausados solo limpia la prueba. No afecta las protecciones ni las decisiones.
- Se recuerdan los grupos guardados, los orígenes y estados de revisión, el tipo de archivo, las fechas, las exclusiones de texto y la opción de omitir capturas y documentos. Si falta un grupo, revisa el aviso antes de continuar.
- La papelera comparte los filtros compatibles y omite los estados de revisión. **Sin personas** se recuerda solo en DigUp porque requiere análisis visual. Las categorías usan datos locales y los grupos guardados. Las búsquedas escritas, la selección de miniaturas y los criterios avanzados de tamaño, categoría y subtipo quedan en su propia vista.

### Filtrar y seleccionar en cualquier categoría

Abre **Filtros y exclusiones** en Biblioteca, una categoría, el buscador avanzado, la papelera local o DigUp.

- Pulsa **+** en un grupo guardado para exigir que aparezca en la foto. Pulsa **−** para excluirlo. Con **+ Ana**, **+ Playa** y **− Luis** verás las fotos de Ana en el grupo Playa que no estén en el grupo de Luis. La extensión usa los grupos que guardaste desde Google Fotos.
- En **Estado y revisiones anteriores** puedes incluir o excluir **Sin revisar**, **Conservar**, **Archivar** y los orígenes registrados. En la papelera eliges por origen. Si incluyes varios orígenes basta con uno. Las condiciones de estado y grupo se suman a ese filtro. Toca una etiqueta para quitarla.
- Las categorías se filtran al instante. **Ver resultados** pliega el panel. En DigUp pulsa **Aplicar filtros**. Si quieres experimentar sin cambiar tus preferencias, pulsa **Pausar aquí** antes de tocar la goma. Las exclusiones permanentes se gestionan en el panel.
- En la cuadrícula, selecciona una foto, usa **Mayús + clic** para un rango o arrastra el ratón. **Seleccionar todas** abarca los resultados disponibles del filtro, incluso antes de llegar al final. DigUp limita la selección a lo ya cargado. Al cambiar un filtro se limpia la selección.
- En las categorías puedes marcar la selección para conservar, archivar o enviar a la papelera local. Revisa el contador y guarda el borrador. Pulsa **•••** en una foto para abrirla, protegerla o cambiar su decisión. En Exactos, Casi idénticos y Ráfagas, pulsa la foto que quieres conservar.

### Buscar dentro de una categoría

1. En **Revisar por categoría**, abre Capturas, Documentos, Duplicados u otra categoría. **Buscar** filtra la lista por texto reconocido, fecha, etiqueta, búsqueda de origen o grupo guardado. El nombre completo de un grupo usa sus identificadores.
2. En **Excluir**, separa los términos con comas. Por ejemplo, si guardaste el grupo Carolina, escribe «Carolina, factura». **Filtros y exclusiones** permite combinar grupo, fechas y tipo de archivo. Para buscar por parecido visual, usa DigUp.
3. **Revisar con swipe** respeta el resultado completo del filtro. En Duplicados y Ráfagas, la elección automática actúa solo sobre grupos con dos o más fotos visibles. Si ya tienes cambios en fotos que el filtro oculta, pulsa **Limpiar** para revisarlos antes de guardar.
4. Las categorías cargan más elementos al bajar. También puedes pulsar **Mostrar más** al final de la cuadrícula. En DigUp, el mismo botón está debajo de los resultados. La flecha vuelve al panel y la × cierra la revisión.

### Papelera local

1. Desliza a la izquierda en Swipe Fotos. En Duplicados elige la mejor y pulsa **A papelera local**. Puedes cerrar Chrome y seguir otro día con la misma cuenta y perfil.
2. En el resumen de DigUp, **Enviar a papelera local** confirma las fotos rojas guardadas y vuelve a los resultados. Si tocas una foto para conservarla, el contador baja. Cada descarte se oculta en la biblioteca de Swipe Fotos, DigUp y las revisiones. Google Fotos sigue mostrando los originales. El número de elementos indexados incluye esas fotos.
3. Abre **Panel → Papelera local**. Busca por origen, nombre de un grupo guardado, fecha o texto detectado. **Filtros y exclusiones** combina tipo, grupo y fechas de la foto. **Excluir** oculta coincidencias con grupos guardados, búsquedas de origen, etiquetas o texto. Separa los términos con comas. Pulsa **Buscar con DigUp** para aplicar el parecido visual a la búsqueda o las exclusiones. Con una consulta muestra hasta 40 resultados indexados de la papelera. Cambiar las condiciones vuelve a la búsqueda por texto. **Limpiar** muestra toda la papelera. **Restaurar** quita la decisión local y devuelve la foto a tus resultados. Las fotos ya movidas a la papelera de Google se recuperan desde Google Fotos.
4. Para recuperar todas las fotos de un grupo, escribe su nombre exacto, por ejemplo «Carolina». El buscador usa los identificadores del grupo guardado. Pulsa **Seleccionar todas** y revisa el número en **Restaurar seleccionadas**. Incluye todos los resultados filtrados, incluso los que aún no se ven. Para recuperar solo algunas, haz clic en las miniaturas, arrastra el ratón o marca la primera y pulsa **Shift + clic** en la última. **Esc** o cambiar un filtro limpia la selección. Al restaurar solo cambian tus decisiones locales.
5. Para revisar solo las listas antes del traslado, pulsa **Opciones → Eliminar**. La cifra refleja el filtro activo. El botón abre una vista previa. **Incluir protegidas** permite sumar las coincidencias con personas importantes ya marcadas para eliminar. Esa autorización se limita a los elementos de esa cola y se solicita una confirmación adicional. Las exclusiones permanentes, las fotos con candado y las que ya figuran en la papelera de Google se excluyen. Las ya seleccionadas o por sincronizar quedan aparte. Si vienes de una versión anterior, usa **Sincronizar Google Fotos → Recientes** para comprobar la papelera antes de empezar.
6. Inicia la cola o pulsa un lote. Solo en este momento se recorre Google Fotos. Cada lote admite hasta 500 elementos y se prepara por separado para Fotos y Archivo. Comprueba el total y confirma cada traslado a la papelera en Google Fotos.

**Cuándo desaparecen las fotos.** El botón rojo pide autorización para la cola. Cuando Google Fotos confirma el número exacto de traslados y termina el plazo para deshacer, Swipe Fotos retira los elementos confirmados de la lista y actualiza el contador de otras pestañas abiertas de la misma cuenta. Las decisiones se conservan en el historial. Si faltó la confirmación, cerraste la pestaña o eliminaste directamente en Google Fotos, pulsa **Sincronizar** en la papelera local. Se revisan los elementos recientes y la papelera de Google. Las fotos con resultado incierto siguen pendientes.

### Mover automáticamente

En **Papelera local → Filtros y exclusiones** activa **Sin documentos**. Se excluyen los documentos detectados por categoría o texto, y se dejan fuera del envío los elementos sin clasificar. Revisa las fotos y pulsa **Eliminar** para ver la propuesta. Elige **Mover todo** y confirma el total para autorizar solo esa cola. Mantén visible la pestaña de Google Fotos. **Detener** interrumpe la preparación pendiente.

La extensión comprueba grupos, protecciones, cuenta, casillas y cantidad. Solo confirma el traslado a la papelera cuando el total de la barra coincide. En el diálogo habitual de Google Fotos en español, el número puede figurar solo en la barra. Ante otro diálogo exige que se repita el total y se indique que el traslado es recuperable. Si el diálogo no es claro, compruébalo manualmente. Si el recorrido localiza al menos el 95 % de un lote automático, deja las no localizadas en la papelera local y comprueba el total reducido antes de seleccionar. Si falta el aviso de traslado, Swipe Fotos intenta localizar los identificadores en la papelera. Las casillas de bloques de fotos o de tipo desconocido quedan fuera del envío. Si el total difiere tras una confirmación automática, la cola se detiene e intenta pulsar **Deshacer** en el aviso de ese traslado. Comprueba la restauración en Google Fotos. Si no se solicitó, pulsa **Deshacer** mientras esté disponible. Para reanudar tras una interrupción, sincroniza primero desde **Por verificar**.

En una cola automática, si Swipe Fotos no identifica el botón o el diálogo de traslado, te avisa y espera un minuto. Si se pausa, cancela cualquier diálogo abierto y revisa **Por verificar**. Las colas manuales mantienen su espera habitual.

En **Historial → Lotes de eliminación**, despliega un lote nuevo para ver cuánto tardó en localizar y seleccionar las fotos. La espera de confirmación incluye el tiempo que tardes en responder y el plazo para deshacer. Si el lote se confirma más tarde por sincronización, ese tiempo no se calcula.

### Recorrido inteligente de la cola

Pulsa **Mover todo** para la cola automática o **Preparar todo** para confirmar cada lote. El contador superior muestra los traslados confirmados por Google Fotos y el círculo muestra el avance del lote actual. Con más de 500 fotos en una sección, Swipe Fotos agrupa las que tienen fecha de la más antigua a la más reciente y deja al final las que no tienen fecha reconocible. La vista previa mantiene el orden de revisión.

- En el primer lote de cada sección se recorre la cuadrícula y se guardan posiciones aproximadas de los demás lotes de esa sección. Fotos y Archivo se recorren por separado.
- Después de confirmar un lote, **Verificando ubicaciones** indica que Swipe Fotos salta a esas posiciones y vuelve a comprobar los identificadores y las casillas antes de seleccionar. Si la cuadrícula cambia, Swipe Fotos intenta corregir el salto mirando las fotos vecinas. Si las ubicaciones no bastan, vuelve a buscar las pendientes. En modo automático, si ya se localizaron al menos el 95 % de las fotos tras los saltos, se pueden dejar las demás para otro intento sin volver al inicio. La cola manual se detiene si no encuentra todas las fotos del lote.
- Las referencias de fotos vecinas solo duran esa cola en esa pestaña. Las posiciones aproximadas de los elementos de una cola automática se pueden reutilizar durante 24 horas en la misma cuenta y sección. Espera a terminar la cola antes de recargar la extensión.

### Duplicados y lotes

Si marcas todas las copias de uno o varios grupos y pulsas **A papelera local**, aparece un aviso. **Revisar grupos** muestra solo los grupos completos. Toca las miniaturas que quieras conservar y pulsa **Aplicar cambios** para volver al borrador. Guarda el lote cuando termines. **Eliminar igualmente** guarda todos los descartes del lote en la papelera local. **Cancelar** o **Esc** mantiene tu borrador. Durante el swipe, la última copia también pide confirmación.

Haz doble clic en una miniatura para conservar todas las fotos de ese grupo. Debajo de cada foto están **Sin decidir**, **Conservar**, **Archivar** y **Eliminar**. Usa **••• → Quitar protección** para desbloquear una foto individual. Las reglas permanentes se administran en **Exclusiones**.

Para detener la revisión pulsa **••• → Desmarcar desde aquí** en el primer grupo pendiente. Se retiran los cambios sin guardar de ese grupo y los siguientes, incluidos los que aún no se han mostrado, según el filtro y el orden actuales. **Deshacer selección** revierte el corte. Guarda lo anterior antes de salir y pulsa **Retomar** en la misma pestaña para volver al grupo si sigue visible.

1. Abre **Panel → Duplicados**. Desplázate para cargar más grupos. **Mostrar más** también funciona con teclado. La etiqueta **Sugerida** es una propuesta. Toca la mejor foto para marcarla en verde. Las demás candidatas quedan en rojo. Las protegidas y las conservadas previamente se respetan.
2. Pulsa **•••** para ver cada foto completa, abrirla en Google Fotos, protegerla o cambiar su decisión individual. Dos documentos con el mismo diseño pueden contener datos distintos. Comprueba sus fechas, importes y referencias antes de aceptar una sugerencia.
3. Pulsa **A papelera local**. En **Papelera local**, pulsa **Opciones → Eliminar** para revisar el lote. Ahí puedes quitar elementos antes de iniciar el primer lote. Cada botón indica el número del lote y la cantidad. Si usas **Conservar todas las sugeridas**, se incluyen también los grupos que todavía no has mostrado.
4. Pulsa **Preparar todo** para prepararlos en orden. Para preparar solo uno, abre **Opciones** y pulsa su número. Mantén visible la pestaña nueva.
5. Comprueba la selección, pulsa la papelera de Google Fotos y confirma cada lote. Si el mensaje de Google muestra otro total, pulsa **Deshacer** de inmediato. No actúes sobre una selección parcial.
6. Espera al menos diez segundos y deja que desaparezca **Deshacer**. Al reconocer el total, Swipe Fotos descuenta el lote de la vista previa y prepara el siguiente en la misma pestaña. Con **Detener** paras la cola. No se revierten los lotes anteriores.
7. Si cierras antes de tiempo o falta la confirmación, revisa la papelera y usa **Sincronizar** en la vista previa o **Panel → Sincronizar Google Fotos → Recientes** antes de repetir. Al abrir una nueva vista previa, los lotes pendientes se vuelven a numerar desde 1.


### Compartir desde el swipe

- Pulsa **Compartir** en la foto o el video que tienes en pantalla. La revisión se pausa. Elige **Compartir con…** si está disponible. Busca WhatsApp en el menú del sistema, escoge el chat y confirma el envío.
- Si WhatsApp no aparece, pulsa **Copiar foto** y pégala con ⌘V en el chat. También puedes descargar el JPG o MP4 y arrastrarlo a WhatsApp Escritorio. **Volver al swipe** o Esc cierran el menú sin cambiar tu decisión.
- Se prepara una copia de hasta 64 MB. Las fotos se convierten a JPG de hasta 2560 píxeles y el MP4 es una versión de reproducción. Para calidad original o si falla la copia, abre el archivo en Google Fotos. La extensión no genera enlaces públicos ni elige contactos.
- En DigUp pasa el puntero por una miniatura y pulsa **Swipe desde aquí** para empezar ahí. Después de la última foto se revisan las anteriores que queden pendientes.
- Si Chrome impide guardar el swipe, la foto sigue en pantalla. Si la extensión se actualizó, exporta las decisiones que necesites y recarga la pestaña. Repite el último gesto si la foto sigue sin revisar.
- Después de mover un lote a la papelera, comprueba el mensaje de Google Fotos. Si muestra un número distinto al seleccionado, pulsa **Deshacer** inmediatamente y revisa las fotos por separado.

### Condiciones y exclusiones en DigUp

1. Busca «caballo» en el panel. Despliega **Filtros y exclusiones** y prueba **Solo fotos**, **Sin personas** y **Incluir → Sin revisar**. También puedes elegir fechas, ocultar capturas y documentos o escribir «perro, playa» en el campo de exclusión. Pulsa **Aplicar filtros**.
2. Las condiciones se combinan. En DigUp, escribe el nombre exacto de un grupo en **Excluir** para omitir sus integrantes. Los demás términos se aplican al texto detectado y al parecido visual. Una foto debe cumplir todos los filtros de inclusión y se excluye si coincide con cualquiera de los descartes. DigUp estima los conceptos visuales a partir de la miniatura y las escenas analizadas. Puede equivocarse al detectar personas, animales o lugares. Los resultados tampoco prueban la ubicación GPS.
3. Para una persona o una mascota concreta, abre **Personas y mascotas** en Google Fotos y pulsa su cara. Para un lugar, abre el sitio o los resultados correspondientes en Google Fotos. En esa pestaña pulsa **Revisar → Guardar como filtro** y dale un nombre. El filtro guarda los identificadores de las fotos aunque sus miniaturas no carguen. Si Google Fotos deja de cargar los enlaces, pulsa **Reintentar**.
4. Vuelve a DigUp, pulsa **Actualizar grupos** y selecciona **Excluir** o **Incluir solo** junto al grupo. Pulsa **Aplicar filtros**. Se comparan los identificadores de las fotos que Google mostró al guardar el grupo. Al guardar una búsqueda se activa **Automático**. Si el grupo ya existía, abre la misma página y pulsa **Revisar → Vincular** junto a su nombre. Tras indexar fotos nuevas, la extensión agrupa los cambios y abre la búsqueda en segundo plano en Chrome. Añade los identificadores que muestra Google Fotos y conserva los anteriores. Puedes desmarcar **Automático** o usar **Actualizar ahora**. Si Google aún no agrupó una foto, el filtro podrá incorporarla en un recorrido posterior. Vuelve a aplicar el filtro a una búsqueda abierta. Quitar un filtro local conserva las fotos.
5. Las condiciones afectan a los resultados, al swipe y a su resumen. Las decisiones anteriores siguen en **Papelera local**. Al borrar filtros vuelve a pulsar **Buscar** para ver resultados sin esas condiciones.

### Eliminar en lote

El anillo azul cuenta las fotos del lote que se han localizado. Debajo puedes ver cuántas fotos se han revisado en total. Si faltan elementos, se hace otra pasada. El anillo verde empieza en cero y cuenta las fotos seleccionadas. Deja la pestaña visible. Puedes detener el proceso con **Esc**. Cuando termine, comprueba el total en Google Fotos antes de confirmar.

- DigUp ordena el índice de la cuenta por parecido. La primera página muestra hasta 40 resultados y **Mostrar más** añade hasta 120. El límite inicial es de 160 por búsqueda, incluso si envías fotos a la papelera local. Puedes elegir **Ampliar a 500** y después **Quitar límite**. Las fotos de las últimas páginas pueden parecerse muy poco a tu consulta. El límite se reinicia al buscar de nuevo.
- En DigUp pulsa una miniatura o su círculo, arrastra el mouse para marcar un rectángulo o pulsa **Seleccionar todas** para marcar los resultados cargados disponibles. Las fotos protegidas y las ya seleccionadas en Google quedan fuera. Arrastra desde una foto marcada para desmarcar un rectángulo. La fecha aparece al dejar el cursor sobre la foto. Pulsa **↗** para abrirla. Para marcar un rango, haz clic en el primer círculo y luego pulsa **Mayús + clic** en la última foto. Si desmarcas la primera, Mayús + clic desmarca el rango. Puedes elegir de 3 a 8 fotos por fila en escritorio. La extensión recuerda el tamaño por cuenta y adapta la cuadrícula a pantallas pequeñas. **Relevancia**, **Más recientes** y **Más antiguas** ordenan los resultados cargados. **Mostrar más** conserva la selección y deja las nuevas sin marcar. Pulsa **Cancelar** o **Esc** para desmarcar todo.
- **Enviar a papelera local** guarda la selección en este perfil. Se pide confirmación si vas a cambiar decisiones anteriores o a incluir todo un grupo de fotos similares. Para continuar con la eliminación, abre **Papelera local**.
- En **Duplicados** o **Ráfagas**, pulsa **Conservar todas las sugeridas**. La propuesta incluye todos los grupos y respeta tus elecciones manuales. Revisa las fotos parecidas antes de continuar. Con **Elegir como mejor** puedes cambiar la propuesta. Pulsa **Deshacer selección** para volver al borrador previo o **A papelera local** para guardar las decisiones.
- En la vista previa, toca una foto roja para excluirla de esa tanda. La exclusión mantiene la decisión local. Se separan Fotos y Archivo y se preparan hasta 500 elementos por tanda.
- Si el proceso se detiene, cierra la pestaña de la selección y comprueba qué falta. No actúes sobre una selección parcial.
- En **Panel → Papelera local** puedes consultar decisiones de distintas búsquedas. Las nuevas decisiones de swipe de DigUp conservan el nombre de la búsqueda en este perfil. Las anteriores a la 1.3 pueden carecer de ese dato. Comprueba las miniaturas antes de seleccionar.

### De una búsqueda al swipe

- **Acceso rápido**. El icono azul con una foto abre el panel. Si no aparece, abre Extensiones en Chrome y fija Swipe Fotos. Recarga las pestañas antiguas después de guardar tus cambios.
- **En Google Fotos**. Busca «cerveza» y pulsa **Swipe** en la esquina inferior derecha. Espera a que se lean los resultados o detén la lectura para revisar lo cargado. El resumen de esa página permite seleccionar una tanda a la vez.
- **En el panel**. Busca «cerveza» con DigUp y pulsa **Revisar con swipe**. Se incluyen las fotos visibles sin revisar, aunque pertenezcan a meses distintos. **Volver a resultados** recupera la consulta y la posición. **Mostrar más** amplía la lista. Si terminas la tanda, puedes **Seguir con más resultados**. Los últimos resultados pueden tener poco parecido.
- **En Duplicados o Ráfagas**. Usa **Elegir como mejor** debajo de tu favorita o pulsa **•••** y luego **Conservar sugerida**. El resto quedará en Eliminar, salvo las protegidas y las que ya habías decidido conservar o archivar. Puedes usar los cuatro botones o pulsar **Deshacer grupo** antes de guardar.
- **Por rostro**. En **Panel → Personas** abre [Personas y mascotas](https://photos.google.com/people), selecciona una cara y usa **Swipe** o **Revisar → Duplicados de esta página**. Este último compara solo fotos de la cuadrícula leída que ya tienen firma visual. Depende de los grupos de caras disponibles en tu cuenta. La extensión no genera un índice biométrico.
- **Aplicar**. El swipe guarda cada decisión en Chrome. Usa el resumen para preparar tu lote y comprueba la selección antes de usar la papelera de Google. [Archivar](https://support.google.com/photos/answer/7362432?hl=es) oculta la foto de la vista principal y la mantiene en álbumes y búsquedas. Sigue ocupando espacio.

### Primeros cinco minutos

1. Abre [Google Fotos](https://photos.google.com/) en Chrome y pulsa **Panel** abajo a la derecha. Si dejaste abierta una pestaña anterior a la actualización, recárgala después de guardar los cambios. **Revisar** sigue siendo el acceso a la revisión individual de la búsqueda actual.
2. Abre **Guía rápida**. En **Vista general** comprueba el inventario y el progreso de DigUp por separado. El porcentaje se refiere al análisis visual. La velocidad y el tiempo son estimaciones. **Actualizar panel** vuelve a calcular categorías y pesos con los últimos lotes.
3. Entra en **Duplicados** y prueba con un grupo. La estrella usa la nitidez, la iluminación, el contraste y la resolución de la miniatura disponible. Prioriza las fotos protegidas y las decisiones de conservar. Una coincidencia visual puede ser una toma distinta. Verifica los archivos antes de descartar copias.
4. Para guardar una foto importante, pulsa **Proteger** antes de editar el resto. Elige las decisiones, pulsa **A papelera local** si hay descartes o **Guardar decisiones** para otros cambios y abre **Papelera local** para comprobarlas. El último paso de eliminación o archivo siempre lo haces tú en Google Fotos.
5. En **Configuración → Favoritos inteligentes**, marca solo las categorías que te interesa proteger y pulsa **Guardar protección**. Se aplican de inmediato y en futuros análisis. Una excepción manual prevalece sobre la regla. Desmarcar una regla mantiene las protecciones que ya se aplicaron.

### Qué hace cada sección

| Sección | Para qué usarla |
|---|---|
| Biblioteca | Revisar el inventario de esta cuenta. |
| Limpieza | Buscar capturas de más de seis meses, ráfagas y posibles descartes. Se agrupan al menos tres fotos analizadas con hasta diez segundos entre tomas y hasta un minuto por grupo. Sin segundos, la hora es aproximada. |
| Videos | Ver videos de 100 MB o más con tamaño conocido, clips de hasta tres segundos, escenas negras y posibles copias. La coincidencia de video usa SHA-256 sobre la versión descargada para el análisis. |
| Documentos | Distinguir facturas, comprobantes, apuntes, códigos QR y entradas. Pulsa **Analizar texto y videos** para habilitar estas señales. |
| Buscador | Combinar palabras del texto reconocido, categoría, fechas, tipo de documento, MB y decisión. Para buscar escenas por descripción utiliza DigUp. |
| Protegidas | Revisar fotos bloqueadas o quitar una protección. |
| Almacenamiento | Separar videos, capturas y otras fotos según los tamaños conocidos. Si Google solo entrega la versión de vista previa se contabiliza por separado. Las vistas previas no se suman a la cuota ni al ahorro potencial. |
| Historial | Consultar decisiones con fecha y enlaces. Antes de la 1.1 se conserva la última decisión disponible. Las eliminaciones definitivas y la cuota liberada en Google no se pueden confirmar desde aquí. |
| Configuración | Gestionar la tarea auxiliar, la medición de tamaño, las reglas y los respaldos. |

### Trabajo en segundo plano y recuperación

Puedes cerrar el panel y la pestaña que usas para revisar fotos. Deja Chrome y la pestaña **Swipe Fotos · Análisis automático** abiertos. Esta pestaña comprueba la cuenta antes de analizar. Chrome guarda los lotes terminados y comprueba periódicamente si debe volver a iniciar la tarea. Para detenerla usa **Pausar**. Desactivar la medición de tamaños no detiene el análisis visual. Al volver a activarla, inicia de nuevo la tarea para medir los archivos pendientes.

El respaldo automático se programa cada 24 horas mientras Chrome está disponible. Conserva las tres últimas copias en `~/Library/Application Support/SwipeFotos/Backups`. La clave de recuperación local está bajo la misma cuenta de macOS. Un fallo del disco o el acceso a toda la cuenta puede afectar tanto a las copias como a la clave. **Configuración → Respaldo y restauración** permite recuperar una copia por fecha o crear una copia portátil con una contraseña propia. Detén los recorridos y el análisis antes de restaurar. Los respaldos contienen datos locales de organización y análisis, sin originales.

### Sincronizar Google Fotos

Abre **Revisar → Sincronizar Google Fotos** desde la cuenta que quieres organizar. Si cambiaste de versión, recarga la extensión en Chrome y la pestaña de Google Fotos.

- **Completa** lee la biblioteca, el archivo y la papelera en la misma pestaña. Mantén la pestaña abierta y, si es posible, visible. Al terminar el inventario comienza el análisis local de miniaturas pendientes con DigUp. El centro muestra por separado los elementos registrados y los analizados.
- **Recientes** es una revisión manual rápida de hasta 300 elementos y la papelera. La opción **Revisar toda la biblioteca cada 24 horas en Chrome** programa una lectura completa, incluidas importaciones con fechas antiguas. Requiere Chrome abierto, sesión iniciada y que no haya otro recorrido pendiente.
- **Pausar** guarda los lotes terminados. Vuelve a **Reanudar sincronización** para releer la sección pendiente. Si ya se guardó el inventario, usa **Iniciar análisis** o **Reanudar análisis** en el panel. Con **Cancelar recorrido** finalizas la tarea pendiente y conservas lo leído. Si Google no entrega una miniatura, se conserva el enlace y se vuelve a intentar en el siguiente recorrido. La velocidad depende del equipo y de la carga de Google Fotos.
- Si una foto conocida aparece en la papelera, se excluye de los resultados activos. Tras una lectura completa sin avisos, las ausentes se separan como **Sin confirmar**. Los datos locales se conservan y la próxima vez que aparezcan vuelven al índice activo. Un aviso de sección inaccesible impide inferir ausencias.

La sincronización es de lectura y depende de las cuadrículas que entregue Google Fotos. [Google limita su API de biblioteca](https://developers.google.com/photos/support/updates) al contenido creado por cada aplicación. Swipe Fotos puede omitir elementos que Google no cargue, ediciones que mantengan el identificador y elementos de secciones privadas o compartidas que no estén en la biblioteca. No hay sincronización instantánea ni escritura automática en tu cuenta.

### Protección y respaldo

**Proteger** guarda la decisión de conservar y bloquea el marcado en Swipe Fotos. **Quitar protección** requiere confirmación y mantiene la decisión de conservar. La protección es local al perfil. Todavía puedes actuar directamente en Google Fotos.

Desde **Centro de limpieza → Respaldo y restauración**, pausa primero los recorridos, cierra otras revisiones y abre el panel de respaldo. Elige una contraseña de al menos 12 caracteres. Guarda la copia `.swipe` y su contraseña por separado. No hay recuperación de contraseña.

La copia incluye decisiones, protecciones, revisiones, preferencias, progreso, texto reconocido, metadatos y vectores locales de CLIP. La copia básica funciona con Chrome. Para añadir el índice de DigUp marca la casilla correspondiente y conecta el complemento de Mac. Los originales quedan en Google Fotos. La copia se cifra con AES-GCM por bloques y una clave derivada mediante PBKDF2. El índice de uso diario permanece sin cifrado adicional en este Mac.

Para restaurar, abre el panel desde la misma cuenta de Google, selecciona el archivo y escribe la contraseña. Se verifica la integridad antes de combinar registros. Se conservan los ajustes y decisiones presentes, se suman protecciones y se descartan las marcas de selección antiguas de la copia. La restauración no activa la actualización diaria. Recarga Google Fotos al terminar.

### Texto, videos y eventos

En **Centro de limpieza → Analizar texto y videos** elige qué procesar. El texto reconocido por Apple Vision queda en Chrome y permite buscar palabras con DigUp. Los recibos se sugieren en **Documentos y recibos**. La lectura puede equivocarse, sobre todo en letras pequeñas o imágenes borrosas.

El análisis opcional de video procesa una copia temporal de hasta 64 MiB, toma hasta cinco escenas y analiza los primeros 30 segundos de audio con DigUp. La búsqueda indica si encontró una escena o un sonido. No genera transcripciones. Puede haber videos inaccesibles por formato, permisos o enlaces caducados.

**Viajes y eventos** reúne tres o más elementos de días consecutivos, hasta siete días por grupo. Dos fotos clasificadas como turísticas en un grupo de varios días sugieren un posible viaje. No se consulta el GPS. Las fechas dependen del texto que muestre Google.

## Centro de limpieza

En Google Fotos abre **Revisar → Centro de limpieza**. El panel usa la cuenta identificada en esa página y los elementos indexados desde ese perfil de Chrome. Si instalaste la 0.5 en la misma carpeta, recarga la extensión y la página. Vuelve a indexar los intervalos antiguos para calcular las nuevas huellas visuales. Si DigUp ya tiene sus vectores, se reutilizan.

### Memoria e índice

El inicio muestra por separado el número de decisiones y los elementos del índice de este perfil. Una decisión de conservar, archivar o eliminar se guarda en Chrome y se aplica a otras búsquedas con el mismo identificador de foto. En el swipe se guarda en cada acción. En la revisión por grupos pulsa **A papelera local** si hay descartes o **Guardar decisiones** para otros cambios antes de cerrar.

La revisión normal no añade automáticamente todas tus fotos a DigUp. Con el índice vacío, elige **Indexar por meses** o **Indexar esta búsqueda** y confirma el recorrido. El centro muestra las cantidades basadas en el registro local de Chrome. **Fotos y videos por mes** permite volver a abrir las búsquedas que ya se indexaron por fecha. Si tienes más de un perfil de Chrome, cada uno conserva su propio progreso y sus decisiones.

### Recorrido mensual

1. Pulsa **Indexar por meses**, elige desde qué mes y hasta cuál e inicia el recorrido. El intervalo incluye ambos extremos. Por defecto se ofrecen los últimos tres meses. La consulta de tamaños es opcional.
2. Deja abierta esa pestaña. Google Fotos abrirá una búsqueda en español por mes en orden cronológico. Si reconoce un mes vacío, lo anota y continúa. Si pierde la cuenta, cambia la búsqueda, no puede verificar los resultados o falla una miniatura, el recorrido se detiene.
3. **Pausar** o **Esc** detienen el recorrido. Si cierras la pestaña, entra otra vez al centro desde la misma cuenta y pulsa **Reanudar**. Se vuelve a leer el mes pendiente y se aprovechan los lotes ya guardados. Usa una sola pestaña para el recorrido. Iniciar otro intervalo sustituye el progreso pendiente y conserva el índice.
4. El centro muestra el peso conocido y los tamaños parciales. El espacio potencial combina decisiones de eliminación con posibles copias sobrantes, reserva una por grupo sin decisiones previas y evita contar dos veces cada elemento. Los tamaños proceden de Google cuando están disponibles y no equivalen necesariamente a la cuota que se recuperaría.

El recorrido empieza al pulsar **Iniciar recorrido**. El intervalo mensual se inicia manualmente. La actualización diaria se configura por separado en Sincronizar Google Fotos. La cobertura depende de los resultados que cargue Google Fotos. Cuando se edita o borra una imagen en Google, los registros locales pueden quedar desactualizados. Para reconstruir todo, usa **Vaciar índice** en DigUp y vuelve a indexar.

### Comparación y decisiones

**Duplicados globales** compara fotos de distintos meses y búsquedas. Las coincidencias son orientativas y pueden omitir copias. **Verificar archivos** pide confirmación antes de descargar en memoria los archivos de Google y comparar SHA-256. El límite es de diez fotos por grupo y 40 MiB por archivo. La huella se guarda en este perfil por cuenta, identificador y miniatura. Una miniatura pendiente de actualización queda fuera. Si Google no permite la comprobación, el resultado sigue siendo visual. El análisis de escenas de video requiere el complemento de Mac.

Las tarjetas organizan posibles memes, capturas, documentos, fotos oscuras o borrosas y videos de al menos 100 MB con tamaño conocido. La clasificación de DigUp es orientativa. La calidad se calcula en miniaturas. Las sugerencias no cambian decisiones por sí solas.

Elige **Conservar**, **Archivar** o **Eliminar** y pulsa **A papelera local** si hay descartes o **Guardar decisiones** para otros cambios. El centro impide guardar un cambio que deje todas las fotos de un grupo para eliminar. Puedes preparar el lote directamente desde **Papelera local**. Revisa cada tanda en Google Fotos. Si la extensión no reconoce la confirmación de Google, sincroniza antes de repetir.

## DigUp en Mac (opcional)

La revisión habitual sigue funcionando con CLIP. Para buscar en español entre varias búsquedas, Swipe Fotos puede ejecutar el motor local de [DigUp](https://github.com/ARahim3/DigUp/releases/tag/v0.6.2). Se probó con DigUp 0.6.2, Apple Silicon, Python 3 en /usr/bin/python3 y Chrome para Mac.

1. Instala DigUp en Aplicaciones y deja que termine de descargar EmbeddingGemma 2. No hace falta seleccionar carpetas personales.
2. Desde la raíz del proyecto ejecuta `python3 native/install.py`. Vuelve a ejecutarlo al actualizar a 1.1 para compilar el complemento multimedia con las herramientas de Xcode.
3. En `chrome://extensions` carga o recarga la carpeta `extension`. Chrome puede pedir autorización para la comunicación con una aplicación nativa. Recarga Google Fotos.
4. Abre una búsqueda pequeña y pulsa **Revisar → Buscar con DigUp → Administrar índice local → Leer resultados para indexar → Administrar índice local → Indexar página de Google Fotos**. Si ya leíste los resultados, puedes indexarlos directamente.
5. Prueba «un perro en la playa» o «un recibo de supermercado». Verás las primeras 40 coincidencias disponibles por texto o similitud y podrás cargar más. Los resultados pueden ser irrelevantes si no hay fotos parecidas. Al pulsar una miniatura se abre Google Fotos.
6. La revisión queda limitada a los resultados de DigUp que has cargado. Para revisar otra búsqueda, ábrela desde Google Fotos. Las coincidencias de otras búsquedas nunca pasan al marcado de la actual.

**Alcance y privacidad.** El índice crece con cada sincronización, mes o búsqueda que añades. Se reutilizan los análisis. Por defecto se analiza la portada de los videos. Las miniaturas se solicitan a Google y se convierten en JPEG temporales para el motor local. SQLite guarda identificadores y vectores por cuenta y versión del modelo en `~/Library/Application Support/SwipeFotos/digup.sqlite`. Chrome conserva el progreso, las fechas, los tamaños conocidos, las categorías, huellas visuales y direcciones de miniaturas, que pueden caducar. Si ocurre, vuelve a leer e indexar la búsqueda. El índice de la app DigUp permanece separado. El índice local de Swipe Fotos se comparte entre perfiles de Chrome del mismo usuario de macOS que usen la misma cuenta de Google.

**Pausa y limpieza.** Detener espera al lote actual. Vuelve a indexar para continuar. **Vaciar índice** quita las referencias de DigUp de esa cuenta en este perfil y sus vectores locales. Las decisiones y búsquedas guardadas siguen disponibles. Para retirar el puente ejecuta `python3 native/install.py --remove`. Retirarlo o desinstalar la extensión conserva SQLite.

**Si falla la conexión.** Comprueba el ID en `chrome://extensions` y vuelve a registrar con `python3 native/install.py --id ID_DE_LA_EXTENSION`. El registro de Chrome está en `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.swipefotos.digup.json`. Si mueves el proyecto retira primero el registro. El puente usa el comando interno `digup worker`, que puede cambiar entre versiones.

**Al actualizar de 0.4.1.** Las revisiones y decisiones se separan por cuenta. Tras leer una búsqueda, vuelve al panel de inicio para **Recuperar decisiones anteriores** si hay coincidencias. La recuperación es opcional, solo importa fotos presentes en esa búsqueda y permite revisarlas en el resumen. Los datos anteriores se conservan. Si no se identifica la cuenta, la revisión solo se puede retomar durante la página actual y DigUp queda oculto. Las preferencias se comparten.

## Usar

1. Entra a [photos.google.com](https://photos.google.com) y busca un tema (por ejemplo "carros").
2. Pulsa el botón azul **Revisar** (abajo a la derecha). Se abre el panel de inicio:
   - **Revisar estos resultados** (o **Continuar**, si ya habías empezado esta búsqueda)
   - **Centro de limpieza** para indexar meses y revisar la biblioteca local.
   - **Revisar por fecha**: abre la búsqueda de un mes o año (por ejemplo "noviembre 2022") y empieza sola.
     Al terminar un mes, el resumen ofrece **Siguiente mes →**.
   - **Ajustes**, **Estadísticas**, **Selección y respaldo** (ver abajo)
3. La extensión baja sola por los resultados para leer todas las fotos y luego las analiza con la IA.
4. En **Sugerencias de la IA** eliges por dónde empezar: cuadrículas de **Basura**, **Archivar**, **Repetidas** y
   **Borrosas u oscuras**, o **🔎 Buscar con palabras** dentro de los resultados (mejor en inglés: *people*, *night*, *red car*).
   En las cuadrículas, cada clic cambia la foto: 🗑 eliminar → ✓ conservar → 📦 archivar.
5. En el swipe:

   | Acción | Teclado | Mouse/trackpad |
   |---|---|---|
   | Eliminar | ← | arrastrar a la izquierda |
   | Conservar | ↑ (o →) | arrastrar a la derecha o hacia arriba |
   | Archivar | ↓ | arrastrar hacia abajo |
   | Deshacer la última | Z o ⌫ | botón "Deshacer" |
   | Ampliar la foto | Espacio | — |
   | Sonido del video | M | — |
   | Ver resumen | Enter | botón "Ver resumen" |
   | Volver | Esc desde los resultados de DigUp | botón "Volver" |

   Los videos se reproducen solos, sin sonido, en calidad baja. Arriba se ve la fecha de cada foto.
6. **Memoria entre búsquedas:** lo que decides vale para todas tus búsquedas. Si una foto sale en "carros" y en "autos",
   solo la decides una vez.
7. En el **resumen** hay dos tandas: **En papelera local** y **📦 Para archivar**. Marca una tanda a la vez:
   - Eliminar: la extensión selecciona las fotos y **tú pulsas la papelera** (quedan 60 días en la papelera).
   - Archivar: la extensión selecciona las fotos y **tú eliges ⋮ → Archivar** (o Mayús + A). Las fotos archivadas
     no se borran; solo salen de la vista principal.

## Por peso

**Por peso** (en el panel de inicio de una búsqueda ya leída y en “Sugerencias de la IA”) le pregunta a Google el tamaño del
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

- **Estadísticas:** fotos decididas, para eliminar, para archivar, conservadas, marcadas, por tipo y por búsqueda.
- **Selección y respaldo:**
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

## Marcado y pruebas

Antes de marcar, la extensión comprueba la selección previa y recorre la cuadrícula. Una selección previa o casillas que no se puedan verificar detienen el marcado. Si cambiaste los resultados, vuelve a leerlos. **Esc** y **Detener** interrumpen el marcado y conservan las casillas ya cambiadas. Comprueba siempre la selección en Google Fotos antes de usar la papelera o archivar.

Las siguientes pruebas usan datos sintéticos. La primera necesita Chrome en Aplicaciones. La segunda necesita Pillow y el modelo instalado de DigUp.

```bash
python3 test/safety.py
python3 test/digup.py
node test/library.cjs
node test/sync.cjs
node test/insights.cjs
node test/pump.cjs
node test/months.mjs
FFMPEG=/ruta/a/ffmpeg python3 test/media.py
FFMPEG=/ruta/a/ffmpeg node test/months.mjs
```

Las pruebas JavaScript necesitan Node moderno. Las dos pruebas con FFMPEG usan video sintético y requieren el complemento multimedia instalado. La de meses usa además Chrome, Pillow, el motor de DigUp instalado y un perfil temporal con una base aislada. Intercepta las solicitudes de la pestaña con una cuadrícula y miniaturas simuladas.

## Probar sin tocar tu cuenta

```bash
python3 test/mock_server.py
```

Abre `http://localhost:8765/search/carros` (o `?n=60` para menos fotos): es una copia simulada de la cuadrícula sin inyección automática de la extensión en localhost,
con fotos reales de picsum (algunas repetidas, borrosas u oscuras a propósito) y basura generada (chats, memes, facturas),
que se usa para probar la extensión.
`http://localhost:8765/test/ai-test.html` prueba solo el motor de IA.
