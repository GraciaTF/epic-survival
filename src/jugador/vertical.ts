/*
 * Estado vertical de un personaje (lógica pura).
 *
 * Este módulo no conoce Rapier ni Three.js: recibe el resultado de un
 * paso físico (si la cápsula ha quedado apoyada y con qué velocidad
 * vertical se movía) y decide el estado observable del personaje:
 *
 * - `apoyado`: en contacto con el suelo y sin una caída relevante que
 *   aterrizar (incluye caminar por rampas y escalones).
 * - `en_aire`: sin contacto con el suelo y sin velocidad de descenso
 *   todavía (primer paso al salir de un borde, o un salto futuro).
 * - `cayendo`: sin contacto con el suelo y con velocidad vertical
 *   negativa (descendiendo por gravedad).
 * - `aterrizando`: primer paso en contacto con el suelo tras una
 *   caída con velocidad de impacto suficiente. Dura un único paso; en
 *   el siguiente, si sigue en el suelo, pasa a `apoyado`.
 *
 * La velocidad de impacto se expone aparte para futuros sistemas
 * (daño por caída, animaciones), pero aquí no se aplica ningún daño.
 */

/** Estados verticales observables de un personaje. */
export type EstadoVertical = 'apoyado' | 'en_aire' | 'cayendo' | 'aterrizando';

/** Resultado de resolver el estado vertical de un paso físico. */
export interface ResultadoEstadoVertical {
  /** Estado observable tras el paso. */
  readonly estado: EstadoVertical;
  /** Velocidad vertical que se usará en el siguiente paso, en m/s. */
  readonly velocidadVertical: number;
  /** Velocidad de impacto del aterrizaje (m/s, positiva), o 0. */
  readonly velocidadImpacto: number;
}

/**
 * Integra un paso de gravedad sobre la velocidad vertical (lógica pura).
 *
 * @param velocidadActual Velocidad vertical actual en m/s (negativa al caer).
 * @param gravedad Aceleración de la gravedad en m/s² (negativa hacia abajo).
 * @param velocidadMaximaCaida Magnitud máxima de la velocidad de caída, m/s.
 * @param paso Segundos del paso.
 * @returns Velocidad vertical del paso, acotada por la caída máxima.
 */
export function integrarVelocidadVertical(
  velocidadActual: number,
  gravedad: number,
  velocidadMaximaCaida: number,
  paso: number,
): number {
  if (paso <= 0) {
    return velocidadActual;
  }
  return Math.max(
    velocidadActual + gravedad * paso,
    -Math.abs(velocidadMaximaCaida),
  );
}

/**
 * Resuelve el estado vertical de un paso.
 *
 * @param estadoAnterior Estado observable del paso anterior.
 * @param enSuelo Si el controlador físico ha detectado contacto con suelo.
 * @param velocidadVertical Velocidad vertical (m/s) usada en este paso;
 *   negativa al descender.
 * @param velocidadAterrizajeMinima Caída mínima (m/s) para considerar
 *   que el contacto con el suelo es un aterrizaje y no un simple ajuste.
 * @returns Estado nuevo, velocidad para el siguiente paso e impacto.
 */
export function resolverEstadoVertical(
  estadoAnterior: EstadoVertical,
  enSuelo: boolean,
  velocidadVertical: number,
  velocidadAterrizajeMinima: number,
): ResultadoEstadoVertical {
  if (!enSuelo) {
    return {
      estado: velocidadVertical < 0 ? 'cayendo' : 'en_aire',
      velocidadVertical,
      velocidadImpacto: 0,
    };
  }

  const veniaDelAire = estadoAnterior === 'en_aire' || estadoAnterior === 'cayendo';
  const impacto = veniaDelAire && velocidadVertical < 0 ? -velocidadVertical : 0;
  const aterriza = impacto > 0 && impacto >= velocidadAterrizajeMinima;
  return {
    estado: aterriza ? 'aterrizando' : 'apoyado',
    velocidadVertical: 0,
    velocidadImpacto: aterriza ? impacto : 0,
  };
}
