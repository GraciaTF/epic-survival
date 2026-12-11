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