# Prompts utilizados en Epic Survival

## Sesión 1

### Paso 2. Preparación del entorno


//Comencé con este prompt para comprobar que estaba en la carpeta correcta.
Comprueba qué archivos y carpetas hay en el directorio actual. No crees, modifiques ni elimines nada. Indícame si encuentras `docs/diseno.md` y si puedes leer su contenido. 


//Con este prompt solicité que crease toda la esrtuctura:
Vamos a preparar el proyecto Epic Survival.

Lee primero el documento docs/diseno.md.

Quiero crear un proyecto utilizando:
- Vite.
- TypeScript en modo estricto.
- Three.js.

No utilices ningún motor de videojuegos ni frameworks adicionales.

Prepara la estructura inicial del proyecto e instala las dependencias necesarias.

Por ahora, únicamente quiero dejar preparado el entorno de desarrollo. No construyas todavía la escena 3D ni implementes mecánicas del videojuego.

Cuando termines:
1. Explícame qué archivos y carpetas has creado.
2. Indícame qué dependencias has instalado.
3. Comprueba que el proyecto arranca correctamente con npm run dev.
4. Explícame cómo puedo abrirlo en el navegador.

No modifiques ni elimines docs/diseno.md. 
### Paso 4. La escena
Lee `docs/diseno.md` y `AGENTS.md`.

Prepara la escena 3D inicial de Epic Survival utilizando Three.js y TypeScript.

Crea el archivo `src/mundo/escena.ts` y organiza el código para que contenga los elementos necesarios para representar una escena mínima:

- Renderer de Three.js.
- Cámara en perspectiva.
- Suelo con rejilla.
- Luz de relleno.
- Luz principal que proyecte sombras.
- Un cubo que pueda mostrar su sombra sobre el suelo.
- OrbitControls para poder girar la cámara con el ratón.

Separa la creación y configuración de la escena de la lógica del bucle de ejecución, que se implementará en el siguiente paso.

No implementes todavía el bucle ni otras mecánicas del videojuego.

Antes de modificar archivos, explica brevemente qué vas a crear y qué archivos necesitas modificar.

### Paso 5. El bucli: lógica a paso fijo
//He ampliado un poco el ejemplo de prompt de la sesión para acotar más la actuación del agente:
Lee `AGENTS.md` y revisa la implementación actual de `src/mundo/escena.ts` y `src/main.ts`.

Implementa el bucle de ejecución del proyecto Epic Survival en `src/nucleo/bucle.ts`.

Requisitos:

- La lógica del juego debe avanzar mediante un paso fijo de 1/60 segundos.
- El dibujo de la escena debe estar separado de la actualización de la lógica.
- Utiliza un acumulador de tiempo para gestionar los pasos fijos.
- Evita que una pausa o un fotograma muy lento provoque una acumulación excesiva de pasos de lógica.
- Actualiza los controles de cámara y representa la escena en cada fotograma.
- Haz que el cubo de demostración gire a una velocidad constante, independientemente de los FPS.
- Incluye un contador de FPS para medir la frecuencia de dibujo.
- Explica mediante un comentario en el código por qué la lógica utiliza un paso fijo y el dibujo se realiza por separado.

Modifica `src/main.ts` para iniciar el bucle utilizando la escena creada en el paso anterior.

No añadas todavía físicas, multijugador ni mecánicas propias de Epic Survival.

Antes de modificar los archivos, explica brevemente qué vas a hacer. 

### Paso 6. Los ojos del agente
Lee `AGENTS.md` y revisa la estructura actual de Epic Survival.

Quiero implementar el paso 6 de la sesión 1: crear una herramienta que abra el juego en Chromium sin interfaz gráfica (headless) y guarde una captura de pantalla en `capturas/captura.png`.

Antes de modificar nada:
1. Explícame cómo propones implementarlo.
2. Indica si necesitamos instalar alguna dependencia, como Playwright o Puppeteer.
3. Explica cómo se ejecutará la herramienta y cómo podrá el agente consultar la captura.

No modifiques todavía ningún archivo ni instales dependencias. Espera mi confirmación. 

### Paso 7. (opcional) Publicación en GitHub Pages
Quiero publicar la versión actual de mi videojuego Epic Survival en GitHub Pages.

Primero, revisa el estado actual del proyecto y comprueba:

1. Que el repositorio está correctamente conectado con GitHub.
2. Cuál es la rama principal.
3. Que el proyecto compila correctamente con Vite.
4. Qué configuración necesita GitHub Pages para publicar el juego.

Después, propón cómo configurar GitHub Actions para que el juego se publique automáticamente en GitHub Pages.

No modifiques ningún archivo todavía, no hagas commits ni pushes y no ejecutes ningún despliegue.

Explícame qué has comprobado y qué cambios propones antes de continuar.



## Sesión 2

### Paso 1. El escenario, en Blender y por guión
//He usado un prompt muy largo porque la parte del escenario es una parte fundamental para el jeugo y no la había detallado en diseno.md:

Vamos a comenzar a construir el primer escenario de nuestro videojuego, Epic Survival, utilizando Blender mediante un script de Python (`bpy` y, si es necesario, `bmesh`).

Antes de modificar nada

- Revisa `docs/diseno.md` para conocer el diseño general del videojuego.
- Inspecciona la estructura actual del proyecto y la escena existente en Three.js.
- Comprueba si hay scripts o herramientas de Blender ya creados.
- Respeta la arquitectura y las convenciones existentes.
- No modifiques archivos que no sean necesarios para este paso.

Escenario que queremos construir

El mapa 1 será una isla selvática:

- Isla de forma irregular, rodeada de agua.
- Terreno mayoritariamente llano, sin grandes pendientes.
- Algún pequeño desnivel o colina y quizá un acantilado en una parte de la costa.
- Un río serpenteante que recorra la isla.
- Un puente que permita cruzar el río.
- Muchísima vegetación: árboles altos, troncos gruesos, raíces, helechos, arbustos y maleza.
- Pocos caminos despejados y algunos claros pequeños.
- Rocas repartidas por el escenario.
- Una vegetación densa que haga que la mayor parte de la isla tenga aspecto salvaje y natural.

El estilo visual será 3D estilizado, tipo low-poly, pero con suficiente variedad para que la selva no parezca repetitiva.

Elementos que debemos mantener independientes

Deja los objetos organizados para poder identificarlos y trabajar con ellos posteriormente:

- Árboles decorativos.
- Algunos árboles especiales que podrán caer durante un terremoto u otro evento.
- Puente, que podrá romperse.
- Rocas y otros obstáculos.
- Vegetación decorativa.
- Terreno, río y costa.

Los objetos que puedan tener comportamientos propios deben conservarse como objetos independientes. No unas entre sí los árboles que podrán caer ni las partes del puente que puedan necesitar romperse.

Todavía no implementes las físicas ni los comportamientos de estos elementos.

4. Script y exportación

Crea el script:

`herramientas/blender/jungla.py`

Debe generar el escenario y exportarlo a:

`public/modelos/jungla.glb`

Requisitos:

- Define las dimensiones y parámetros principales mediante constantes al principio del script.
- Organiza el código en funciones para facilitar futuras modificaciones.
- Evita depender de operaciones manuales con el ratón.
- Utiliza geometría low-poly y controla el número de triángulos y objetos.
- Crea una estructura que permita modificar posteriormente la distribución de los elementos.
- Si es posible, deja agrupada la vegetación puramente decorativa para facilitar su optimización posterior.

Límites de este paso

En este primer paso céntrate exclusivamente en construir la geometría del escenario y exportarla.

No implementes todavía:
- La carga del GLB desde Three.js.
- Las propiedades personalizadas `colision` y `tipo`.
- Las físicas con Rapier.
- Los eventos meteorológicos.
- La lógica de caída de árboles o rotura del puente.
- Las texturas procedurales, el cielo ni la iluminación definitiva.

Todo eso corresponde a pasos posteriores de la sesión.

Comprobaciones

Al terminar:

1. Comprueba que el script genera correctamente el GLB, si Blender está disponible en el entorno.
2. Informa del tamaño del archivo exportado.
3. Informa del número aproximado de objetos y triángulos.
4. Indica qué elementos del escenario se han creado.
5. Explica cómo ejecutar de nuevo el script para regenerar el escenario.
6. Ejecuta las comprobaciones que sean posibles sin modificar innecesariamente el proyecto.

No hagas commits ni pushes. Los haré yo manualmente.

Si encuentras algún problema de arquitectura o una limitación técnica importante, explícala antes de tomar decisiones que cambien el diseño del proyecto.

//Cuando termina, le pido:
Quiero revisar visualmente el escenario de la jungla antes de dar por terminado el paso 1.

Muéstrame las cuatro imágenes de revisión que has generado:
- revision_panoramica.png
- revision_cenital.png
- revision_puente.png
- revision_desembocadura.png

Están en la carpeta temporal de Windows (%TEMP%).

Si puedes, adjúntalas directamente en la conversación para que pueda verlas. Si no, cópialas a una carpeta del proyecto, por ejemplo `docs/imagenes_revision/`, y dime dónde están.

No modifiques el escenario, no regeneres el GLB y no hagas commits ni pushes. Solo quiero visualizar las imágenes.

### Paso 2. Un convenio para hablar con el juego
Paso 2 de la sesión 2 de Epic Survival. Ya tenemos creado el escenario de la jungla con el script `herramientas/blender/jungla.py` y exportado el modelo `public/modelos/jungla.glb`.

Ahora quiero preparar el convenio de propiedades personalizadas que llevarán los objetos de Blender para que Three.js pueda leerlas después en `userData`.
Las propiedades serán `colision`, `tipo` y `altura`.

He pensado lo siguiente:

- Los árboles decorativos no podrán caer, pero sus troncos sí tendrán colisión para que el jugador no pueda atravesarlos. Las copas y las ramas no tendrán colisión.
- Hay 8 árboles que podrán caer. Queremos que el juego seleccione aleatoriamente cuáles pueden caer en cada partida.
- Las rocas y el puente tendrán colisión.
- El agua y la vegetación pequeña no tendrán colisión.
- El terreno tendrá colisión.

Quiero que revises cómo está organizado actualmente el escenario y el script de Blender y me hagas una propuesta de cómo asignar estas propiedades a los objetos.

También quiero que me expliques qué sentido tendría darle a la propiedad `altura`, qué valores podríamos utilizar y cómo exportar correctamente estas propiedades al GLB para que lleguen a Three.js.

Ten en cuenta que los árboles decorativos están agrupados y no quiero complicar innecesariamente el escenario ni tener que reconstruirlo.

De momento no modifiques ningún archivo ni regeneres el modelo. Solo quiero que estudies lo que tenemos y me propongas cómo hacerlo, explicándomelo de forma que pueda entenderlo.

// Prompt para que lo ejecute:
He revisado tu propuesta.
Quiero que ahora implementes el convenio de propiedades personalizadas en `herramientas/blender/jungla.py` y regeneres `public/modelos/jungla.glb`.
Las propiedades serán `colision`, `tipo` y `altura`, y deben exportarse como extras para que Three.js las reciba en `userData`. Recuerda activar `export_extras=True` en el exportador.

