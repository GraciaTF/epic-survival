import { CONFIG } from '../config';
import { ObjetoUnico, sortearUbicacion } from './objetoUnico';
import type { OpcionesSorteoUbicacion, PuntoXZ } from './objetoUnico';

export type {
  LimitesXZ,
  OpcionesSorteoUbicacion,
  ParticipantePosicion,
  PuntoXZ,
} from './objetoUnico';

/*
 * Casco protector de Epic Survival (objeto protector): LÓGICA PURA.
 *
 * Reutiliza la mecánica común de los objetos únicos recogibles de
 * `src/objetos/objetoUnico.ts`: una única instancia por partida, sorteo
 * con generador aleatorio inyectable, posición fija, recogida única por
 * proximidad XZ y nuevo sorteo al reiniciar la partida.
 *
 * Este módulo aporta la configuración del casco
 * (`CONFIG.objetos.casco`). El predicado geométrico (terreno
 * transitable, accesible y fuera de río, mar y puente) se reutiliza
 * mediante `src/objetos/ubicacionCasco.ts`, y las reglas de protección
 * (protege una vez de `arbol` y se consume) viven en
 * `src/reglas/partida.ts`: main.ts traduce la recogida a un suceso
 * `adquirido` y las reglas actualizan inventario y consumo.
 */

/** Opciones de creación de la instancia única del casco. */
export interface OpcionesCasco extends OpcionesSorteoUbicacion {
  /** Radio horizontal de recogida, en m (CONFIG.objetos.casco.radioRecogida). */
  readonly radioRecogida?: number;
}

/**
 * Sortea una ubicación XZ válida para el casco.
 *
 * @throws Si los parámetros no son válidos o no existe ninguna ubicación válida.
 */
export function sortearUbicacionCasco(opciones: OpcionesSorteoUbicacion): PuntoXZ {
  return sortearUbicacion(
    opciones,
    {
      intentosMaximos: CONFIG.objetos.casco.intentosSorteo,
      pasoRejilla: CONFIG.objetos.casco.pasoRejilla,
    },
    'casco',
  );
}

/**
 * Instancia única del casco durante una partida.
 *
 * Mantiene la ubicación sorteada fija hasta `reiniciarPartida`, que
 * vuelve a sortearla. `detectarRecogida` solo puede retirar el objeto
 * una vez; a partir de entonces `disponible` es false y las llamadas
 * posteriores devuelven null.
 */
export class Casco extends ObjetoUnico {
  constructor(opciones: OpcionesCasco) {
    super({
      limites: opciones.limites,
      esUbicacionValida: opciones.esUbicacionValida,
      aleatorio: opciones.aleatorio,
      radioRecogida: opciones.radioRecogida ?? CONFIG.objetos.casco.radioRecogida,
      parametrosSorteo: {
        intentosMaximos: CONFIG.objetos.casco.intentosSorteo,
        pasoRejilla: CONFIG.objetos.casco.pasoRejilla,
      },
      nombreObjeto: 'casco',
      ...(opciones.intentosMaximos !== undefined
        ? { intentosMaximos: opciones.intentosMaximos }
        : {}),
      ...(opciones.pasoRejilla !== undefined ? { pasoRejilla: opciones.pasoRejilla } : {}),
    });
  }
}
