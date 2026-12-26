import type { Coordenadas } from '../jugador/control';
import type { NombreClip } from '../pruebas/carga';

/*
 * Ciclo de daño, muerte y reaparición de Epic Survival (lógica pura).
 *
 * Lo comparten el jugador humano y los bots: ambos reciben exactamente
 * las mismas transiciones y garantías.
 *
 * Estados:
 *
 * - `activo`: puede moverse y recibir daño.
 * - `muriendo`: se está reproduciendo `Death01`; el movimiento y los
 *   nuevos daños quedan bloqueados.
 * - `eliminado`: se perdió la última vida y `Death01` terminó; no se
 *   reaparece ni se vuelve a recibir daño.
 *
 * El ciclo no conoce a Three.js ni a Rapier: recibe por opciones las
 * acciones de presentación/física (`alIniciarMuerte`, `reubicar`,
 * `alReaparecer`, `alQuedarEliminado`). `Personaje` avisa del fin del
 * clip (`notificarClipTerminado`), que se queda pendiente hasta el
 * siguiente paso de lógica (`actualizar`), de modo que la reaparición y
 * el cambio de estado ocurren siempre dentro del paso fijo y no a mitad
 * de un fotograma de render.
 *
 * Garantías contra duplicados:
 * - `iniciarMuerte` solo se acepta en estado `activo`. Mientras se está
 *   muriendo (o ya eliminado) se ignora cualquier nueva muerte.
 * - Un fin de clip distinto de `Death01` se ignora.
 * - Tras procesar el fin de `Death01` el estado cambia (a `activo` o
 *   `eliminado`), así que `actualizar` no puede volver a reubicar ni a
 *   eliminar al mismo personaje en pasos posteriores.
 */

/** Estado observable del ciclo de vida de un personaje. */
export type EstadoCicloVida = 'activo' | 'muriendo' | 'eliminado';

/** Acciones que el ciclo invoca al cambiar de estado. */
export interface OpcionesCicloVida {
  /** Punto inicial seguro al que se reaparece al terminar `Death01`. */
  readonly aparicion: Coordenadas;
  /** Detiene el movimiento y reproduce `Death01`. */
  readonly alIniciarMuerte: () => void;
  /** Coloca la cápsula y el modelo en la posición indicada. */
  readonly reubicar: (posicion: Coordenadas) => void;
  /** Opcional: aviso de que el personaje ha reaparecido y recupera el control. */
  readonly alReaparecer?: () => void;
  /** Opcional: aviso de que el personaje ha quedado eliminado definitivamente. */
  readonly alQuedarEliminado?: () => void;
}

export class CicloVida {
  private readonly aparicion: Coordenadas;
  private readonly alIniciarMuerte: () => void;
  private readonly reubicar: (posicion: Coordenadas) => void;
  private readonly alReaparecer: (() => void) | undefined;
  private readonly alQuedarEliminado: (() => void) | undefined;

  private estadoInterno: EstadoCicloVida = 'activo';
  /** Si la muerte en curso es la definitiva (se perdió la última vida). */
  private eliminadoAlTerminar = false;
  /** `Death01` avisó de su fin y falta procesarlo en el siguiente paso. */
  private finDeath01Pendiente = false;

  constructor(opciones: OpcionesCicloVida) {
    this.aparicion = {
      x: opciones.aparicion.x,
      y: opciones.aparicion.y,
      z: opciones.aparicion.z,
    };
    this.alIniciarMuerte = opciones.alIniciarMuerte;
    this.reubicar = opciones.reubicar;
    this.alReaparecer = opciones.alReaparecer;
    this.alQuedarEliminado = opciones.alQuedarEliminado;
  }

  /** Estado actual del ciclo. */
  get estado(): EstadoCicloVida {
    return this.estadoInterno;
  }

  /** Cierto mientras no está activo: no puede moverse ni recibir daño. */
  get bloqueado(): boolean {
    return this.estadoInterno !== 'activo';
  }

  /** Cierto solo en estado `activo`: admite nuevos daños. */
  get puedeRecibirDano(): boolean {
    return this.estadoInterno === 'activo';
  }

  /**
   * Inicia la pérdida de una vida: bloquea movimiento/daños y dispara
   * la presentación de `Death01`. Ignora la llamada si el personaje no
   * está activo (evita muertes y animaciones duplicadas).
   *
   * @param eliminado true si era la última vida (no reaparecerá).
   * @returns true si la muerte se inició; false si se ignoró.
   */
  iniciarMuerte(eliminado: boolean): boolean {
    if (this.estadoInterno !== 'activo') {
      return false;
    }
    this.estadoInterno = 'muriendo';
    this.eliminadoAlTerminar = eliminado;
    this.finDeath01Pendiente = false;
    this.alIniciarMuerte();
    return true;
  }

  /**
   * Devuelve el ciclo a su estado inicial (`activo`, sin muertes ni
   * avisos pendientes) para comenzar una partida nueva. No dispara
   * ningún callback de presentación.
   */
  reiniciar(): void {
    this.estadoInterno = 'activo';
    this.eliminadoAlTerminar = false;
    this.finDeath01Pendiente = false;
  }

  /**
   * Registra que un clip terminó de reproducirse. Solo cuenta `Death01`
   * mientras se está muriendo; el resultado se aplica en `actualizar`.
   *
   * @param clip Clip que ha terminado.
   */
  notificarClipTerminado(clip: NombreClip): void {
    if (this.estadoInterno !== 'muriendo' || clip !== 'Death01') {
      return;
    }
    this.finDeath01Pendiente = true;
  }

  /**
   * Avanza el ciclo un paso de lógica. Procesa el fin pendiente de
   * `Death01`: si quedaban vidas reubica en la aparición y recupera el
   * control; si era la última, pasa a eliminado y no reaparece.
   *
   * @returns true si en este paso se ha procesado el fin de `Death01`
   *   (reaparición o eliminación); false en cualquier otro caso.
   */
  actualizar(): boolean {
    if (this.estadoInterno !== 'muriendo' || !this.finDeath01Pendiente) {
      return false;
    }
    this.finDeath01Pendiente = false;
    const eraDefinitiva = this.eliminadoAlTerminar;
    this.eliminadoAlTerminar = false;

    if (eraDefinitiva) {
      this.estadoInterno = 'eliminado';
      this.alQuedarEliminado?.();
      return true;
    }

    this.estadoInterno = 'activo';
    this.reubicar(this.aparicion);
    this.alReaparecer?.();
    return true;
  }
}
