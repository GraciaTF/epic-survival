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