Importante:
- El terreno tendrá colisión y tipo "terreno".
- El agua del río y del mar no tendrá colisión y tendrá tipo "agua".
- Los árboles decorativos tendrán colisión únicamente en sus troncos. Las copas, hojas y ramas no tendrán colisión. Utiliza la solución A que propusiste: distinguir las partes mediante el material "tronco", sin reconstruir los árboles.
- Los ocho árboles candidatos a caer tendrán colisión, tipo "arbol_caidible" y altura de colisión de 3 metros.
- En cada partida se seleccionarán aleatoriamente entre 3 y 4 de esos ocho árboles. Esta selección corresponderá a la lógica del juego en Three.js, no a Blender. No implementes todavía esa lógica.
- Las seis rocas grandes tendrán colisión y tipo "roca". Su altura será la altura real de cada roca.
- Las rocas decorativas pequeñas no tendrán colisión.
- Los tramos y apoyos del puente tendrán colisión y tipo "puente". Para la propiedad altura utiliza la dimensión vertical de cada pieza, no la altura a la que está situada.
- Los arbustos, helechos, maleza, raíces y troncos caídos decorativos no tendrán colisión y tendrán tipo "vegetacion".

La propiedad `altura` representará siempre la altura del sólido de colisión, expresada en metros. Cuando no haya colisión, su valor será 0. Para el terreno, cuya colisión será la propia geometría, también será 0.
La altura de referencia del personaje será aproximadamente 1,8 metros. Mantenemos provisionalmente los 3 metros de colisión para los troncos de los árboles.
Ten en cuenta que los troncos caídos decorativos NO son lo mismo que los árboles que caen durante un terremoto: los primeros no tienen colisión y los segundos sí.
Antes de modificar nada, revisa de nuevo el script y aplica los cambios mínimos necesarios. Es importante conservar la geometría, los materiales, las posiciones y la distribución actuales.

Después regenera el GLB y comprueba:
1. Que todos los objetos tienen las tres propiedades.
2. Que las propiedades se exportan correctamente mediante extras.
3. Que Three.js las recibe en `userData` utilizando el GLTFLoader real del proyecto.
4. Que los troncos de los árboles decorativos se pueden distinguir de las copas por su material.
5. Que los ocho árboles candidatos siguen siendo objetos independientes.
6. Que la geometría y el número de objetos no han cambiado innecesariamente.
7. Que `npm run build` sigue funcionando.

No implementes todavía físicas con Rapier, caída de árboles, rotura del puente ni lógica de selección aleatoria en Three.js. Eso lo haremos en pasos posteriores.
No hagas commits ni pushes.
Cuando termines, explícame qué archivos has modificado, qué propiedades has asignado y qué comprobaciones has realizado. Si encuentras algún problema con estas decisiones, consúltamelo antes de cambiar el diseño.


### Paso 3. La carga del GLB
Vamos con la parte de cargar los escenarios GLB desde Three.js.
Antes de modificar nada, revisa la estructura actual del proyecto, especialmente cómo estamos creando la escena de Three.js, qué cargadores utilizamos y cómo está organizado el código de `src`.
Quiero que implementes un sistema común para cargar escenarios, no uno exclusivo de la jungla. Más adelante tendremos varios mapas y quiero poder reutilizar el mismo cargador para todos.

Para este paso necesito:
1. Cargar el archivo `public/modelos/jungla.glb` mediante `GLTFLoader` e integrarlo en la escena actual.
2. Mantener los materiales del modelo y comprobar que se visualizan correctamente.
3. Activar la posibilidad de proyectar y recibir sombras en los elementos que corresponda.
4. Recorrer los objetos cargados y recuperar sus propiedades personalizadas mediante `userData`: `colision`, `tipo` y `altura`.
5. Poder identificar los elementos del escenario por sus propiedades, sin buscar objetos por sus nombres internos de Blender.
6. Preparar el sistema para que pueda cargar otros escenarios GLB en el futuro, sin duplicar la lógica.

Quiero que el cargador permita acceder al modelo cargado y a la información de sus elementos para poder utilizarla posteriormente en el juego.

De momento vamos a trabajar únicamente con los elementos básicos del escenario: terreno, agua, árboles, rocas, puente y vegetación.

No implementes todavía:
- Física ni colisiones reales con Rapier.
- Caída de árboles ni rotura del puente.
- Tornados, tsunamis, terremotos ni otros peligros.
- Trampas ni objetos recogibles o protectores.
- Comportamientos especiales de los elementos.

Tampoco crees todavía los sistemas de aparición de jugadores si el modelo no contiene puntos de aparición. Comprueba si ya existen marcas para ello y, si no existen, explícame qué habría que añadir más adelante.
Ten en cuenta que el código debe seguir siendo TypeScript estricto y respetar la organización y el estilo que ya tiene el proyecto. No crees archivos duplicados ni modifiques partes que no sean necesarias para este paso.

Al terminar:
- Comprueba que el escenario se carga correctamente.
- Verifica que las propiedades de `userData` se recuperan correctamente.
- Ejecuta `npm run build` y corrige los errores que puedan aparecer.
- Explícame qué archivos has creado o modificado y qué hace cada uno.
- Indícame cómo has comprobado que funciona y qué queda pendiente.

No hagas commits ni pushes. Eso lo haré yo.

### Paso 4. Texturas sin descargar nada
Vamos a crear texturas procedurales con Canvas, sin descargar imágenes ni usar recursos externos.

Antes de modificar nada, revisa cómo están organizados los materiales del escenario y cómo se cargan actualmente en `src/mundo/escenario.ts` y `src/mundo/escena.ts`.

Quiero crear un módulo común `src/mundo/texturas.ts` que permita generar texturas reutilizables para los escenarios del juego.

En este paso quiero aplicar las texturas a dos elementos:

1. **El terreno:** generar una textura de tierra de aspecto natural, con variaciones de color, pequeñas piedras e irregularidades.
2. **Los troncos de los árboles:** generar una textura de corteza con vetas, variaciones de color y pequeños relieves.

Para cada material genera tres mapas coherentes entre sí:
- Color (color map).
- Normales (normal map).
- Rugosidad (roughness map).

Los tres mapas deben representar el mismo dibujo y sus detalles deben coincidir. Utiliza Canvas para generarlos mediante código.

Ten en cuenta lo siguiente:
- Las texturas deben poder repetirse para cubrir superficies grandes sin estirarse.
- Configura correctamente el wrapping y el tamaño de repetición.
- Utiliza los materiales PBR de Three.js que correspondan.
- Aplica la textura de corteza únicamente a los troncos, no a las copas ni a las hojas.
- Comprueba cómo están organizados los materiales del GLB para no modificar elementos que no correspondan.
- Mantén intactas las propiedades `userData` (`colision`, `tipo` y `altura`) que recuperamos en el paso 3.
- El sistema debe ser reutilizable para futuros escenarios, sin depender de que el mapa sea la jungla.

De momento no apliques texturas nuevas a las hojas, las rocas, el puente ni el agua.

No modifiques la geometría del escenario ni los scripts de Blender. Tampoco implementes físicas, colisiones reales, peligros, trampas ni comportamientos del juego.

Al terminar:
- Comprueba que las texturas se generan correctamente.
- Verifica que los tres mapas son coherentes entre sí.
- Comprueba visualmente que la tierra y los troncos muestran el detalle esperado.
- Ejecuta `npm run build` y corrige los errores que puedan aparecer.
- Explícame qué archivos has creado o modificado y cómo has aplicado las texturas.
- Indícame si hay alguna limitación o decisión que debamos revisar.

No hagas commits ni pushes. Eso lo haré yo.

//OpenCode detecta que el GLB no tiene coordenadas UV, por lo que no puede aplicar directamente las texturas procedurales que quiero generar.
Además, encuentra dos particularidades en la organización del escenario:
- Terreno: está formado por una única malla que utiliza cuatro materiales diferentes (`hierba`, `tierra`, `arena` y `roca`). Hay que aplicar las nuevas texturas únicamente a los materiales seleccionados.
- Árboles: el material `tronco` está compartido por los troncos de árboles en pie, raíces y troncos caídos. Quiero aplicar la textura de corteza solo a los troncos de los árboles en pie.
//El segundo prompt:

Gracias por el análisis. No modifiques todavía ningún archivo.

Mantenemos el objetivo del paso 4: crear un sistema reutilizable de texturas procedurales en `src/mundo/texturas.ts`, utilizando Canvas y aplicándolo inicialmente al terreno y a los troncos de los árboles.
Como el GLB no tiene coordenadas UV, quiero utilizar la opción 1: generar las UV en Three.js al cargar el escenario, sin modificar Blender, `jungla.py` ni el GLB.

Antes de implementar, estudia cómo resolver estos dos casos:
- Terreno: es una única malla con cuatro materiales (`hierba`, `tierra`, `arena` y `roca`). Necesitamos generar UV adecuadas para las superficies del terreno y aplicar inicialmente la textura procedural a los materiales de tierra y, si resulta coherente, hierba, sin alterar los materiales de arena y roca.

- Troncos: el material `tronco` está compartido por árboles decorativos, árboles caíbles, raíces y troncos caídos. Queremos aplicar la textura de corteza únicamente a los troncos de los árboles en pie, tanto decorativos como caíbles. No queremos texturizar raíces ni troncos caídos.

Quiero que propongas una solución que:
- Genere UV en Three.js sin modificar la geometría ni la forma visible de las mallas.
- Respete los materiales originales y sus propiedades PBR.
- Permita generar mapas de color, normales y rugosidad coherentes entre sí.
- Utilice repetición y mipmaps adecuados.
- No modifique `userData`, colisiones ni propiedades del escenario.
- Evite afectar a otros elementos que compartan materiales.

Explícame primero la solución técnica que propones para cada caso y qué archivos habría que modificar. Espera mi aprobación antes de implementar.

//Luego elijo una de las opciones que me plantea:

Apruebo la solución técnica propuesta.
En el punto 2 elijo **modulación del color original**. Quiero conservar los tonos originales de los materiales: tierra marrón y hierba verde, añadiendo las variaciones de color de las texturas procedurales.
Mantén también la rugosidad original de los materiales y utiliza los mapas para introducir variaciones sutiles, tal como propones.
Puedes implementar los cambios en los archivos indicados, respetando todas las condiciones del análisis:
- No modificar Blender, jungla.py ni el GLB.
- No modificar escenario.ts, bucle.ts ni main.ts.
- No alterar userData ni las propiedades de colisión.
- No afectar a raíces ni troncos caídos.
- Mantener intactos los materiales de arena y roca.
Realiza las comprobaciones previstas: compilación, ejecución en Chromium, revisión visual de las texturas y comprobación de la coherencia y continuidad de los tres mapas.
Cuando termines, explícame qué has implementado, qué archivos has modificado y los resultados de las pruebas. No hagas commits ni push.

//En las comprobaciones visuales apenas se ve diferencia así que le pido que aumente el contraste y la rugosidad:

### Paso 4 – Ajuste visual de las texturas procedurales

Quiero realizar una mejora moderada de las texturas procedurales del terreno de Epic Survival. Quiero que las texturas de tierra y hierba tengan algo más de riqueza visual y que sus detalles se distingan mejor durante la partida, manteniendo el aspecto natural y el estilo low-poly del escenario.

- Cambios solicitados:

**1. Mapa de color**
- Aumentar moderadamente el contraste de las variaciones de color.
- Tomar como referencia pasar de una desviación aproximada del 1 % a una variación del 2-3 %.
- Conseguir pequeñas diferencias entre zonas claras y oscuras, piedras y tierra.
- Mantener los tonos originales de los materiales: marrón para la tierra y verde para la hierba.
- Evitar que la textura parezca excesivamente manchada o artificial.

**2. Mapa de normales**
- Reforzar ligeramente el relieve de las pequeñas piedras, grietas e irregularidades.
- Conseguir que la iluminación permita apreciar mejor esos detalles.
- Evitar un relieve exagerado que haga que el terreno parezca rocoso o accidentado.

**3. Mapa de rugosidad**
- Introducir algo más de variación relacionada con el dibujo de la textura.
- Mantener una superficie predominantemente mate.
- Evitar reflejos brillantes o un aspecto plástico.

