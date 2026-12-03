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

## Alternativas consideradas

- **GitHub Pages:** descartado porque no permite cumplir el planteamiento de publicación en el servidor del centro y la configuración prevista para trabajar con los servicios del curso.

## Consecuencias

- El videojuego estará publicado desde las primeras sesiones.
- La aplicación se alojará en la infraestructura proporcionada por el centro.
- Se buscará mantener el mismo origen que Supabase para evitar problemas de CORS y permisos.
- El procedimiento concreto de despliegue queda pendiente de confirmar con las instrucciones del profesor.