import { CONFIG } from '../config';

/*
 * Temporizador de esprint de Epic Survival: LÓGICA PURA.
 *
 * Concentra las reglas temporales del esprint que comparten el jugador
 * (src/nucleo/entrada.ts) y los bots (src/bots/bot.ts):
 *
 * - Una activación dura `duracionSprint` (1,5 s por defecto) y deja una
 *   espera `esperaSprint` (5 s por defecto) contada desde la activación.
 * - Las botas de velocidad solo cambian `esperaSprint` (5 → 3 s) para
 *   las PRÓXIMAS activaciones; la duración del esprint no se toca y una
 *   espera ya en curso no se recalcula.
 * - `reiniciar` deja el temporizador como al inicio de una partida.
 *
 * No conoce el teclado, el ratón, el mando ni Three.js; solo cuenta
 * segundos con `actualizar(delta)`.
 */

/** Ajustes opcionales del temporizador de esprint. */
export interface OpcionesEsprint {
  /** Duración del esprint en segundos (CONFIG.entrada.duracionSprint). */
  readonly duracionSprint?: number;
  /** Espera desde la activación antes de poder volver a esprintar (CONFIG.entrada.esperaSprint). */
  readonly esperaSprint?: number;
}

export class Esprint {
  private readonly duracionSprint: number;
  private esperaSprint: number;
  /** Segundos restantes de esprint activo. */
  private tiempoSprint = 0;
  /** Segundos restantes de espera desde la última activación. */
  private tiempoEspera = 0;

  constructor(opciones: OpcionesEsprint = {}) {
    this.duracionSprint = opciones.duracionSprint ?? CONFIG.entrada.duracionSprint;
    this.esperaSprint = opciones.esperaSprint ?? CONFIG.entrada.esperaSprint;
    if (!Number.isFinite(this.duracionSprint) || this.duracionSprint <= 0) {
      throw new Error(`Duración del esprint no válida: ${this.duracionSprint}.`);
    }
    if (!Number.isFinite(this.esperaSprint) || this.esperaSprint < 0) {
      throw new Error(`Espera del esprint no válida: ${this.esperaSprint}.`);
    }
  }

  /** true mientras el esprint está en curso. */
  get activo(): boolean {
    return this.tiempoSprint > 0;
  }

  /** Segundos que quedan de esprint activo. */
  get restante(): number {
    return this.tiempoSprint;
  }

  /** true si el esprint se puede activar ahora mismo. */
  get disponible(): boolean {
    return this.tiempoEspera <= 0 && !this.activo;
  }

  /** Segundos que faltan para que el esprint vuelva a estar disponible. */
  get esperaRestante(): number {
    return this.tiempoEspera;
  }

  /** Duración configurada de cada esprint, en segundos. */
  get duracion(): number {
    return this.duracionSprint;
  }

  /** Espera configurada para las próximas activaciones, en segundos. */
  get esperaConfigurada(): number {
    return this.esperaSprint;
  }

  /**
   * Avanza los temporizadores. Llamar una vez por paso de lógica.
   *
   * @param delta Segundos transcurridos.
   */
  actualizar(delta: number): void {
    if (delta > 0) {
      this.tiempoSprint = Math.max(0, this.tiempoSprint - delta);
      this.tiempoEspera = Math.max(0, this.tiempoEspera - delta);
    }
  }

  /**
   * Activa el esprint si no está en curso ni en espera.
   *
   * @returns true si se activó (y se reinició la espera), false si no.
   */
  activar(): boolean {
    if (this.tiempoEspera > 0 || this.tiempoSprint > 0) {
      return false;
    }
    this.tiempoSprint = this.duracionSprint;
    this.tiempoEspera = this.esperaSprint;
    return true;
  }

  /**
   * Fija la espera que empezará a contar en las PRÓXIMAS activaciones
   * (integración de las botas de velocidad 5 → 3 s). No toca la duración
   * del esprint ni una espera ya en curso.
   *
   * @param segundos Nueva espera en segundos (≥ 0).
   * @throws Si no es un número finito o es negativo.
   */
  fijarEsperaSprint(segundos: number): void {
    if (!Number.isFinite(segundos) || segundos < 0) {
      throw new Error(`Espera del esprint no válida: ${segundos}.`);
    }
    this.esperaSprint = segundos;
  }

  /** Deja el temporizador como al inicio de una partida (sin esprint ni espera). */
  reiniciar(): void {
    this.tiempoSprint = 0;
    this.tiempoEspera = 0;
  }
}