**4. Ruido de alta frecuencia**
- Revisar el ruido demasiado fino que aparece en la textura.
- Reducir el grano por píxel si es necesario para que, al acercar la cámara, no aparezcan manchas borrosas o granuladas.
- Conservar los detalles naturales de las piedras y pequeñas grietas.

IMPORTANTE:
- Mantener inicialmente la resolución de 1024 × 1024.
- Mantener la repetición de 4 metros.
- No aumentar todavía el consumo de memoria mediante texturas de 2048 × 2048.
- No modificar la geometría del escenario ni el archivo GLB.
- No modificar las propiedades `userData`, las colisiones ni los tipos de elementos.
- No modificar los materiales de arena, roca, agua, hojas, raíces ni troncos caídos.
- Mantener la textura de corteza de los árboles, salvo que sea imprescindible realizar algún ajuste para conservar su funcionamiento.
- No modificar el sistema de iluminación ni la cámara general del juego.

Después de los cambios:
1. Ejecuta `npm run build`.
2. Repite las capturas de diagnóstico del terreno:
   - Panorámica a 12,7 metros.
   - Vista de detalle a 4,4 metros.
   - Vista muy cercana a 1,6 metros.
3. Compara los resultados con las capturas anteriores.
4. Comprueba que se mantienen los tonos originales de tierra y hierba.
5. Comprueba que los tres mapas siguen representando los mismos detalles.
6. Comprueba que no aparecen costuras, patrones repetitivos evidentes ni errores en la consola.

-Quiero que me presentes:
- Los cambios realizados y los valores anteriores y nuevos.
- Las nuevas capturas.
- Una comparación visual con el resultado anterior.
- Los resultados de la compilación y las pruebas.
- Cualquier problema o limitación que siga existiendo.

No hagas commits ni pushes. Buscamos un resultado natural y coherente con Epic Survival.

### Paso 5 - Cielo y ambiente

Vamos a desarrollar el Paso 5 de la sesión 2 del proyecto Epic Survival.
El objetivo es incorporar una cúpula de cielo con degradado, niebla ambiental muy ligera y nubes instanciadas.
Antes de modificar nada, analiza la estructura actual del proyecto y prepara una propuesta detallada de implementación.

Quiero crear un cielo que rodee el escenario:
- Una cúpula con un degradado de color.
- La parte superior tendrá un tono más intenso.
- El color se irá aclarando progresivamente hacia el horizonte.
- El resultado debe encajar visualmente con el escenario de jungla actual.
- No debe ocultar ni interferir con la iluminación existente.

Añade niebla muy ligera. Quiero que el escenario siga viéndose con claridad y que la vegetación, los árboles y los elementos del mapa permanezcan visibles. Debe ser casi imperceptible,  que aporte una ligera integración visual entre el cielo y el escenario. NO debe reducir significativamente la visibilidad.
Propón valores iniciales conservadores para poder ajustarlos posteriormente.

Crea 30 nubes repartidas por el cielo:
- Usa geometría y material compartidos.
- Emplea `THREE.InstancedMesh`.
- Las 30 nubes tendrán posiciones, escalas y orientaciones diferentes.
- Estarán distribuidas de manera natural, sin formar una capa demasiado densa.
- Todas las nubes compartirán una única llamada de dibujo para su geometría y material.
- No crees 30 mallas independientes.

Para la integración en el proyecto, analiza:
- `src/mundo/escena.ts`
- `src/mundo/escenario.ts`
- `src/main.ts`
- La configuración actual de cámara, iluminación y sombras.
- La versión de Three.js y las características disponibles.

La implementación deberá estar en un nuevo archivo:
`src/mundo/cielo.ts`

La integración deberá respetar la arquitectura actual y evitar modificaciones innecesarias.

No modifiques:
- El escenario GLB.
- El script de Blender.
- Las propiedades `userData`.
- Las colisiones ni los tipos de elementos.
- Las texturas procedurales del Paso 4.
- La geometría del terreno.
- El sistema actual de iluminación, salvo que sea imprescindible y se justifique.

Haz algunas comprobaciones de rendimiento:
- Número de llamadas de dibujo (`draw calls`).
- Número de triángulos.
- Que las 30 nubes se dibujan mediante una sola llamada.
- Que el cielo y las nubes no generan problemas de rendimiento.
- Que no aparecen errores en la consola.

**No implementes nada todavía. No modifiques archivos.**

Entrega un informe que incluya:

1. Cómo está organizada actualmente la escena y dónde integrar el cielo.
2. Propuesta técnica para construir la cúpula y su degradado.
3. Propuesta de configuración de la niebla ligera.
4. Diseño de las 30 nubes instanciadas.
5. Cómo garantizar una única llamada de dibujo para las nubes.
6. Qué archivosprobar las llamadas de dibujo y los triángulos.
7. Posibles problemas de integración y cómo evitarlos.
Espera mi aprobación antes de implementar cualquier cambio.
No hagas commits ni pushes.


// Me da su propuesta y le pido que implemente teniendo en cuenta algunos detalles:

Implementa siguiendo el informe de análisis que ya has realizado.
La propuesta está aprobada con los ajustes:

-- Respecto al cielo:
Crea `src/mundo/cielo.ts` e implementa una cúpula de cielo con degradado:
- Parte superior de color azul más intenso: `#3A78C8`.
- Horizonte de color azul muy claro: `#D6E6F2`.
- Transición suave entre ambos colores.
- El degradado debe depender de la dirección mundial, no de la posición de la cámara.
- La cúpula debe rodear siempre la cámara, incluso cuando se aleje mucho con los controles orbitales.
- No debe interferir con la iluminación, las sombras ni los objetos del escenario.
Utiliza la solución técnica propuesta en el análisis, siempre que funcione correctamente con la versión actual de Three.js.

--Respecto a la niebla:
Añade niebla lineal muy ligera:
- Color idéntico al horizonte de la cúpula: `#D6E6F2`.
- Distancia inicial: `near = 150`, `far = 3500`.
- No aumentes la intensidad de la niebla respecto a estos valores.
- El escenario debe seguir viéndose con claridad.
- La niebla debe servir únicamente para integrar ligeramente los elementos lejanos con el horizonte.
Deja los valores configurables en `CONFIG_CIELO` para poder ajustarlos posteriormente.

--Respecto a las nubes
Implementa exactamente **30 nubes** mediante un único `THREE.InstancedMesh`.
Requisitos:
- Geometría compartida.
- Material compartido.
- Una sola llamada de dibujo para las 30 instancias.
- Cada nube tendrá una posición, escala y orientación diferentes.
- Utiliza una distribución determinista mediante una semilla, para que las posiciones sean reproducibles entre partidas y pruebas.
- Las nubes deben repartirse tanto por encima de la isla como alrededor de ella.
- No las concentres exclusivamente en el horizonte ni las coloques todas fuera de la isla.
- Debe haber nubes visibles desde la vista inicial.
- Evita una capa densa que oculte el cielo.
- Mantén una altura suficiente para que no tapen árboles ni elementos del escenario.
Puedes utilizar la geometría fusionada de varios icosaedros propuesta en el análisis, siempre que el resultado tenga una apariencia de nube reconocible y agradable.

La implementación debe quedar organizada así:
- Nuevo archivo: `src/mundo/cielo.ts`.
- Modificación mínima de `src/mundo/escena.ts` para integrar el cielo.

No modifiques otros archivos salvo que sea estrictamente necesario. Si necesitas hacerlo, explica primero el motivo.

Respeta la arquitectura existente y utiliza tipos compatibles con TypeScript estricto.

No modifiques:
- `src/mundo/escenario.ts`.
- `src/mundo/texturas.ts`.
- `src/nucleo/bucle.ts`.
- `src/main.ts`.
- El modelo GLB.
- El script de Blender.
- Las propiedades `userData`.
- Las colisiones ni los tipos de elementos.
- La geometría del terreno.
- La iluminación ni el sistema de sombras existentes.

Al terminar:
1. Ejecuta `npm run build`.
2. Comprueba que no hay errores de TypeScript.
3. Comprueba que no aparecen errores en la consola del navegador.
4. Verifica que hay exactamente un `THREE.InstancedMesh` para las 30 nubes.
5. Comprueba que ocultar las nubes reduce `renderer.info.render.calls` exactamente en una llamada.
6. Comprueba que la cúpula no tapa el escenario ni deja aparecer el fondo oscuro al alejar la cámara.
7. Comprueba visualmente el degradado, las nubes y la niebla desde distintos ángulos y distancias.
8. Mide las llamadas de dibujo y los triángulos antes y después de incorporar el cielo.

Compara los resultados con la línea base del análisis:
- 79 llamadas de dibujo antes.
- 99.068 triángulos antes.
- Aproximadamente 81 llamadas de dibujo después.
- Aproximadamente 112.000 triángulos después.

Explica cualquier diferencia respecto a estas cifras.
Si es posible, prepara capturas de la vista inicial, una vista desde arriba y una vista alejada para poder revisarlas.

Cuando termines, entrega un informe que incluya:
- Archivos creados y modificados.
- Cómo funciona la cúpula y su degradado.
- Configuración definitiva de la niebla.
- Cómo se generan y distribuyen las 30 nubes.
- Número real de llamadas de dibujo y triángulos.
- Resultado de la compilación y las pruebas.
- Capturas disponibles y sus ubicaciones.
- Problemas encontrados y posibles limitaciones.

Importante: no hagas commits ni pushes. Los cambios de Git los realizaré yo manualmente.


### Paso 6 - La luz
//Como ya hay algo de luz, antes de empezar, le pido que analice:
Vamos a comenzar el Paso 6 de la sesión 2: iluminación.
Antes de realizar cambios, analiza la implementación actual y prepara una propuesta de mejora. En esta fase NO debes modificar ningún archivo.

El profesor me ha explicado los cuatro tipos de iluminación disponibles en Three.js:
- Luz ambiente (`AmbientLight`).
- Luz direccional (`DirectionalLight`).
- Luz puntual (`PointLight`).
- Foco (`SpotLight`).

Sin embargo, no necesito incorporar los cuatro tipos al videojuego.

El propio profesor, en su ejemplo práctico, utiliza:
- Un sol con sombras que cubren todo su escenario.
- Una luz de relleno.
- Un mapa de entorno para conseguir reflejos en los materiales metálicos.

Quiero seguir ese mismo planteamiento, adaptándolo a Epic Survival.

#### A. Luz solar con sombras (direccional)

Debe:
- Iluminar de forma natural toda la isla.
- Proyectar sombras de los árboles, rocas, puente y demás elementos que corresponda.
- Tener una cobertura de sombras suficiente para abarcar todo el escenario jugable.
- Mantener una resolución y una calidad de sombras adecuadas, evitando un coste de rendimiento excesivo.
- Conseguir sombras visibles y definidas, sin que aparezcan artefactos, cortes o zonas sin iluminar correctamente.


#### B. Luz de relleno (secundaria suave que evite zonas de sombra demasiado oscuras)


Actualmente ya existe una `AmbientLight`. Analiza si su configuración actual resulta suficiente.
Buscamos una iluminación natural, con contraste entre zonas iluminadas y sombreadas. No queremos que la luz de relleno elimine la sensación de volumen ni que haga desaparecer las sombras.

#### C. Mapa de entorno

Queremos incorporar un mapa de entorno que aporte reflejos a los materiales y mejore especialmente el aspecto de los elementos metálicos.
Analiza:
- Qué materiales utiliza actualmente el escenario.
- Si existen materiales metálicos o si los incorporaremos más adelante.
- Qué solución de mapa de entorno ofrece Three.js que encaje mejor con nuestro proyecto.
- Si podemos generar o utilizar el entorno sin descargar imágenes ni depender de servicios externos.
- Cómo integrarlo sin modificar las texturas procedurales que ya tenemos.

