/*
 * Generador aleatorio determinista compartido por los sistemas de
 * Epic Survival que necesitan azar controlable (exploración de bots,
 * sorteo de objetos…).
 *
 * El tipo `GeneradorAleatorio` es un contrato de función pura de azar:
 * devuelve valores uniformes en [0, 1). Cualquier sistema que lo use
 * puede recibirlo inyectado en las pruebas para obtener resultados
 * deterministas sin depender de Math.random.
 */

/** Generador aleatorio uniforme en [0, 1). */
export type GeneradorAleatorio = () => number;

/**
 * Crea un generador determinista (Mulberry32) a partir de una semilla.
 * Misma semilla -> misma secuencia de valores en [0, 1).
 */
export function crearGeneradorAleatorio(semilla: number): GeneradorAleatorio {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let valor = estado;
    valor = Math.imul(valor ^ (valor >>> 15), valor | 1);
    valor ^= valor + Math.imul(valor ^ (valor >>> 7), valor | 61);
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
}
