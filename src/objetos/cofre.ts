import { CONFIG } from '../config';
import type { IdParticipante, Protector } from '../reglas/partida';
import { contactosNuevos, participantesDentroDelRadio } from './contacto';
import type { ParticipantePosicion, PuntoXZ } from './contacto';
import { sortearUbicacion } from './objetoUnico';
import type { OpcionesSorteoUbicacion } from './objetoUnico';

export type {
  LimitesXZ,
  OpcionesSorteoUbicacion,
  ParticipantePosicion,
  PuntoXZ,
} from './objetoUnico';

/*
 * Cofres de Epic Survival (objetos todavía ocultos): LÓGICA PURA.
 *
 * Cada cofre guarda un `Protector` (`salvavidas`, `casco` o `botas`) en
 * una única ubicación sorteada al comenzar la partida. La ubicación queda
 * fija hasta `reiniciarPartida`, que vuelve a sortearla y deja el cofre
 * cerrado y sin contactos previos.
 *
 * Mecánica de contactos:
 * - CERRADO: el primer contacto nuevo (entrar en el radio) abre el cofre
 *   y revela su contenido; no entrega todavía el objeto.
 * - ABIERTO: cualquier participante que entre de nuevo en el radio
 *   (contacto nuevo tras salir) recoge el contenido. Un participante que
 *   permanece dentro no vuelve a generar contacto.
 * - RECOGIDO: el cofre desaparece del escenario y ya no admite contactos.
 *
 * `actualizarContactos` detecta como máximo un contacto por paso y usa los
 * flancos de entrada respecto al paso anterior. El sorteo y la detección
 * de proximidad se comparten con `ObjetoUnico` mediante
 * `src/objetos/objetoUnico.ts` y `src/objetos/contacto.ts`.
 *
 * El validador geométrico (terreno transitable, accesible y fuera de río,
 * mar y puente) vive en `src/objetos/ubicacionCofre.ts`. Las reglas de
 * inventario siguen en `src/reglas/partida.ts`: main.ts traduce la
 * recogida a un suceso `adquirido`.
 */

/** Estado de un cofre durante la partida. */
export type EstadoCofre = 'cerrado' | 'abierto' | 'recogido';

/** Resultado de un contacto nuevo con un cofre en un paso. */
export type ResultadoContactoCofre =
  | {
      /** Primer contacto: el cofre se abre y revela su contenido. */
      readonly tipo: 'abierto';
      readonly participante: IdParticipante;
      readonly contenido: Protector;
    }
  | {
      /** Segundo contacto con el cofre abierto: se recoge el contenido. */
      readonly tipo: 'recogido';
      readonly participante: IdParticipante;
      readonly objeto: Protector;
    };

/** Opciones de creación de un cofre. */
export interface OpcionesCofre extends OpcionesSorteoUbicacion {
  /** Objeto protector que guarda el cofre. */
  readonly contenido: Protector;
  /** Radio horizontal de contacto, en m (CONFIG.cofres.radioContacto). */
  readonly radioContacto?: number;
}

/**
 * Sortea una ubicación XZ válida para un cofre.
 *
 * @throws Si los parámetros no son válidos o no existe ninguna ubicación válida.
 */
export function sortearUbicacionCofre(opciones: OpcionesSorteoUbicacion): PuntoXZ {
  return sortearUbicacion(
    opciones,
    {
      intentosMaximos: CONFIG.cofres.intentosSorteo,
      pasoRejilla: CONFIG.cofres.pasoRejilla,
    },
    'cofre',
  );
}

/**
 * Cofre único de una partida con su contenido oculto hasta abrirlo.
 *
 * Mantiene una ubicación fija hasta `reiniciarPartida`. El primer contacto
 * nuevo abre el cofre; el siguiente contacto nuevo de cualquier
 * participante (tras salir y volver a entrar) recoge el contenido una sola
 * vez.
 */
export class Cofre {
  private readonly opcionesSorteo: OpcionesSorteoUbicacion;
  private readonly contenidoActual: Protector;
  private readonly radioContacto: number;
  private ubicacionActual: PuntoXZ;
  private estadoActual: EstadoCofre = 'cerrado';
  private portadorActual: IdParticipante | null = null;
  private idsDentroAnterior: Set<string> = new Set();