No queremos cambiar indiscriminadamente los materiales existentes.

Para hacerlo, analiza:

- `src/mundo/escena.ts`
- `src/mundo/escenario.ts`
- `src/mundo/texturas.ts`
- `src/mundo/cielo.ts`

También puedes revisar otros archivos si necesitas comprender la configuración del renderer, la cámara o el bucle de renderizado.

- No modifiques ningún archivo.
- No implementes luces nuevas.
- No cambies las intensidades actuales.
- No modifiques la configuración de sombras.
- No alteres materiales ni texturas.
- No cambies el cielo, la niebla ni las nubes.
- No modifiques el modelo GLB ni el script de Blender.
- No instales dependencias.
- No realices commits ni pushes.

Prepara un informe que incluya:

1. Cómo está configurada actualmente la iluminación.
2. Qué tenemos ya conseguido y qué falta para completar el Paso 6.
3. Si la luz direccional actual cubre correctamente toda la isla con sus sombras.
4. Qué cambios recomendarías para mejorar la luz solar y la cámara de sombras.
5. Qué ajustes propones para la luz de relleno.
6. Qué solución recomiendas para incorporar el mapa de entorno.
7. Qué materiales actuales podrían beneficiarse de él y cómo se podrían preparar los futuros materiales metálicos.
8. Qué archivos habría que modificar y si sería necesario crear alguno nuevo.
9. Qué posibles problemas de rendimiento o calidad deberíamos vigilar.

Justifica las recomendaciones teniendo en cuenta las dimensiones del escenario y el rendimiento del videojuego.

**Importante:** quiero una iluminación natural y agradable para una jungla de supervivencia. No busco una iluminación espectacular a costa de perder visibilidad, rendimiento o legibilidad del escenario.

Termina con una propuesta concreta de implementación, pero no realices ningún cambio hasta que haya revisado y aprobado el análisis.

// La propuesta en general me parece apropiada así que le pido que la implemente con pequeñas modificaciones:

Apruebo tu propuesta de implementación del Paso 6, con estos ajustes:
1. Sombras del sol: utiliza ±110 m en lugar de ±100 m para conservar algo más de margen de cobertura. Mantén el mapa de 2048 × 2048. Prueba `normalBias = 0.3` y `radius = 2`, comprobando visualmente que las sombras no presentan artefactos ni se separan del suelo. Near y far pueden ser 50 y 300, siempre que la cobertura siga siendo correcta.
2. Luz de relleno: mantén la `AmbientLight` blanca actual, con intensidad 0,45. No cambies su color ni añadas otra luz.
3. Mapa de entorno: crea `src/mundo/entorno.ts` con el entorno procedural mediante Canvas que propones, utilizando los colores del cielo y una representación de la vegetación y el sol. Empieza con `environmentIntensity = 0.3`.
No modifiques los materiales ni las texturas existentes.
Integra los cambios en `src/mundo/escena.ts`, respetando el resto de la implementación.
Después comprueba la cobertura de sombras, los reflejos del agua, el brillo de las nubes, los colores de la jungla y el rendimiento. Ejecuta también `npm run build`.
No modifiques ningún otro archivo salvo que sea imprescindible, no instales dependencias y no hagas commits ni pushes.
Presenta un informe al terminar.

## Sesión 3

### Paso 1 - El modelo del robot

Paso 1 de la sesión 3 de Epic Survival: preparar los modelos de los personajes y sus animaciones.

He creado una carpeta llamada `personajes` dentro del proyecto y he introducido en ella los recursos descargados de Quaternius:

- Los modelos humanos del Universal Base Characters Kit.
- Los recursos de peinados y texturas.
- Las animaciones descargadas de Universal Animation Library.

Antes de escribir código, quiero que examines todos estos recursos y me expliques qué tenemos.

**Tareas:**

1. Examina la estructura completa de la carpeta `personajes` y enumera su contenido.
2. Identifica los modelos 3D disponibles, sus formatos y sus características.
3. Comprueba si los modelos tienen esqueleto (rig/skin), identifica sus huesos y averigua si los modelos masculino y femenino comparten la misma estructura de esqueleto.
4. Examina las animaciones disponibles: formatos, nombres, cantidad y movimientos que representan.
5. Comprueba si las animaciones utilizan un esqueleto compatible con los modelos humanos.
6. Investiga si será necesario realizar retargeting para utilizar las animaciones con los personajes.
7. Identifica las texturas, materiales, peinados y demás recursos disponibles.
8. Indica qué archivos necesito para trabajar con Three.js y cuáles son auxiliares o específicos de otros motores.

**Importante:**
- No modifiques, muevas, renombres ni elimines ningún archivo.
- No escribas código todavía.
- No integres los modelos en el juego.
- No inventes información si no puedes comprobarla directamente.

Al terminar, presenta un informe claro y organizado con los recursos disponibles, sus características, las posibles incompatibilidades y tu recomendación sobre cómo utilizarlos en Epic Survival.

//Tras su análisis, le pido una comprobación técnica y visual:
Realiza una prueba técnica de animaciones para Epic Survival.
Utiliza los modelos masculino y femenino de Quaternius y el archivo `UAL1_Standard.glb` (sin root motion).

Comprueba estas cuatro animaciones:
- `Idle_Loop`: reposo.
- `Walk_Loop`: caminar.
- `Sprint_Loop`: correr.
- `Death01`: morir y quedar tumbado.

Crea una prueba visual sencilla en Three.js que permita reproducir y comparar las cuatro animaciones en ambos modelos.
Comprueba primero la reproducción directa y detecta posibles deformaciones. Si es necesario, adapta las animaciones conservando las proporciones originales de los personajes.
Los dos modelos deben mantener sus dimensiones y proporciones corporales. No modifiques los originales.
No implementes todavía la clase definitiva `Personaje` ni integres los modelos en el juego.
Antes de empezar, indica qué archivos vas a crear o modificar. No hagas commits ni pushes.

//Luego ya paso a:

Implementa el sistema de personajes de Epic Survival:

1. Crea una clase común `Personaje` que cargue y clone correctamente los modelos, conservando sus esqueletos.
2. Permite cambiar el color del material principal.
3. Incorpora las cuatro animaciones seleccionadas (Idle_Loop, Walk_Loop, Sprint_Loop y Death01), con fundidos entre ellas.
4. Aplica el retargeting por delta que hemos probado en `src/pruebas/retarget.ts`.
5. Crea ocho configuraciones jugables: Leñador, Boy Scout, Safari, Fotógrafo, Caperucita, Aventurera, Naturalista y Guardabosques.
6. Utiliza las dos bases de Quaternius (masculina y femenina) y combina los peinados, barba y recursos disponibles para diferenciarlos. No inventes accesorios que no existan.
7. Reutiliza el código y los recursos de la prueba técnica cuando sea posible. No modifiques los originales de `personajes/`.
8. Mantén TypeScript estricto y la estructura actual del proyecto.
9. Antes de empezar, indica qué archivos vas a crear o modificar y cómo organizarás las ocho configuraciones. Después implementa y verifica con `npx tsc --noEmit` y `npm run build`.
10. No hagas commits ni pushes.

//La ejecución resulta un poco desastrosa: no se respetan los modelos masculinos y femeninos, y los colores son muy similares. Siguient prompt:

Revisa la demo de personajes y analiza estos problemas. No modifiques archivos todavía.

1. Comprueba por qué aparecen 5 personajes masculinos y 3 femeninos. Deben ser exactamente 4 de cada género, según las ocho configuraciones previstas.
El diseño previsto es exactamente:
- 4 masculinos: Leñador, Boy Scout, Safari y Fotógrafo.
- 4 femeninos: Caperucita, Aventurera, Naturalista y Guardabosques.
2. Analiza cómo se están aplicando los colores y por qué resultan tan similares. Propón una paleta claramente diferenciada que no tiña la piel.
3. Inspecciona los recursos de personajes/ para comprobar si existen prendas de ropa aprovechables.
4. Si no hay ropa, estudia cómo podríamos crear una indumentaria común para los ocho personajes (pantalones y camiseta, peto o chaleco), adaptada a sus esqueletos.
5. Propón la solución técnica más sencilla y explica qué archivos habría que crear o modificar.

No implementes nada todavía. No modifiques los recursos originales ni hagas commits o pushes.

//Reviso su propuesta para solucionar los problemas detectados y le doy la aprobación.

Sí, luz verde. Implementa la solución en el orden propuesto.
Presta especial atención a que las prendas no tengan agujeros ni se separen del cuerpo durante las animaciones. Comprueba visualmente los ocho personajes en reposo, caminando y tumbados.
Verifica también que la piel conserva su textura y color originales y que las ocho camisetas tienen colores claramente diferenciados.
No modifiques ningún otro archivo fuera de los indicados. Ejecuta las verificaciones previstas y no hagas commits ni pushes. 

### Paso 2 - El personaje
//**Este paso ya está implementado en Epic Survival.** En lugar de clonar un robot, he creado la clase `Personaje`, que clona los modelos humanos conservando sus esqueletos y materiales propios. También he incorporado las cuatro animaciones seleccionadas (reposo, caminar, correr y morir), con adaptación a los modelos y fundidos entre ellas. Además, he creado las ocho configuraciones de personajes. Por tanto, no es necesario repetir este trabajo.

### Paso 3 - La entrada
Implementa el sistema de entrada de Epic Survival en `src/nucleo/entrada.ts`.
Unifica teclado, ratón y mando en una misma estructura `Entrada`, independiente del dispositivo.

Controles:
- Teclado: flechas para avanzar(flecha hacia arriba), retroceder(flecha hacia abajo) y girar(izda y derecha); Shift activa el sprint.
- Ratón: botón izquierdo mantenido para avanzar; movimiento horizontal para girar; botón derecho activa el sprint.
- Mando: stick izquierdo para avanzar, retroceder y girar; botón RB activa el sprint.
- Sprint: se activa con una pulsación y dura un tiempo limitado, sin mantener el botón. Funciona incluso estando parado, avanzando en la dirección hacia la que mira el personaje.

No implementes salto por ahora. Las acciones de pulsación deben notificarse una sola vez por activación.
Mantén TypeScript estricto. Antes de modificar archivos, indica cuáles vas a crear o modificar. No hagas commits ni pushes.

### Paso 4 - El movimiento
Analiza cómo está organizado actualmente el proyecto para preparar la implementación del movimiento de los personajes.

Revisa:
- `src/nucleo/entrada.ts`
- `src/personajes/personaje.ts`
- `src/nucleo/bucle.ts`
- `src/mundo/escena.ts`

Explica cómo se actualizan actualmente los personajes y la cámara, y cómo podríamos conectar el sistema de entrada con el futuro controlador de movimiento.

**Solo análisis:** no modifiques ni crees archivos.

//Indica que con la cámara controlada por ratón, y los controladores también, que va a haber conflictos, así que le pido:
Prepara un plan para implementar el movimiento de Epic Survival.

Quiero:
- Crear un controlador que conecte `entrada.ts` con `Personaje`.
- Movimiento con aceleración e inercia.
- Caminar y esprintar usando las cuatro animaciones ya disponibles.
- Girar el personaje según las entradas recibidas.
- Sin salto por ahora.
- Cámara en tercera persona, siempre detrás del personaje, a altura y distancia fijas, siguiéndolo automáticamente.
- Eliminar el conflicto actual con OrbitControls.

Revisa cómo integrar todo en `bucle.ts` y `main.ts`, y propón velocidades y parámetros iniciales.

Indica qué archivos crearías o modificarías y qué responsabilidad tendría cada uno.

**Solo prepara el plan. No crees ni modifiques archivos. No hagas commits ni pushes.**


