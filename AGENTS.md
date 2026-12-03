# AGENTS.md — Epic Survival

## 1. Stack tecnológico

- Vite: servidor de desarrollo y herramienta de construcción.
- TypeScript: lenguaje de programación.
- Three.js: biblioteca para crear y representar gráficos 3D.

Se utilizarán las tecnologías indicadas por el proyecto. No se deben introducir motores de videojuegos ni frameworks adicionales sin autorización.

## 2. Organización del proyecto

- `src/`: código fuente de la aplicación.
  - `main.ts`: punto de entrada.
  - `style.css`: estilos de la aplicación.
- `docs/`: documentación del proyecto.
  - `diseno.md`: diseño del videojuego.
  - `prompts.md`: historial de prompts utilizados.
- `index.html`: documento HTML principal.
- `package.json`: dependencias y comandos del proyecto.

La estructura podrá ampliarse según avance el desarrollo.

## 3. Órdenes

- `npm run dev`: inicia el servidor de desarrollo.
- `npm run build`: comprueba los tipos de TypeScript y genera la versión de producción.
- `npm run preview`: permite previsualizar la versión de producción.
- `npm run captura`: abre el juego en Chromium (headless) y guarda una captura en `capturas/captura.png`.

El comando de despliegue se documentará cuando esté implementado.

## 4. Lo que no se debe modificar sin autorización

- No modificar las decisiones de diseño recogidas en `docs/diseno.md`.
- No modificar este archivo de instrucciones sin autorización.
- No instalar nuevas dependencias ni cambiar la configuración del proyecto sin explicar antes el motivo.
- No introducir tecnologías, herramientas o funcionalidades fuera del alcance acordado.
- No eliminar ni modificar código existente sin explicar previamente qué se va a cambiar y por qué.

## 5. Forma de trabajar

- Respetar las instrucciones y el alcance definido para cada sesión.
- Realizar los cambios de forma progresiva.
- Explicar qué se va a hacer antes de realizar cambios importantes.
- No adelantarse a sesiones posteriores.