  constructor(opciones: OpcionesCofre) {
    const radio = opciones.radioContacto ?? CONFIG.cofres.radioContacto;
    if (!Number.isFinite(radio) || radio < 0) {
      throw new Error(`radioContacto debe ser finito y >= 0 (recibido: ${radio}).`);
    }
    this.radioContacto = radio;
    this.contenidoActual = opciones.contenido;
    this.opcionesSorteo = {
      limites: opciones.limites,
      esUbicacionValida: opciones.esUbicacionValida,
      aleatorio: opciones.aleatorio,
      ...(opciones.intentosMaximos !== undefined
        ? { intentosMaximos: opciones.intentosMaximos }
        : {}),
      ...(opciones.pasoRejilla !== undefined ? { pasoRejilla: opciones.pasoRejilla } : {}),
    };
    this.ubicacionActual = sortearUbicacionCofre(this.opcionesSorteo);
  }

  /** Ubicación fija del cofre durante la partida actual. */
  get ubicacion(): PuntoXZ {
    return { x: this.ubicacionActual.x, z: this.ubicacionActual.z };
  }

  /** Objeto protector que guarda el cofre. */
  get contenido(): Protector {
    return this.contenidoActual;
  }

  /** Estado actual: cerrado, abierto o recogido. */
  get estado(): EstadoCofre {
    return this.estadoActual;
  }

  /** true mientras el cofre sigue en el escenario (aún no recogido). */
  get disponible(): boolean {
    return this.estadoActual !== 'recogido';
  }

  /** Identificador de quien recogió el contenido, o null si sigue en el cofre. */
  get portador(): IdParticipante | null {
    return this.portadorActual;
  }

  /** Radio horizontal de contacto, en metros. */
  get radio(): number {
    return this.radioContacto;
  }

  /**
   * Procesa los contactos de un paso:
   * - cerrado + contacto nuevo -> se abre (`abierto`);
   * - abierto + contacto nuevo de cualquier participante -> se recoge
   *   (`recogido`) y se registra el portador;
   * - permanecer dentro no es un contacto nuevo; hace falta salir y
   *   volver a entrar.
   *
   * Solo se procesa el primer contacto nuevo del paso, conservando el
   * orden de prioridad de la lista de participantes.
   *
   * @param participantes Participantes activos con su posición XZ.
   * @returns El resultado del contacto o null si no hubo contacto nuevo.
   */
  actualizarContactos(
    participantes: readonly ParticipantePosicion[],
  ): ResultadoContactoCofre | null {
    if (this.estadoActual === 'recogido') {
      return null;
    }
    const dentroAhora = participantesDentroDelRadio(
      this.ubicacionActual,
      participantes,
      this.radioContacto,
    );
    const nuevos = contactosNuevos(dentroAhora, this.idsDentroAnterior);
    this.idsDentroAnterior = new Set(dentroAhora.map((participante) => participante.id));

    const primero = nuevos[0];
    if (primero === undefined) {
      return null;
    }

    if (this.estadoActual === 'cerrado') {
      this.estadoActual = 'abierto';
      return {
        tipo: 'abierto',
        participante: primero.id,
        contenido: this.contenidoActual,
      };
    }

    this.estadoActual = 'recogido';
    this.portadorActual = primero.id;
    return {
      tipo: 'recogido',
      participante: primero.id,
      objeto: this.contenidoActual,
    };
  }

  /**
   * Prepara el cofre para una nueva partida: vuelve a sortear la
   * ubicación, lo deja cerrado, sin portador y sin contactos previos.
   *
   * @returns La nueva ubicación sorteada.
   */
  reiniciarPartida(): PuntoXZ {
    this.ubicacionActual = sortearUbicacionCofre(this.opcionesSorteo);
    this.estadoActual = 'cerrado';
    this.portadorActual = null;
    this.idsDentroAnterior = new Set();
    return this.ubicacion;
  }
}
