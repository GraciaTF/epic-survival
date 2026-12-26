import { CONFIG } from '../config';
import { normalizarAleatorio } from './aleatorio';
import type { IslaPeligro, ParticipantePeligro, PuntoXZ } from './tipos';

/*
 * Tsunami de Epic Survival (docs/diseno.md §3.5): LÓGICA PURA.
 *
 * Una ola alcanza aproximadamente una cuarta parte de la isla. La zona
 * afectada es un SECTOR circular alrededor del centro de la isla:
 *
 * - radio: el radio de tierra emergida medido sobre la geometría real
 *   más un margen exterior que incluye la costa y la playa;
 * - apertura angular: π/2 (un cuarto de vuelta = 1/4 de la isla).
 *
 * En cada aparición se sortea la dirección del sector (ángulo uniforme
 * en [0, 2π)). El aviso previo es la retirada temporal del agua en la
 * costa afectada; en el impacto, todos los participantes activos cuyos
 * pies caen dentro del sector reciben el peligro `'tsunami'`. El
 * salvavidas lo absorbe sin consumirse (reglas de partida).
 *
 * Sin Three.js, Rapier ni DOM.
 */

/** Opciones de creación/sorteo de la zona del tsunami. */
export interface OpcionesTsunami {
  /** Apertura angular del sector, en rad (CONFIG.peligros.tsunami.anguloSector). */
  readonly anguloSector?: number;
  /** Margen exterior sobre el radio de la isla, en m (CONFIG.peligros.tsunami.margenRadio). */
  readonly margenRadio?: number;
  /** Generador aleatorio en [0, 1) (por defecto Math.random). */
  readonly aleatorio?: () => number;
}

/** Sector circular afectado por una ola. */
export interface ZonaTsunami {
  readonly centro: PuntoXZ;
  /** Radio máximo del sector desde el centro, en m. */
  readonly radio: number;
  /** Dirección central del sector (atan2 en el plano X/Z), en rad. */
  readonly anguloCentro: number;
  /** Apertura total del sector, en rad. */
  readonly apertura: number;
}

/** Diferencia angular mínima entre dos ángulos, en [0, π]. */
export function diferenciaAngular(a: number, b: number): number {
  const dosPi = Math.PI * 2;
  let diferencia = (a - b) % dosPi;
  if (diferencia > Math.PI) {
    diferencia -= dosPi;
  } else if (diferencia < -Math.PI) {
    diferencia += dosPi;
  }
  return Math.abs(diferencia);
}

/**
 * Sortea la zona del tsunami: dirección uniforme y radio de la isla más
 * el margen exterior. Consume un valor del generador.
 */
export function sortearZonaTsunami(
  isla: IslaPeligro,
  opciones: OpcionesTsunami = {},
): ZonaTsunami {
  if (!Number.isFinite(isla.radio) || isla.radio <= 0) {
    throw new Error(`El radio de la isla debe ser finito y > 0 (recibido: ${isla.radio}).`);
  }
  if (
    !Number.isFinite(isla.centro.x) ||
    !Number.isFinite(isla.centro.z)
  ) {
    throw new Error('El centro de la isla debe tener coordenadas finitas.');
  }
  const apertura = opciones.anguloSector ?? CONFIG.peligros.tsunami.anguloSector;
  if (!Number.isFinite(apertura) || apertura <= 0 || apertura > Math.PI * 2) {
    throw new Error(
      `anguloSector debe estar en (0, 2π] (recibido: ${apertura}).`,
    );
  }
  const margen = opciones.margenRadio ?? CONFIG.peligros.tsunami.margenRadio;
  if (!Number.isFinite(margen) || margen < 0) {
    throw new Error(`margenRadio debe ser un número finito >= 0 (recibido: ${margen}).`);
  }
  const aleatorio = opciones.aleatorio ?? Math.random;
  const anguloCentro = normalizarAleatorio(aleatorio) * Math.PI * 2;
  return {
    centro: { x: isla.centro.x, z: isla.centro.z },
    radio: isla.radio + margen,
    anguloCentro,
    apertura,
  };
}

/** Fracción angular de la isla cubierta por el sector (π/2 → 0,25). */
export function fraccionAngularSector(zona: ZonaTsunami): number {
  return zona.apertura / (Math.PI * 2);
}

/**
 * Comprueba si el punto horizontal (x, z) cae dentro del sector del
 * tsunami. El centro del sector siempre está incluido (distancia 0).
 */
export function estaEnZonaTsunami(x: number, z: number, zona: ZonaTsunami): boolean {
  const dx = x - zona.centro.x;
  const dz = z - zona.centro.z;
  const distancia = Math.hypot(dx, dz);
  if (distancia > zona.radio + 1e-9) {
    return false;
  }
  if (distancia === 0) {
    return true;
  }
  if (zona.apertura >= Math.PI * 2) {
    return true;
  }
  const angulo = Math.atan2(dz, dx);
  return diferenciaAngular(angulo, zona.anguloCentro) <= zona.apertura / 2 + 1e-9;
}

/** Participantes activos dentro de la zona, en el orden recibido. */
export function damnificadosTsunami(
  zona: ZonaTsunami,
  participantes: readonly ParticipantePeligro[],
): readonly ParticipantePeligro[] {
  return participantes.filter((participante) =>
    estaEnZonaTsunami(participante.x, participante.z, zona),
  );
}