//Tras ello, apruebo la implementación con matices:

Apruebo el plan de implementación. Puedes empezar a modificar los archivos.
Ten en cuenta estos ajustes:
- Corrige las fórmulas de aceleración y frenado, multiplicando por el paso de tiempo para mantener un movimiento independiente de los FPS.
- No implementes salto ni gravedad todavía. El personaje se mueve sobre el suelo imaginario.
- Utiliza al Leñador como personaje inicial.
- La cámara será fija en tercera persona, siempre detrás del personaje, a 4,5 m de distancia y 2,2 m de altura, sin controles manuales.

Implementa las fases propuestas: controlador de movimiento, cámara, integración en el bucle y conexión desde main.ts.
Respeta la separación entre entrada, movimiento y animaciones. No modifiques los originales de Quaternius.
Mantén TypeScript estricto. Ejecuta `npx tsc --noEmit`, `npm run build` y las pruebas necesarias. Si detectas problemas, corrígelos y vuelve a verificar.
No hagas commits ni pushes.

//El resultado es visualmente bueno... Exceptuando que camina todo el rato a nivel 0 y por tanto, por debajo del terreno:
Analiza cómo está construido actualmente el terreno de Epic Survival y cómo podemos adaptar la altura del personaje a su superficie.
Revisa:
- Cómo se genera y posiciona el terreno.
- Cómo podemos obtener la altura del suelo en unas coordenadas X/Z.
- Por qué el personaje aparece por debajo del terreno al comenzar en (0,0,0).
- Cómo integrar la adaptación de altura en el controlador de movimiento, tanto al iniciar como al caminar por pendientes.
Propón una solución sencilla que encaje con la arquitectura actual y permita incorporar físicas más adelante.

**Solo análisis:** no crees ni modifiques archivos. No hagas commits ni pushes.

//Luego le pido:
Implementa el primer paso de la adaptación al terreno de Epic Survival.
Crea `src/mundo/suelo.ts` con una función `crearConsultaSuelo(escenario)` que:
- Obtenga las mallas del terreno mediante `porTipo('terreno')`.
- Utilice un Raycaster reutilizable para consultar la altura en coordenadas X/Z.
- Lance el rayo desde arriba hacia abajo.
- Devuelva la altura de la primera intersección o `null` si no encuentra terreno.
- Actualice las matrices del modelo antes de realizar las consultas.
No incluyas las mallas de agua ni los puentes.
Revisa los tipos y la organización actual del proyecto para integrar correctamente esta función.
No modifiques ningún otro archivo. No hagas commits ni pushes.

//Le confirmo que integre

Integra la consulta del terreno creada en `src/mundo/suelo.ts` en el movimiento de Epic Survival.
Modifica únicamente:
- `src/main.ts`: crea la consulta del suelo y coloca inicialmente al Leñador en la altura devuelta para (0,0), usando 0 como alternativa si devuelve null. Hazlo antes del primer fotograma.
- `src/nucleo/movimiento.ts`: recibe la función `ConsultaSuelo` como dependencia y actualiza `personaje.objeto.position.y` después de la traslación horizontal, consultando la altura en X/Z. Si devuelve null, conserva la altura actual.

Mantén el movimiento horizontal, la aceleración, el giro y las animaciones actuales sin cambios.
No implementes salto, gravedad, agua ni puentes. Los puentes quedan pendientes para una fase posterior.
Antes de modificar, indica qué cambios vas a realizar. Después ejecuta `npx tsc --noEmit`, `npm run build` y las pruebas pertinentes.
No modifiques ningún otro archivo. No hagas commits ni pushes.

//Ahora ya vemos cómo camina sobre la superficie, nos falta solucionar los puentes:

Analiza cómo incorporar los cinco puentes a la consulta de superficies de `src/mundo/suelo.ts`.
Comprueba:
- Cómo están identificados los puentes en el GLB y sus metadatos.
- Cómo obtener la altura de sus superficies transitables.
- Cómo distinguir cuándo el personaje puede subir al tablero y cuándo debe seguir por el lecho del río.
- Cómo adaptar `ConsultaSuelo` para tener en cuenta la altura actual del personaje.
Propón una solución sencilla que permita subir desde la orilla, cruzar el puente y bajar al terreno.
No implementes colisiones generales, gravedad ni salto.
Solo análisis: no crees ni modifiques archivos. No hagas commits ni pushes.

//Acepto su propuesta y le pido que implemente:

Implementa la adaptación del movimiento para que el personaje pueda subir, cruzar y bajar de los puentes.
Antes de modificar, indica brevemente los cambios previstos. Después:
- Modifica únicamente `src/mundo/suelo.ts`, `src/nucleo/movimiento.ts` y `src/main.ts`.
- Amplía `ConsultaSuelo` para recibir `(x, z, yActual)`.
- En los puentes, utiliza 9 sondas para salvar los huecos entre tablones y evitar que las barandillas determinen la altura.
- Comprueba expresamente los extremos y apoyos: la altura transitable debe ser la cubierta (aprox. 2,23 m), nunca la de los apoyos ni la de las barandillas (2,93 m).
- Permite subir al puente solo si su altura no supera `yActual + 0,75`. Si es accesible, elige la mayor altura entre terreno y puente.
- Mantén el terreno como hasta ahora y excluye el agua.
- En `main.ts`, adapta la consulta inicial a `suelo(0, 0, 0) ?? 0`.
- En movimiento, consulta usando la posición actual después del desplazamiento. Si no hay superficie, conserva la altura actual.

No añadas salto, gravedad ni colisiones generales. No modifiques modelos, Blender, documentación ni otros archivos.

Verifica TypeScript, build y las pruebas existentes. Añade pruebas para subir desde ambas orillas, cruzar el puente, pasar por debajo sin subir al tablero, atravesar los huecos y conservar la altura cuando no haya superficie.

No hagas commits ni pushes.

### Paso 5 - La cámara en tercera persona

//En este punto, he decidido mantener los controles actuales del personaje y añadir control independiente de cámara con ratón o segundo stick del mando. Así nadie está obligado a utilizar teclado y ratón simultáneamente (con solo teclado, pues la cámara sigue al personaje) y conservamos la jugabilidad que ya funciona.

Analiza cómo adaptar la cámara actual de Epic Survival a los requisitos:
- Cámara en tercera persona con giro horizontal e inclinación vertical.
- Seguimiento suave del personaje, con un pequeño retardo.
- Ratón para controlar la cámara, sin mover al personaje.
- Stick derecho del mando para controlar la cámara.
- Mantener intactos los controles actuales del personaje (flechas, Shift y ratón).
- El movimiento debe ser relativo a la orientación de la cámara cuando se avanza.
- El personaje no debe girar automáticamente al mover la cámara.
- Centralizar todos los parámetros numéricos en `src/config.ts`.

Revisa la arquitectura actual y explica qué archivos habría que crear o modificar y cómo conectar los controles.
Solo análisis: no crees ni modifiques archivos. No hagas commits ni pushes.

//En su propuesta detecto algunso problemas que no había previsto así que opto por una de las opciones qu eme ofrece:
Implementa el paso 5 de Epic Survival: cámara en tercera persona con giro, inclinación y seguimiento suave.
Sigue el modelo C del análisis:
- El ratón y el stick derecho giran e inclinan la cámara sin mover al personaje.
- Las flechas giran al personaje y a la cámara conjuntamente.
- Al avanzar, el personaje se desplaza según la orientación de la cámara y se alinea progresivamente con ella.
- En reposo, el personaje conserva su orientación.
- Mantén los controles actuales de teclado, ratón y mando.
Centraliza los parámetros numéricos del juego en `src/config.ts`: entrada, cámara, movimiento, suelo y bucle. No incluyas luces ni configuración gráfica.
Crea o modifica únicamente los archivos identificados en el análisis:
`src/config.ts`, `src/nucleo/entrada.ts`, `src/nucleo/camara.ts`, `src/nucleo/movimiento.ts` y `src/main.ts`.

Antes de implementar, indica brevemente los cambios previstos. Después realiza los cambios y verifica TypeScript, build y las pruebas existentes. Actualiza o añade pruebas para el giro e inclinación de cámara, movimiento relativo, seguimiento suave y conservación de los controles actuales.

No modifiques modelos, Blender, documentación ni otros archivos. No hagas commits ni pushes.

### Paso 6 - Los números, juntos

//En mi juego, los personajes no saltan, así que de momento no necesito implementar salto ni tampoco gravedad. Primero pido un análisis para conocer la situación actual:

Ahora quiero centralizar en src/config.ts todos los parámetros de configuración del juego, como las velocidades, la aceleración, el giro, la cámara y los controles, para poder ajustar su comportamiento desde un único archivo:
1. Examina `src/config.ts` y comprueba qué parámetros están centralizados.
2. Revisa el resto de `src/` para localizar valores numéricos de configuración que sigan repartidos por el código.
3. Comprueba especialmente velocidades, aceleración, giro, cámara, entrada y bucle.
4. Distingue los parámetros configurables de los valores numéricos propios de cálculos, geometría o algoritmos que no necesitan centralizarse.
5. Comprueba que los valores centralizados se utilizan realmente desde `CONFIG`.
6. Indica si hay parámetros duplicados, inconsistencias o valores pendientes de centralizar.

**Importante:**
- No implementaremos salto ni gravedad por ahora.
- La gravedad se estudiará cuando incorporemos físicas y eventos.
- No añadas parámetros para mecánicas todavía inexistentes.
- No modifiques ni crees archivos.
- No hagas commits ni pushes.

Entrega un informe breve con las comprobaciones realizadas, los posibles ajustes pendientes y tu propuesta.

//Prompt para implementar cambios:

Implementa la propuesta para los pendientes detectados en el informe:

1. Añade una sección `animacion` en `src/config.ts` con `fusionSegundos: 0.25`.
2. Modifica `src/personajes/personaje.ts` para utilizar `CONFIG.animacion.fusionSegundos` en lugar de la constante local `FUSION_SEGUNDOS`.
3. Mantén el límite `0.9` de la zona muerta como invariante interno, sin moverlo a CONFIG.
4. Corrige el comentario de cabecera de `config.ts` para describir correctamente su alcance.

No añadas parámetros de salto, gravedad ni físicas.
Modifica únicamente `src/config.ts` y `src/personajes/personaje.ts`.

Antes de implementar, indica brevemente los cambios previstos. Después verifica TypeScript, build y las pruebas existentes.
No modifiques documentación ni otros archivos. No hagas commits ni pushes.

//PROBLEMAS DE LA SESIÓN //
Al subir a GitPages, compruebo que el juego no se ve. En la consola del navegador averiguo que no se están encontrando los personajes, prompt para opencode:

Investiga por qué Epic Survival muestra una pantalla negra en GitHub Pages.
En la consola aparecen errores 404 al cargar los modelos y animaciones de Quaternius desde la carpeta `personajes/`. El escenario jungla.glb sí carga correctamente.

Comprueba:
1. Si los modelos, animaciones, peinados y texturas existen en el proyecto.
2. Si esos archivos están incluidos en Git y se han subido a GitHub.
3. Si `.gitignore` excluye alguno de esos recursos.
4. Si las rutas utilizadas por los cargadores coinciden exactamente con las ubicaciones y nombres reales.
5. Si la configuración de Vite y GitHub Pages afecta a esas rutas.

No modifiques ni crees archivos. No hagas commits ni pushes.
Entrega un diagnóstico indicando la causa concreta de los errores 404 y la solución mínima recomendada.

//Los personajes no estaban dentro de public y por eso Vite no los cargaba.

## Sesión 4

### Paso 1 - El mundo físico

//Primero le pido que analice qué tenemos:

