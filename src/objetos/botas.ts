import { CONFIG } from '../config';
import { ObjetoUnico, sortearUbicacion } from './objetoUnico';
import type { OpcionesSorteoUbicacion, PuntoXZ } from './objetoUnico';
import type { EstadoPartida, IdParticipante, Protector } from '../reglas/partida';

export type {
  LimitesXZ,
  OpcionesSorteoUbicacion,
  ParticipantePosicion,
  PuntoXZ,
} from './objetoUnico';

/*
 * Botas de velocidad de Epic Survival (objeto protector): LÓGICA PURA.
 *
 * Reutiliza la mecánica común de los objetos únicos recogibles de
 * `src/objetos/objetoUnico.ts`: una única instancia por partida, sorteo
 * con generador aleatorio inyectable, posición fija, recogida única por
 * proximidad XZ y nuevo sorteo al reiniciar la partida.
 *
 * Este módulo aporta la configuración de las botas
 * (`CONFIG.objetos.botas`), el cálculo de la espera entre esprints
 * según el inventario (5 s sin botas, 3 s con botas; la duración del
 * esprint no cambia) y la sincronización de esa espera para todos los
 * participantes (jugador y bots). El predicado geométrico se reutiliza
 * mediante `src/objetos/ubicacionBotas.ts`.
 */

/** Opciones de creación de la instancia única de las botas. */
export interface OpcionesBotas extends OpcionesSorteoUbicacion {
  /** Radio horizontal de recogida, en m (CONFIG.objetos.botas.radioRecogida). */
  readonly radioRecogida?: number;
}

/**
 * Sortea una ubicación XZ válida para las botas.
 *
 * @throws Si los parámetros no son válidos o no existe ninguna ubicación válida.
 */
export function sortearUbicacionBotas(opciones: OpcionesSorteoUbicacion): PuntoXZ {
  return sortearUbicacion(
    opciones,
    {
      intentosMaximos: CONFIG.objetos.botas.intentosSorteo,
      pasoRejilla: CONFIG.objetos.botas.pasoRejilla,
    },
    'botas',
  );
}

/**
 * Instancia única de las botas durante una partida.
 *
 * Mantiene la ubicación sorteada fija hasta `reiniciarPartida`, que
 * vuelve a sortearla. `detectarRecogida` solo puede retirar el objeto
 * una vez; a partir de entonces `disponible` es false y las llamadas
 * posteriores devuelven null.
 */
export class Botas extends ObjetoUnico {
  constructor(opciones: OpcionesBotas) {
    super({
      limites: opciones.limites,
      esUbicacionValida: opciones.esUbicacionValida,
      aleatorio: opciones.aleatorio,
      radioRecogida: opciones.radioRecogida ?? CONFIG.objetos.botas.radioRecogida,
      parametrosSorteo: {
        intentosMaximos: CONFIG.objetos.botas.intentosSorteo,
        pasoRejilla: CONFIG.objetos.botas.pasoRejilla,
      },
      nombreObjeto: 'botas',
      ...(opciones.intentosMaximos !== undefined
        ? { intentosMaximos: opciones.intentosMaximos }
        : {}),
      ...(opciones.pasoRejilla !== undefined ? { pasoRejilla: opciones.pasoRejilla } : {}),
    });
  }
}

/**
 * Espera entre esprints correspondiente a un inventario de protectores:
 * 3 s con botas (CONFIG.reglas.esperaSprintConBotas) y 5 s sin ellas
 * (CONFIG.entrada.esperaSprint). La duración del esprint (1,5 s) no se
 * modifica.
 */
export function esperaSprintSegunProtectores(protectores: readonly Protector[]): number {
  return protectores.includes('botas')
    ? CONFIG.reglas.esperaSprintConBotas
    : CONFIG.entrada.esperaSprint;
}

/**
 * Sincroniza la espera del esprint de TODOS los participantes (jugador
 * y bots) con sus protectores actuales. Al adquirir las botas pasa a
 * 3 s; al perderlas o al crear una nueva partida sin botas vuelve a 5 s.
 *
 * @param estado Estado real de las reglas.
 * @param fijarEspera Destino que aplica la espera a cada participante.
 */
export function sincronizarEsprintParticipantes(
  estado: EstadoPartida,
  fijarEspera: (participante: IdParticipante, segundos: number) => void,
): void {
  for (const participante of estado.participantes) {
    fijarEspera(
      participante.id,
      esperaSprintSegunProtectores(participante.protectores),
    );
  }
}
