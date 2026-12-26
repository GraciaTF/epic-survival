# ADR 0008: Las reglas de la partida son lógica pura

- **Estado:** Aceptada
- **Fecha:** 2026-12-26

## Contexto

Epic Survival necesita gestionar las reglas de la partida: vidas, daños, eliminación de participantes, objetos protectores, peligros y condiciones de victoria.

Estas reglas deben poder probarse de forma independiente, sin necesitar el navegador, Three.js ni el motor de físicas.

Además, el proyecto contempla incorporar funcionalidades multijugador mediante Supabase Realtime. Es necesario establecer una separación clara entre las reglas del juego y su ejecución.

## Decisión

Las reglas de la partida se implementarán como lógica pura, independiente de la presentación, las físicas y la interfaz.

Las funciones recibirán el estado de la partida y los sucesos que se produzcan, y devolverán el nuevo estado y los efectos correspondientes.

En el futuro, cuando se implemente el multijugador, únicamente el anfitrión será responsable de ejecutar y validar las reglas de la partida.

## Alternativas consideradas

- **Integrar las reglas en el motor del juego:** descartada porque dificultaría las pruebas independientes y aumentaría el acoplamiento entre sistemas.
- **Repartir las reglas entre los distintos participantes:** descartada porque podría provocar inconsistencias en el estado de la partida durante el multijugador.

## Consecuencias

- Las reglas pueden probarse mediante pruebas unitarias sin navegador ni motor gráfico.
- La lógica de juego queda desacoplada de Three.js y Rapier.
- Los cambios en las reglas no obligan a modificar la presentación visual.
- Se facilita la futura incorporación del multijugador.
- El anfitrión será la autoridad encargada de ejecutar las reglas y mantener el estado válido de la partida.