Audita el proyecto Epic Survival para incorporar Rapier.
**Solo lectura. No modifiques ni crees archivos.**
Comprueba:
1. Cómo se cargan actualmente los escenarios GLB.
2. Cómo se identifican y recuperan las mallas marcadas con `colision` en Blender.
3. Qué tipos de elementos tienen actualmente esa marca.
4. Cómo se construye actualmente la consulta del suelo y cómo se gestionan los puentes.
5. Si existen plataformas u otros elementos móviles que necesiten cuerpos cinemáticos.
6. Si Rapier ya está instalado o aparece en alguna parte del proyecto.

Devuelve un diagnóstico breve con los archivos implicados, cómo funciona actualmente el sistema y qué habría que adaptar para incorporar Rapier sin romper el movimiento, el suelo ni los puentes.

No implementes nada ni hagas commits o pushes.

//Me quedan algunas dudas sobre los árboles, y como son un elemento importante en el juego, le pido que analice:

Investiga qué contiene exactamente el único elemento de tipo `arbol` con `colision=true` del archivo `modelos/jungla.glb`.

**Solo lectura. No modifiques ni crees archivos.**
Comprueba:
1. Su nombre e identificador dentro del GLB.
2. Cuántos nodos y mallas contiene.
3. Si agrupa varios árboles o representa un único árbol.
4. Qué geometrías y materiales contiene.
5. Si es posible distinguir los troncos de las copas mediante los materiales o la estructura de las mallas.
6. Si existen otros árboles en el GLB que no estén marcados para colisión.
Devuelve un diagnóstico breve que permita saber cómo generar las colisiones de los árboles normales sin bloquear la vegetación ni las copas.

No implementes nada ni hagas commits o pushes.

//Pasamos a la implementación:

Implementa la incorporaración de Rapier y crea `src/fisica/mundo.ts`.

1. Instala `@dimforge/rapier3d-compat` como dependencia real, respetando AGENTS.md.
2. Inicializa Rapier de forma asíncrona.
3. Crea el mundo físico y su gravedad.
4. Construye un único collider trimesh estático con el terreno, los puentes y exclusivamente la primitiva de material `tronco` del objeto `arboles_decorativos`.
5. No incluyas las copas ni la vegetación sin colisión.
6. Mantén los ocho árboles caíbles fuera del collider general: necesitarán cuerpos independientes para poder caer posteriormente.
7. Investiga las seis rocas marcadas con colisión y no las incorpores sin comprobar qué elementos representan.
8. No modifiques todavía el controlador del personaje, el movimiento ni la consulta del suelo.
9. Mantén la arquitectura y el estilo del proyecto. Añade únicamente lo necesario para este paso.

Verifica TypeScript y build. Informa de los archivos modificados, la geometría incorporada al collider y cualquier problema encontrado.

No hagas commits ni pushes.

// Prompt para incorporar las rocas:

Modifica `src/fisica/mundo.ts` para incorporar también las seis rocas `roca_obstaculo_01..06` al collider trimesh estático general.

1. Localiza los seis elementos mediante sus identificadores o propiedades existentes.
2. Incorpora sus geometrías respetando sus transformaciones `matrixWorld`.
3. Mantén un único cuerpo fijo y un único colisionador trimesh.
4. Conserva todo lo ya incorporado: terreno, puentes y exclusivamente los troncos de los árboles decorativos.
5. No incluyas copas, vegetación ni los ocho árboles caíbles.
6. No modifiques ningún otro archivo.

Verifica TypeScript, build y el recuento final de triángulos. Informa del resultado y de los archivos modificados.

No hagas commits ni pushes.

### Paso 2 - El motor del personaje

Implementa el controlador físico de los personajes con Rapier.

1. Crea `src/jugador/control.ts`.
2. Cada personaje tendrá una cápsula física independiente y un controlador cinemático de Rapier (`KinematicCharacterController`).
3. La cápsula debe resolver colisiones con el escenario: terreno, rocas, troncos, puentes, paredes, rampas y escalones.
4. Configura autostep de 0,35 m y snap-to-ground para facilitar la adaptación al terreno.
5. Los personajes no deben atravesarse entre sí, pero tampoco deben empujarse físicamente. Comprueba cómo configurar las interacciones entre cápsulas para conseguirlo.
6. Integra el movimiento existente: marcha, sprint, aceleración, frenado y giro. No dupliques ni contradigas su lógica.
7. Mantén sincronizados el movimiento de la cápsula y la posición del modelo animado.
8. No implementes salto, embestida, muelles ni empujones.
9. No implementes todavía la detección de caídas fuera del escenario ni las consecuencias de impactos.
10. Conserva la separación entre física, movimiento, entrada y animación. Mantén los parámetros ajustables en `src/config.ts`.
11. Antes de modificar archivos, inspecciona la arquitectura actual y explica brevemente cómo integrarás el controlador sin duplicar responsabilidades. Después, implementa la solución.

Verifica TypeScript, build y las pruebas existentes. Añade pruebas del controlador si encajan con la estructura del proyecto.

No hagas commits ni pushes.

### Paso 3 - Las reglas, como lógica pura

Vamos a implementar las reglas como lógica pura. Haz una auditoría previa. Solo lectura. No crees ni modifiques archivos.

1. Lee `docs/diseno.md` y extrae las reglas de juego ya decididas: vidas, protecciones, objetos, trampas, peligros, eliminación y victoria.
2. Distingue las reglas definitivas de las ideas pendientes o provisionales.
3. Identifica qué consecuencias deben gestionar las reglas y cuáles corresponden a física, movimiento, animación o presentación.
4. Revisa la arquitectura actual para comprobar cómo comunicar los sucesos físicos al futuro módulo `src/reglas/partida.ts`.
5. Revisa la configuración de Vitest y la estructura de pruebas existente.
6. Propón los tipos de datos, estados y eventos necesarios para implementar las reglas como funciones puras, sin Three.js, DOM ni red.
7. Señala las decisiones que falten por definir antes de implementar.

No implementes nada, no ejecutes commits ni pushes.
Devuelve un informe claro, separando reglas confirmadas, cuestiones pendientes y propuesta de implementación.

//Después del informe, analizo los resultados y concreto el mínimo jugable, dejando fuera las trampas.

Implementa el paso 3 de Epic Survival: reglas de partida como lógica pura.

1. Lee `docs/diseno.md` y respeta las decisiones confirmadas en esta conversación.
2. Crea `src/reglas/partida.ts` y los tipos necesarios para gestionar participantes, vidas, protectores, estado de partida y victoria.
3. Las partidas tendrán entre 3 y 8 participantes, humanos y CPU. La máquina completa hasta llegar a 3.
4. Cada participante empieza con 3 vidas. Todos los peligros restan una vida, ninguno elimina directamente. Al llegar a 0 queda eliminado.
5. Implementa los tres protectores iniciales:
   - Botas: reducen la espera del esprint de 5 a 3 segundos.
   - Salvavidas: protege del tsunami y de caer al río.
   - Casco: protege una vez de la caída de un árbol y después se consume.
   Se pueden llevar simultáneamente.
6. La partida termina cuando queda un único participante con vida y registra al ganador.
7. Las reglas deben recibir sucesos como datos y devolver el nuevo estado y los efectos producidos. No importar Three.js, Rapier ni DOM.
8. Integra las botas con `entrada.ts` sin duplicar la lógica del esprint ni alterar su duración de 1,5 segundos.
9. No implementes trampas, simulación física de peligros, inteligencia artificial, pantallas ni interfaz. La eliminación y la victoria deben quedar comunicadas mediante efectos para su futura presentación.
10. Instala y configura Vitest como dependencia de desarrollo. Crea pruebas unitarias para las reglas y ejecuta todas las pruebas.
11. Respeta TypeScript estricto y la arquitectura existente. Centraliza en `src/config.ts` los parámetros ajustables que correspondan.
12. Comprueba `npm run build` y las pruebas. No hagas commits ni pushes.

Antes de modificar archivos, revisa cómo integrar las reglas con el código existente y señala cualquier incompatibilidad. Después implementa y devuelve un resumen de archivos modificados, decisiones técnicas y resultados de las verificaciones.

### Paso 4 - Las pruebas
//Lo salto ya que en el paso anterior se han hecho las pruebas con Vitest sobre las reglas.

### Paso 5 - Los rivales del ordenador
//En mi caso, necesito que los personajes vayan desplazándose por el escenario y recogiendo objetos protectores, etc. Primero le pido un análisis:

Estamos trabajando en Epic Survival, un juego de supervivencia. Quiero implementar el paso 5: los rivales controlados por ordenador.

**Comportamiento deseado:**
- Los bots se desplazan aleatoriamente por el escenario para intentar sobrevivir.
- Si encuentran protectores, pueden recogerlos.
- Si encuentran trampas, pueden recogerlas y colocarlas unos segundos después.
- No persiguen a otros jugadores ni combaten contra ellos.

**Arquitectura obligatoria:**
- Crear `src/bots/cerebro.ts`.
- El cerebro debe producir una intención de movimiento compatible con la que genera el sistema de entrada del jugador.
- Los bots deben utilizar el mismo motor de movimiento que el jugador.
- No deben tener un motor de movimiento independiente.

**Importante:**
- No inventes elementos ni mecánicas.
- Respeta la arquitectura y las decisiones existentes del proyecto.

Primero analiza el código actual y propón cómo implementar este paso, indicando qué archivos habría que crear o modificar y cómo conectarías los bots con el motor de movimiento.

**No modifiques ningún archivo todavía. No hagas commits ni pushes.**

//El análisis indica cosas pendientes a tener en cuenta (las trampas por ejemplo todavía no están incorporadas).

Implementa el paso 5 de la sesión 4: los rivales del ordenador.
1. Crea src/bots/cerebro.ts con lógica pura: exploración aleatoria, cambio de rumbo periódico y reacción ante bloqueos. Sin dependencias de Three.js, Rapier ni DOM.
2. Crea src/bots/bot.ts como adaptador entre el cerebro, el personaje y el controlador físico.
3. Los bots deben generar una intención compatible con la entrada humana: avanzar, girar y sprintActivo.
4. Extrae en src/nucleo/movimiento.ts la interfaz mínima IntencionMovimiento para que humanos y bots utilicen el mismo ControladorMovimiento.
5. Integra en src/main.ts los bots CPU necesarios para completar los participantes de la partida. Cada uno tendrá personaje, cápsula física y animaciones propias.
6. Inspecciona la geometría real del escenario para elegir posiciones de aparición válidas. Centraliza los parámetros en CONFIG.bots y evita solapamientos.
7. Los bots explorarán el terreno sin abandonar la zona transitable y cambiarán de rumbo si quedan bloqueados.
8. No persiguen ni atacan a otros jugadores. 
9. No implementes todavía recogida de objetos, inventarios, trampas ni reacción a peligros: esos sistemas aún no existen.
10. Añade pruebas unitarias deterministas para el cerebro, inyectando el generador aleatorio.
11. Ejecuta npm test y npm run build, y corrige los errores que aparezcan.

No hagas commits, pushes ni despliegues. Al terminar, presenta un resumen de archivos modificados, decisiones tomadas y resultados de las pruebas.

//Visualmente se mueven los bots, pero por algún motivo máximo a 26m, le pido que se muevan por toda la superficie sin entrar en el mar ni agua del río:

Modifica la exploración de los bots de Epic Survival.
Actualmente están limitados a un círculo seguro de 26 metros. Quiero eliminar esa limitación.
Objetivo: los bots deben explorar toda la superficie terrestre transitable de la isla, sin entrar en el río ni en el mar.

