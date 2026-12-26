# ADR 0010: Los bots generan intenciones de movimiento

- **Estado:** Aceptada
- **Fecha:** 2026-12-26

## Contexto

Epic Survival dispone de un sistema de movimiento compartido por los participantes.

Los bots necesitan desplazarse por el escenario utilizando las mismas físicas, velocidades, aceleraciones y restricciones que el jugador humano.

Implementar un sistema de movimiento independiente para los bots podría provocar diferencias de comportamiento y duplicación de código.

## Decisión

Los bots no modificarán directamente sus posiciones ni implementarán un sistema de movimiento propio.

Su cerebro generará una intención de movimiento que utilizará el mismo controlador de movimiento que el jugador humano.

Esta intención indicará las acciones que desea realizar el bot, como avanzar, girar o activar el esprint.

El movimiento efectivo será responsabilidad del controlador compartido y del motor de físicas.

## Alternativas consideradas

- **Implementar un controlador de movimiento exclusivo para los bots:** descartada porque duplicaría lógica y podría producir diferencias respecto al jugador.
- **Modificar directamente la posición del bot:** descartada porque evitaría el uso del sistema físico común.

## Consecuencias

- Jugadores y bots utilizan las mismas velocidades y físicas.
- Se comparte el sistema de aceleración, frenado y giro.
- Los tiempos de espera y recarga del esprint son comunes.
- Las mejoras del controlador de movimiento afectan tanto al jugador como a los bots.
- El comportamiento inteligente de los bots queda separado de su desplazamiento físico.