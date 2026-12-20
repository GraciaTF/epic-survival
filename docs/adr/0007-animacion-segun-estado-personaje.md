# ADR 0007: La animación depende del estado del personaje

- **Estado:** Aceptada
- **Fecha:** 2026-12-20

## Contexto

Epic Survival contará con personajes controlados por el jugador, rivales controlados por el ordenador y jugadores remotos en el modo multijugador.
Todos ellos deben utilizar el mismo sistema de animaciones, independientemente de cómo reciban sus órdenes de movimiento.
Vincular directamente las animaciones a las teclas o botones dificultaría reutilizar el sistema con personajes que no utilizan los controles del jugador.

## Decisión

Las animaciones se seleccionarán en función del estado del personaje y no directamente de las teclas o botones pulsados.
Los estados determinarán la animación correspondiente:

- **Idle:** personaje quieto.
- **Walk:** personaje caminando.
- **Sprint:** personaje corriendo.
- **Death:** personaje muerto.

El sistema de movimiento y la lógica de cada personaje determinarán su estado, y el sistema de animación reproducirá el clip correspondiente.

## Alternativas consideradas

- **Animaciones vinculadas directamente a los controles:** cada tecla o botón activaría una animación. Se descarta porque no permite reutilizar fácilmente el sistema con personajes controlados por la IA o por la red.
- **Animaciones vinculadas al estado del personaje:** la animación depende de lo que está haciendo el personaje, independientemente de cómo se haya producido esa acción. Se elige esta alternativa.

## Consecuencias

- Los personajes comparten un sistema de animaciones.
- Los controles del jugador no están vinculados directamente a los clips de animación.
- Los rivales controlados por el ordenador pueden utilizar las mismas animaciones.
- Los jugadores remotos pueden reproducir las mismas animaciones a partir de sus estados recibidos por la red.
- Se facilita incorporar nuevos estados y animaciones sin depender del sistema de entrada.