1. Inspecciona la geometría real del escenario y los sistemas existentes de consulta del suelo y físicas.
2. Sustituye el límite circular por un sistema que permita recorrer toda la superficie transitable.
3. Los bots deben detectar los límites del terreno y las zonas de agua antes de entrar en ellas.
4. Cuando se aproximen a una zona no transitable, deben cambiar de rumbo y continuar explorando.
5. Evita soluciones basadas en radios o límites arbitrarios que reduzcan la zona explorable.
6. Conserva el movimiento autónomo, la reacción ante bloqueos y el mismo controlador físico del jugador.
7. Añade pruebas para comprobar que los bots no intentan avanzar hacia zonas no transitables.

No modifiques docs/prompts.md. No hagas commits ni pushes.
Ejecuta npm test y npm run build. Explica los cambios y cualquier limitación que encuentres.

//Los bots ahora tienen un movimiento más amplio, pero he detectadoq ue el río no funciona como yo había pensado, como elemento "mortal". Le pido:

Quiero implementar el peligro del río en Epic Survival.
Antes de modificar archivos, analiza la arquitectura y propón una solución.

1. Detectar cuándo un personaje entra en el río, caminando o al caer del puente.
2. Aplicar una sola pérdida de vida por entrada o caída, sin repetirla mientras permanezca en el agua.
3. Conectar la detección con el sistema de reglas existente.
4. Mantener la separación entre detección física y reglas de partida.
5. Diferenciar el río del mar y del resto del terreno.
6. No implementar el salvavidas: todavía no existe como objeto del juego. Su protección se añadirá en una fase posterior.
7. No eliminar directamente al personaje: cada entrada al río resta una vida, respetando las tres vidas iniciales.

No modifiques archivos ni hagas commits o pushes.
Explica los archivos implicados, la solución propuesta y las pruebas necesarias.

//Pido la implementación de la propuesta:

Implementa el peligro del río según el diagnóstico aprobado.

1. Añade el subtipo semántico 'rio' al exportador de Blender y regenera el GLB.
2. Actualiza TIPOS_ELEMENTO y la consulta de transitabilidad para que los bots sigan evitando tanto río como mar.
3. Crea src/mundo/rio.ts para consultar la altura real de la superficie del río.
4. Crea src/mundo/deteccionRio.ts con detección pura, estado independiente por participante e histéresis.
5. Comprueba la posición de los pies, no el centro de la cápsula, para detectar cuándo se alcanza el agua.
6. Integra el detector en main.ts y emite el suceso peligro: 'rio' a través del sistema de reglas existente.
7. Comprueba que cruzar el puente por su cubierta no causa daño y que caer al río sí.
8. Una entrada resta una sola vida. Salir y volver a entrar permite generar otro suceso.
9. No implementes el salvavidas: todavía no existe como objeto del juego.
10. Añade pruebas unitarias y de integración, incluidas las comprobaciones con la geometría real.
11. No modifiques docs/prompts.md. No hagas commits, pushes ni despliegues.

Ejecuta npm test y npm run build. Al terminar, informa de los archivos modificados, decisiones y resultados.

### Paso 6 - Marcador
Vamos a implementar el Paso 6 de Epic Survival: el marcador de vidas (HUD).

1. Revisa la arquitectura actual, especialmente src/reglas/partida.ts, src/main.ts y el sistema de presentación.
2. Crea src/ui/hud.ts para mostrar un marcador HTML superpuesto al lienzo de Three.js.
3. Muestra a todos los participantes de la partida, tanto jugadores como CPU.
4. Cada participante debe mostrar sus vidas mediante tres corazones o indicadores visuales.
5. Destaca claramente al personaje controlado por el usuario, diferenciándolo de los demás.
6. Actualiza el marcador cuando un participante pierda una vida.
7. Refleja visualmente cuándo un participante queda eliminado.
8. Obtén los datos del estado real de la partida; no dupliques ni inventes información.
9. Integra el HUD en src/main.ts y actualízalo cuando cambie el estado de las reglas.
10. Adapta el diseño a la estética del videojuego y evita que interfiera con los controles.
11. Añade pruebas si la lógica del HUD lo permite.
12. No implementes peligros, objetos, inventarios, recogidas ni pantallas de victoria o derrota: quedan fuera de este paso.
13. No modifiques docs/prompts.md.
14. Ejecuta npm test y npm run build, y corrige los errores que puedan aparecer.
15. No hagas commits, pushes ni despliegues.

Al terminar, explica los archivos modificados y las comprobaciones realizadas.

### Paso 7 - La partida
//En este paso he tenido que solucionar varios problemas que arrastraba e implementar elementos que necesito para conseguir un mínimo jugable. Por ello, he dividido este paso en pequeñas fases:

#### Fase 1: río y puente

Epic Survival, fase 1 del paso 7: corregir puente, río y físicas.

Necesito un diagnóstico técnico completo, SIN MODIFICAR NINGÚN ARCHIVO.

1. PUENTE:
- Investiga por qué el jugador no consigue caminar sobre el puente.
- Revisa la geometría GLB, los colliders de Rapier y el controlador cinemático.
- Comprueba alturas, desniveles, autostep, snap-to-ground y posibles colisiones con bordes.
- Identifica la causa exacta y propón una solución.

2. RÍO:
- Revisa la geometría del agua, su profundidad y su detección.
- Comprueba cómo se detecta la entrada del jugador y de los bots.
- Investiga cómo impedir que puedan caminar normalmente por el agua.
- Propón cómo representar visualmente un río peligroso con profundidad o corriente.

3. FÍSICAS:
- Revisa cómo se sincronizan el personaje visual, la cápsula física y las animaciones.
- Comprueba qué limitaciones existen actualmente para las caídas y el movimiento en el agua.

4. REGLAS:
- Comprueba que entrar en el río resta una vida y que no se repite el daño mientras se permanece dentro.
- Respeta las tres vidas iniciales y la protección futura del salvavidas.

Devuelve:
- Causa concreta de cada problema.
- Archivos y funciones implicados.
- Solución técnica propuesta.
- Orden recomendado de implementación.
- Pruebas necesarias para verificar las correcciones.

No implementes nada todavía. No hagas commits, pushes ni despliegues.


//Con un diagnóstico claro, procedo a corregir el puente:
Corregir el puente:

El diagnóstico ha identificado que la cubierta está a 2.23 m, mientras que el terreno en sus extremos está entre 1.77 y 1.87 m. El autostep de 0.35 m no permite superar esos desniveles.

OBJETIVOS:
1. Revisa herramientas/blender/jungla.py y la geometría actual del puente.
2. Modifica el generador para construir rampas de acceso en ambos extremos, adaptadas a la altura real del terreno.
3. Diseña rampas transitables, con pendientes suaves y sin escalones superiores al autostep.
4. Mantén la estética del puente y sus barandillas.
5. Comprueba que la transición entre terreno, rampa y cubierta sea continua.
6. Revisa la geometría física para asegurar una superficie de paso continua bajo los tablones y evitar problemas futuros con la gravedad.
7. Regenera public/modelos/jungla.glb mediante el procedimiento habitual del proyecto.
8. No aumentes el autostep global para solucionar este problema.
9. Revisa si es necesario ajustar las consultas de suelo y transitabilidad para que jugador y bots reconozcan correctamente los nuevos accesos.
10. Añade o actualiza pruebas para verificar el cruce completo en ambos sentidos, por ambos extremos y sin quedar bloqueado.

Ejecuta npm test y npm run build.

No modifiques el río, la gravedad, las animaciones ni las reglas de partida en esta fase.
No modifiques docs/prompts.md.
No hagas commits, pushes ni despliegues.

Al terminar, explica los cambios realizados y los resultados de las pruebas.

#### Fase 2: gravedad y caídas

Gravedad y caídas físicas reales.

1. Revisa la arquitectura actual de física, movimiento, jugador y bots antes de modificar.
2. Incorpora gravedad y velocidad vertical para jugadores y bots, utilizando el mismo sistema físico.
3. Detecta los estados de personaje apoyado, en el aire, cayendo y aterrizando.
4. Ajusta el snap-to-ground para evitar teletransportes verticales desde grandes alturas.
5. Mantén las colisiones del puente intacto, incluidas cubierta, rampas y barandillas. 
6. Prepara la física para que las piezas del puente puedan destruirse o desactivarse individualmente, eliminando también sus colisiones cuando corresponda. No implementes todavía el terremoto ni la destrucción efectiva. La idea es que se desmorone y si un personaje se encuentra en él, caiga al agua.
7. Sincroniza correctamente las cápsulas físicas y los modelos visuales durante el movimiento y las caídas.
8. Conserva el movimiento horizontal, aceleración, frenado y giro actuales.
9. Añade pruebas unitarias y pruebas de integración con Rapier y el GLB real: gravedad, aterrizajes, puente intacto y caída a través de una zona sin colisión.
10. Ejecuta `npm test` y `npm run build`.

No implementes todavía daños por caída, animaciones de muerte, pérdida de vidas, reapariciones, corriente del río ni terremotos.
No modifiques `docs/prompts.md`.
No hagas commits, pushes ni despliegues.

Al terminar, explica los cambios realizados, las decisiones técnicas, las pruebas y cualquier limitación pendiente.

#### Fase 3: muerte y reaparición

Ciclo de daño, muerte y reaparición.

1. Revisa las reglas actuales, Personaje, animaciones, ControladorMovimiento, bots, físicas y HUD.
2. Integra la animación `Death01`, que debe reproducirse SIEMPRE que un personaje pierde una vida.
3. Al recibir daño, descuenta una vida mediante las reglas existentes y bloquea movimiento y nuevos daños durante la animación.
4. Si quedan vidas, al terminar `Death01` reaparece en el punto inicial de la partida, en una posición segura, y recupera el control.
5. Si pierde la última vida, reproduce igualmente `Death01`, pero queda eliminado y no reaparece.
6. Aplica exactamente el mismo ciclo a jugadores y bots.
7. Actualiza el HUD con cada pérdida de vida y eliminación.
8. Conecta el peligro del río existente con este ciclo: entrar en el agua debe provocar la muerte y no permitir seguir caminando por el cauce.
9. Respeta la protección del salvavidas que ya contemplan las reglas. No implementes todavía el objeto ni su recogida.
10. Comprueba que no se repiten daños durante la animación ni se producen reapariciones múltiples.
11. Añade pruebas para pérdidas de vida, animación, bloqueo de movimiento, reaparición, eliminación definitiva, jugador, bots y protección del río.
12. Ejecuta `npm test` y `npm run build`.

No implementes todavía terremotos, tsunami, serpiente, trampas ni nuevos objetos.
No modifiques docs/prompts.md.
No hagas commits, pushes ni despliegues.

Al terminar, explica los cambios, las decisiones técnicas y los resultados de las pruebas.

//Observo que aparece en el punto en que ha muerto, quiero que aparezca en el punto inicial de la partida:

Corrige el punto de reaparición en Epic Survival.
Problema: actualmente, cuando un personaje pierde una vida, reproduce Death01, pero reaparece en el mismo lugar donde murió.

Comportamiento esperado:
1. Cada participante debe conservar su posición inicial de aparición al comenzar la partida.
2. Cuando termina Death01 y todavía le quedan vidas, debe reaparecer en esa posición inicial, independientemente de dónde haya muerto.
3. Aplica el comportamiento tanto al jugador humano como a todos los bots.
4. La cápsula física y el modelo visual deben quedar sincronizados en la posición inicial.
5. Reinicia las velocidades y el estado vertical para evitar que conserve inercia o siga cayendo tras reaparecer.
6. No cambies las reglas de vidas, la animación Death01 ni el comportamiento de eliminación definitiva.

Añade pruebas que comprueben que un personaje que muere lejos de su aparición vuelve exactamente a sus coordenadas iniciales, tanto para jugador como para bots.

