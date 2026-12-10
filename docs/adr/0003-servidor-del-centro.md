# ADR 0003: Servidor del centro para el despliegue

- **Estado:** Aceptada
- **Fecha:** 2026-12-03

## Contexto

El videojuego debe estar publicado desde las primeras sesiones del proyecto, aunque inicialmente solo disponga de una escena básica de demostración.

El proyecto utilizará Supabase Realtime para las funcionalidades multijugador. Se busca que la aplicación web y los servicios del curso trabajen en el mismo origen, evitando problemas de configuración de CORS y permisos.

## Decisión

Se utilizará el servidor del centro para publicar Epic Survival.

El despliegue se realizará mediante el comando:

`npm run desplegar`

El despliegue será realizado por el profesor.

## Alternativas consideradas

- **GitHub Pages:**  se contempla como alternativa opcional para publicar versiones provisionales del juego. No sustituye al servidor del centro, que será el destino de la publicación oficial.

## Consecuencias

- El videojuego se publicará oficialmente en la infraestructura proporcionada por el centro.
- La alumna no necesita gestionar credenciales ni realizar manualmente el despliegue al servidor.
- El repositorio de GitHub y sus commits constituyen la referencia del trabajo realizado.
- GitHub Pages puede utilizarse opcionalmente para visualizar versiones provisionales del juego.
- Cuando llegue el desarrollo multijugador, se utilizará el repositorio de GitHub para publicar el juego en el servidor del centro.
- Se buscará mantener el mismo origen que Supabase para evitar problemas de CORS y permisos.