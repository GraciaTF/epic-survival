/*
 * Utilidades de azar para los peligros de Epic Survival.
 *
 * Todos los módulos de src/peligros/ reciben el generador aleatorio por
 * inyección (`() => number`), como el resto de sistemas del juego. Estas
 * funciones normalizan el resultado a [0, 1] y evitan índices fuera de
 * rango incluso con generadores de prueba que devuelvan 1.
 */

/** Normaliza el resultado de un generador a [0, 1]. */
export function normalizarAleatorio(aleatorio: () => number): number {
  const valor = aleatorio();
  if (!Number.isFinite(valor)) {
    throw new Error(`El generador aleatorio devolvió un valor no finito: ${valor}.`);
  }
  return Math.min(Math.max(valor, 0), 1);
}

/**
 * Elige un índice entero uniforme en [0, longitud) con el generador dado.
 *
 * @throws Si la longitud no es un entero positivo.
 */
export function indiceAleatorio(aleatorio: () => number, longitud: number): number {
  if (!Number.isInteger(longitud) || longitud <= 0) {
    throw new Error(`La longitud debe ser un entero positivo (recibido: ${longitud}).`);
  }
  const r = normalizarAleatorio(aleatorio);
  return Math.min(longitud - 1, Math.floor(r * longitud));
}