Ejecuta npm test y npm run build.

No modifiques docs/prompts.md. No hagas commits, pushes ni despliegues.

Explica la causa encontrada, la solución y los resultados de las pruebas.

#### Fase 4: Objetos
** salvavidas **

Implementa el salvavidas como primer objeto protector de Epic Survival.

1. Revisa docs/diseno.md y la arquitectura actual de reglas, escenario, objetos, participantes y HUD.
2. Debe existir exactamente un salvavidas por partida.
3. Su posición se sortea al comenzar cada partida, entre ubicaciones válidas del escenario.
4. Debe aparecer en terreno transitable, accesible y fuera del río y del mar.
5. La posición debe permanecer fija durante esa partida y volver a sortearse en la siguiente.
6. Utiliza aleatoriedad controlada o inyectable para poder probar el comportamiento de forma determinista.
7. Implementa su representación visual y la detección de recogida por los participantes.
8. Al recogerlo, desaparece del escenario y se incorpora al inventario del participante. Crea un pequeño tablero que muestre a cada participante su inventario.
9. El salvavidas protege del río y del tsunami, no se consume y no protege de otros peligros.
10. Permite que jugador y bots puedan recogerlo utilizando la arquitectura existente.
11. Muestra claramente en el HUD quién lo lleva.
12. Añade pruebas de aparición única, aleatoriedad, recogida, inventario y protección.
13. Ejecuta npm test y npm run build.

No implementes todavía otros objetos, peligros ni trampas.
No modifiques docs/prompts.md. No hagas commits, pushes ni despliegues.

Explica los cambios, las decisiones técnicas y los resultados de las pruebas.

** casco **

Implementa el casco como segundo objeto protector de Epic Survival.

1. Revisa docs/diseno.md y reutiliza la arquitectura creada para el salvavidas.
2. Debe existir exactamente un casco por partida, situado aleatoriamente en una zona transitable, accesible y fuera del agua y del puente.
3. Su posición permanece fija durante la partida y se vuelve a sortear al iniciar otra.
4. Utiliza el generador aleatorio compartido y permite controlar el sorteo en pruebas.
5. Crea su representación visual 3D y animación suave.
6. Permite recogerlo tanto al jugador como a los bots mediante la detección existente.
7. Al recogerlo, desaparece del escenario y se incorpora al inventario.
8. El casco protege una sola vez del peligro de caída de un árbol. Al absorber ese daño, se consume.
9. No debe proteger del río, tsunami ni otros peligros.
10. Actualiza el HUD para mostrar quién lleva el casco y reflejar su consumo.
11. Añade pruebas de aparición única, sorteo, recogida, inventario, protección y consumo.
12. Comprueba la integración con las reglas existentes y el salvavidas.

Ejecuta npm test y npm run build.

No implementes todavía otros objetos, peligros ni trampas.
No modifiques docs/prompts.md. No hagas commits, pushes ni despliegues.

Al terminar, explica los cambios y los resultados de las pruebas.

** botas **

Implementa las botas de velocidad como tercer objeto protector de Epic Survival.

1. Revisa docs/diseno.md y reutiliza ObjetoUnico, la arquitectura del salvavidas y del casco.
2. Debe existir exactamente un par de botas por partida, en una ubicación aleatoria, transitable, accesible y fuera del agua y del puente.
3. Su posición permanece fija durante la partida y se vuelve a sortear en la siguiente.
4. Utiliza el generador aleatorio compartido y permite controlar el sorteo en pruebas.
5. Crea su representación visual 3D con animación suave.
6. Permite recogerlas tanto al jugador como a los bots.
7. Al recogerlas, desaparecen del escenario y se incorporan al inventario.
8. Al llevarlas, reducen la espera entre sprints de 5 a 3 segundos. No alteres la duración del sprint, que sigue siendo de 1,5 segundos.
9. Al perderlas o iniciar una nueva partida, restablece la espera correspondiente.
10. Actualiza el HUD para mostrar quién lleva las botas.
11. Añade pruebas de aparición, sorteo, recogida, inventario, efecto sobre el sprint y convivencia con los otros protectores.
12. Comprueba que jugador y bots reciben correctamente el efecto.

Ejecuta npm test y npm run build.

No implementes todavía otros objetos, peligros ni trampas.
No modifiques docs/prompts.md. No hagas commits, pushes ni despliegues.

Al terminar, explica los cambios, las decisiones técnicas y los resultados de las pruebas.


//Le pido algunos ajustes:
Analiza cómo están implementados actualmente los tres objetos (botas, casco y salvavidas), su aparición, recogida e inventario, así como el HUD.
Queremos implementar conjuntamente:
1. Cofres que oculten los objetos. Primer contacto: se abre y revela su contenido. Segundo contacto: se recoge el objeto. Después desaparece.
2. Un marcador de inventario privado que muestre exclusivamente los objetos del jugador local, nunca los de otros jugadores ni bots.
Revisa la arquitectura actual e identifica los archivos y cambios necesarios para implementar ambas funcionalidades sin duplicar lógica ni romper el funcionamiento existente.

No modifiques ningún archivo, no hagas commits ni pushes. Devuelve un diagnóstico y una propuesta de implementación.

//Acepto su propuesta:
Implementa el sistema de cofres y el inventario privado siguiendo el diagnóstico aprobado.
Los tres objetos actuales (botas, casco y salvavidas) aparecerán ocultos en cofres idénticos.
Primer contacto: abrir y revelar el contenido. Segundo contacto (saliendo y volviendo a entrar): recogerlo. Cualquier participante podrá recoger un cofre abierto.
El HUD de vidas seguirá siendo público, pero el inventario mostrará exclusivamente los objetos del jugador local, sin revelar los de otros jugadores ni bots.
Añade y adapta las pruebas necesarias. No modifiques `docs/`, no hagas commits ni pushes.

#### Fase 5: Peligros y catástrofes

Implementa Peligros y catástrofes de Epic Survival.
Lee primero `docs/diseno.md`, especialmente el apartado 3.5, y respeta todas las decisiones de diseño allí establecidas.
Analiza la arquitectura existente e integra los peligros, sus avisos visuales y el director que gestione la selección, temporización y repetición de fenómenos.
Añade las pruebas necesarias y verifica que no se rompan los sistemas existentes.
No modifiques `docs/`, no hagas commits ni pushes.

#### Fase 6: Trampas

//Esta fase la he dejado para más adelante

#### Fase 7: Integración
Analiza la fase 7: Integración y simulación de Epic Survival.
Revisa `docs/diseno.md` y toda la implementación actual para comprobar si se puede jugar una partida completa de principio a fin.
Identifica funcionalidades pendientes, errores de integración, comportamientos incompletos y pruebas que falten.
Presta especial atención a la interacción entre jugador, bots, físicas, vidas, reapariciones, cofres, objetos, peligros y final de partida.
No modifiques ningún archivo ni hagas commits o pushes. Devuelve un diagnóstico y una propuesta de trabajo ordenada por prioridades.

//Abordamos lo imprescindible:
Implementa el cierre y reinicio de partida de Epic Survival.

- Cuando termine la partida, muestra una pantalla de resultados con el nombre y personaje del ganador, tanto si es jugador humano como si es un bot.
- Si no hay ganador (por ejemplo, eliminación simultánea de todos), muestra un mensaje adecuado.
- Añade un botón «Volver a jugar» que reinicie la partida desde cero.
- El reinicio debe restaurar vidas, participantes, posiciones, cofres, objetos, peligros, físicas y estado del escenario, sin duplicar entidades ni mantener temporizadores o efectos de la partida anterior.
- Al finalizar la partida, detén el movimiento y evita nuevas activaciones de peligros, daños o interacciones.
- Integra la solución respetando la arquitectura existente.

Añade las pruebas necesarias y verifica `npm test` y `npm run build`.

No modifiques `docs/`, no hagas commits ni pushes.

//Otras correcciones, el mar:
Analiza y completa estos dos puntos de Epic Survival:

1. **Muertes simultáneas:** comprueba si el problema de eliminación y reaparición física cuando se reciben varios impactos en el mismo paso ya está solucionado. Si lo está, no lo modifiques. Si no, corrígelo respetando las reglas de vidas, animación Death01 y reaparición.

2. **Límite del mar:** el mar NO causa daño. El jugador puede caminar dentro del agua hasta cierta profundidad, pero debe existir una barrera invisible que le impida avanzar más allá y salir de la zona jugable. El tsunami sigue siendo un peligro independiente que sí resta vidas. Los bots deben respetar también este límite.

Añade las pruebas necesarias y verifica `npm test` y `npm run build`.

No modifiques `docs/`, no hagas commits ni pushes.

### Paso 8 - La cámara
Implementa el Paso 8 de Epic Survival: evitar que la cámara atraviese paredes y obstáculos.

Primero analiza cómo están conectadas actualmente la cámara en tercera persona y las físicas de Rapier. Después, integra un raycast desde el personaje hacia la posición deseada de la cámara.
- Si el rayo no encuentra obstáculos, conserva la distancia habitual de la cámara.
- Si encuentra un obstáculo, acerca la cámara hasta antes del impacto.
- Al desaparecer el obstáculo, recupera suavemente la distancia original.
- Evita vibraciones, saltos bruscos y atravesar geometrías.
- Conserva los controles y el comportamiento actual de la cámara.

Añade las pruebas necesarias y verifica `npm test` y `npm run build`.

No modifiques `docs/`, no hagas commits ni pushes.

### ** Otros prompts de la sesión **
Implementa los siguientes arreglos en Epic Survival:

1. **Recogida de objetos por bots:** detectan cofres a menos de 5 metros, se acercan, los abren y recogen su contenido, respetando el funcionamiento actual de los cofres. Los objetos pasan a su inventario privado.

2. **Pantalla de muerte del jugador:** al perder las tres vidas, mostrar un cartel «HAS MUERTO» con dos opciones:
   - «Seguir como observador»: permanecer en la partida sin controlar al personaje.
   - «Salir»: volver a una pantalla inicial con un botón «Jugar partida» que permita iniciar una partida nueva desde cero.
   No alterar la partida de los demás participantes.

3. **Ampliar los tiempos de los peligros:**
   - Preavisos: comenzar en 4 segundos y reducir progresivamente 0,5 segundos por aparición hasta un mínimo de 0,5 segundos.
   - Intervalos entre eventos: comenzar en 14–18 segundos y reducir progresivamente los rangos (12–16, 10–14, 8–12...), manteniendo el mínimo establecido en la configuración actual.

Analiza la arquitectura existente antes de modificarla. Añade las pruebas necesarias y verifica `npm test` y `npm run build`.

No modifiques `docs/`, no hagas commits ni pushes.

//Jugando, detecto que hay una parte del río en la que puedes entrar y no mueres:
Corrige el peligro del río en Epic Survival.

Actualmente hay tramos del río en los que el jugador puede entrar sin perder una vida. Analiza la geometría completa del río, su detección y la integración con las reglas de daño para localizar y corregir el problema.

Asegúrate de que:
- Cualquier entrada en el cauce del río provoque la pérdida de una vida, independientemente del tramo.
- La detección funcione correctamente también con los bots.
- Cruzar el puente sobre el río no provoque daño.
- Da al río un aspecto más peligroso, con corriente o algo así.
- El daño se active una sola vez por entrada y participante, respetando la histéresis actual.
- El salvavidas siga protegiendo del río según las reglas existentes.
- El mar continúe sin causar daño.
- Cuando el puente cae, si hay algún personaje encima, cae al río y pierde una vida, o sea, muere, y reaparece en el punto inicial.

Añade pruebas que cubran distintos tramos del río y verifica `npm test` y `npm run build`.

No modifiques `docs/`, no hagas commits ni pushes.