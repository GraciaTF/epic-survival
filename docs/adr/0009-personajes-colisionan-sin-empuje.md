# ADR 0009: Los personajes colisionan sin empujarse

- **Estado:** Aceptada
- **Fecha:** 2026-12-26

## Contexto

Epic Survival incluye participantes controlados por el jugador y por el ordenador (bots), que comparten el mismo escenario.

Es necesario que los personajes puedan chocar entre sí y con los elementos del entorno, evitando que puedan atravesarse.

Sin embargo, las colisiones entre personajes no deben provocar empujones ni alterar directamente el movimiento de los demás participantes.

## Decisión

Todos los personajes, tanto el jugador humano como los bots, tendrán colisiones físicas entre sí y con el escenario.

Las colisiones entre personajes impedirán que ocupen el mismo espacio, pero no producirán empujones ni modificarán directamente el movimiento de los demás participantes.

## Alternativas consideradas

- **Permitir que los personajes se empujen entre sí:** descartada porque podría provocar movimientos no deseados y dificultar el control de los participantes.
- **Eliminar las colisiones entre personajes:** descartada porque permitiría que se atravesasen unos a otros.

## Consecuencias

- Los personajes no pueden atravesarse físicamente.
- Las colisiones entre personajes no generan empujones.
- Cada participante conserva el control de su propio movimiento.
- Se mantiene un comportamiento coherente entre el jugador humano y los bots.
- Se facilita la futura incorporación del multijugador, evitando que las colisiones provoquen modificaciones físicas inesperadas entre participantes.