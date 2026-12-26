import { CONFIG } from '../config';
import { indiceAleatorio } from './aleatorio';
import type { ParticipantePeligro, PuntoXZ } from './tipos';

/*
 * Serpiente gigante de Epic Survival (docs/diseno.md §3.5): LÓGICA PURA.
 *
 * - Al empezar el aviso se elige un participante objetivo y la sombra se
 *   fija en su posición (el punto donde asomará la serpiente).
 * - Al impactar, la serpiente engulle a la víctima MÁS CERCANA a ese
 *   punto dentro del radio de ataque. Como el punto queda fijo, quien se
 *   aleja a tiempo se libra y otro participante cercano puede ser
 *   atrapado en su lugar.
 * - Como máximo una víctima por ataque; si nadie está dentro del radio,
 *   el ataque no daña a nadie.
 *
 * Sin Three.js, Rapier ni DOM.
 */

/** Opciones de ataque de la serpiente. */
export interface OpcionesSerpiente {
  /** Radio horizontal de engullimiento, en m (CONFIG.peligros.serpiente). */
  readonly radioAtaque?: number;
  /** Generador aleatorio en [0, 1) (por defecto Math.random). */
  readonly aleatorio?: () => number;
}

/**
 * Elige equiprobablemente el participante objetivo del aviso. Devuelve
 * null si no hay participantes activos (sin consumir azar).
 */
export function elegirObjetivoSerpiente(
  participantes: readonly ParticipantePeligro[],
  aleatorio: () => number = Math.random,
): ParticipantePeligro | null {
  if (participantes.length === 0) {
    return null;
  }
  const elegido = participantes[indiceAleatorio(aleatorio, participantes.length)];
  return elegido ?? null;
}

/**
 * Víctima más cercana al punto de ataque cuya distancia horizontal no
 * supera `radio`, o null si no hay ninguna. En empate gana el primero
 * de la lista recibida.
 */
export function victimaSerpiente(
  puntoAtaque: PuntoXZ,
  participantes: readonly ParticipantePeligro[],
  radio: number,
): ParticipantePeligro | null {
  if (!Number.isFinite(radio) || radio < 0) {
    throw new Error(`El radio de ataque debe ser finito y >= 0 (recibido: ${radio}).`);
  }
  let mejor: ParticipantePeligro | null = null;
  let mejorDistancia = Number.POSITIVE_INFINITY;
  for (const participante of participantes) {
    const distancia = Math.hypot(
      participante.x - puntoAtaque.x,
      participante.z - puntoAtaque.z,
    );
    if (distancia <= radio && distancia < mejorDistancia) {
      mejor = participante;
      mejorDistancia = distancia;
    }
  }
  return mejor;
}

/**
 * Resuelve el ataque de la serpiente desde un punto de sombra fijo.
 * Devuelve la víctima o null. `radioAtaque` por defecto es el de CONFIG.
 */
export function resolverAtaqueSerpiente(
  puntoAtaque: PuntoXZ | null,
  participantes: readonly ParticipantePeligro[],
  radioAtaque: number = CONFIG.peligros.serpiente.radioAtaque,
): ParticipantePeligro | null {
  if (puntoAtaque === null) {
    return null;
  }
  return victimaSerpiente(puntoAtaque, participantes, radioAtaque);
}
