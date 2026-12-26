import { CONFIG } from '../config';
import type { ConsultaAlturaRio } from './rio';

/*
 * Detector puro de entrada en el río de Epic Survival.
 *
 * Mantiene un estado independiente por participante (fuera / dentro) y
 * compara la posición de sus PIES con la superficie real del río:
 *
 * - Entrar: los pies bajan hasta `superficieRio + margenEntrada` o por
 *   debajo (pies.y <= superficieRio + margenEntrada).
 * - Salir: el punto deja de estar sobre la malla del río, o los pies
 *   suben por encima de `superficieRio + margenSalida`.
 *
 * `margenSalida` es mayor que `margenEntrada` (histéresis): una vez
 * dentro, pequeñas oscilaciones alrededor de la superficie no generan
 * una salida y una entrada nuevas.
 *
 * `actualizar` devuelve `true` ÚNICAMENTE en el paso en que ese
 * participante pasa de fuera a dentro. Permanecer dentro no repite el
 * suceso; salir y volver a entrar sí genera otro. No conoce reglas de
 * vidas, partida ni DOM: main.ts traduce cada `true` a un `Suceso` de
 * peligro `'rio'`.
 */

/** Posición de los pies de un participante en el mundo. */
export interface PosicionPies {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Ajustes opcionales del detector; los ausentes salen de CONFIG.rio. */
export interface OpcionesDetectorRio {
  /** Margen de entrada sobre la superficie, en m. */
  readonly margenEntrada?: number;
  /** Margen de salida sobre la superficie, en m (>= margenEntrada). */
  readonly margenSalida?: number;
}

export class DetectorRio {
  private readonly alturaRio: ConsultaAlturaRio;
  private readonly margenEntrada: number;
  private readonly margenSalida: number;
  /** Identificadores de participantes que están actualmente dentro. */
  private readonly dentro = new Set<string>();

  /**
   * @param alturaRio Consulta de la superficie del río (solo cauce).
   * @param opciones Márgenes de entrada/salida (por defecto CONFIG.rio).
   */
  constructor(alturaRio: ConsultaAlturaRio, opciones: OpcionesDetectorRio = {}) {
    const margenEntrada = opciones.margenEntrada ?? CONFIG.rio.margenEntrada;
    const margenSalida = opciones.margenSalida ?? CONFIG.rio.margenSalida;
    if (!Number.isFinite(margenEntrada) || margenEntrada < 0) {
      throw new Error(`margenEntrada debe ser finito y >= 0 (recibido: ${margenEntrada}).`);
    }
    if (!Number.isFinite(margenSalida) || margenSalida < margenEntrada) {
      throw new Error(
        `margenSalida debe ser finito y >= margenEntrada (${margenEntrada}); recibido: ${margenSalida}.`,
      );
    }
    this.alturaRio = alturaRio;
    this.margenEntrada = margenEntrada;
    this.margenSalida = margenSalida;
  }

  /**
   * Actualiza el estado de un participante con la posición de sus PIES.
   *
   * @param id Identificador del participante (estado independiente).
   * @param pies Posición de los pies en el mundo.
   * @returns `true` solo si este paso cruza de fuera a dentro del río.
   */
  actualizar(id: string, pies: PosicionPies): boolean {
    const superficie = this.alturaRio(pies.x, pies.z);
    if (superficie === null) {
      // Fuera de la malla del río no hay cauce: si estaba dentro, sale.
      this.dentro.delete(id);
      return false;
    }

    if (!this.dentro.has(id)) {
      if (pies.y <= superficie + this.margenEntrada) {
        this.dentro.add(id);
        return true;
      }
      return false;
    }

    // Ya dentro: solo sale si supera el margen de salida (histéresis).
    if (pies.y > superficie + this.margenSalida) {
      this.dentro.delete(id);
    }
    return false;
  }

  /** Indica si el participante está dentro del río tras su última actualización. */
  estaDentro(id: string): boolean {
    return this.dentro.has(id);
  }

  /**
   * Olvida el estado fuera/dentro de todos los participantes para una
   * partida nueva: una primera entrada vuelve a generar suceso.
   */
  reiniciar(): void {
    this.dentro.clear();
  }
}
