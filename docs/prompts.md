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
