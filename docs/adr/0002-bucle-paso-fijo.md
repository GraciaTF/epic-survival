# ADR 0002: Bucle de juego con paso fijo de 1/60 s

- **Estado:** Aceptada
- **Fecha:** 2026-12-03

## Contexto

El videojuego necesita un bucle de ejecución que permita actualizar la lógica del juego y representar los gráficos de forma independiente.

Si la lógica dependiera del tiempo que tarda cada fotograma en dibujarse, la velocidad del juego podría variar según el rendimiento del equipo.

Esto podría provocar comportamientos diferentes entre ordenadores y dificultar la futura sincronización de los jugadores en las partidas multijugador.

## Decisión

Se utilizará un bucle de juego con un paso fijo de 1/60 segundos para actualizar la lógica.

El dibujo se realizará de forma independiente, aprovechando los fotogramas disponibles.

## Alternativas consideradas

- **Actualizar la lógica utilizando el tiempo transcurrido entre fotogramas (delta time):** descartado porque la lógica dependería directamente de la duración de cada fotograma.
- **Utilizar un paso fijo de 1/60 segundos:** alternativa elegida porque mantiene una frecuencia constante de actualización de la lógica.

## Consecuencias

- La lógica del juego se actualizará a una frecuencia constante de 60 pasos por segundo.
- El dibujo podrá ejecutarse con una frecuencia diferente.
- El comportamiento del juego será más consistente en equipos con distintos rendimientos.
- Se establece una base para la futura implementación de las físicas y la sincronización multijugador.