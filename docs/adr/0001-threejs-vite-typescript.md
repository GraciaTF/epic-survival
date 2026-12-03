# ADR 0001: Three.js, Vite y TypeScript

- **Estado:** Aceptada
- **Fecha:** 2026-12-03

## Contexto

El proyecto necesita una base tecnológica que permita desarrollar un videojuego 3D multijugador utilizando tecnologías web.

Se busca trabajar directamente con las tecnologías de desarrollo, sin incorporar un motor de videojuegos ni frameworks adicionales.

## Decisión

Se utilizarán las siguientes tecnologías:

- **Three.js:** biblioteca para crear y representar gráficos 3D.
- **Vite:** herramienta para ejecutar el servidor de desarrollo y construir la aplicación.
- **TypeScript:** lenguaje de programación que incorpora tipado estático a JavaScript.

## Alternativas consideradas

Se descartan:

- **Babylon.js:** alternativa a Three.js para desarrollar gráficos 3D.
- **React Three Fiber:** framework para integrar Three.js con React.
- **Godot:** motor de videojuegos que supondría utilizar una herramienta diferente a la propuesta para el proyecto.

## Consecuencias

El desarrollo se realizará directamente con Three.js, Vite y TypeScript, manteniendo una estructura de proyecto sencilla y sin depender de un motor de videojuegos.