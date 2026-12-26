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
 * Salvavidas de Epic Survival (objeto protector): LÓGICA PURA.
 *
 * La mecánica común de los objetos únicos recogibles (sorteo de
 * ubicación con generador inyectable, posición fija, recogida única y
 * reinicio de partida) vive en `src/objetos/objetoUnico.ts`. Este módulo
 * aporta la configuración del salvavidas (`CONFIG.objetos.salvavidas`).
 *
 * El predicado geométrico (terreno transitable, fuera de río y mar y
 * lejos de obstáculos) vive en `src/objetos/ubicacionSalvavidas.ts`.
 * Las reglas de protección (río/tsunami, sin consumo) ya viven en
 * `src/reglas/partida.ts`: main.ts traduce la recogida a un suceso
 * `adquirido` y las reglas actualizan el inventario del participante.
 */

/** Opciones de creación de la instancia única del salvavidas. */
export interface OpcionesSalvavidas extends OpcionesSorteoUbicacion {
  /** Radio horizontal de recogida, en m (CONFIG.objetos.salvavidas.radioRecogida). */
  readonly radioRecogida?: number;
}

/**
 * Sortea una ubicación XZ válida para el salvavidas.
 *
 * @throws Si los parámetros no son válidos o no existe ninguna ubicación válida.
 */
export function sortearUbicacionSalvavidas(opciones: OpcionesSorteoUbicacion): PuntoXZ {
  return sortearUbicacion(
    opciones,
    {
      intentosMaximos: CONFIG.objetos.salvavidas.intentosSorteo,
      pasoRejilla: CONFIG.objetos.salvavidas.pasoRejilla,
    },
    'salvavidas',
  );
}

/**
 * Instancia única del salvavidas durante una partida.
 *
 * Mantiene la ubicación sorteada fija hasta `reiniciarPartida`, que
 * vuelve a sortearla. `detectarRecogida` solo puede retirar el objeto
 * una vez; a partir de entonces `disponible` es false y las llamadas
 * posteriores devuelven null.
 */
export class Salvavidas extends ObjetoUnico {
  constructor(opciones: OpcionesSalvavidas) {
    super({
      limites: opciones.limites,
      esUbicacionValida: opciones.esUbicacionValida,
      aleatorio: opciones.aleatorio,
      radioRecogida: opciones.radioRecogida ?? CONFIG.objetos.salvavidas.radioRecogida,
      parametrosSorteo: {
        intentosMaximos: CONFIG.objetos.salvavidas.intentosSorteo,
        pasoRejilla: CONFIG.objetos.salvavidas.pasoRejilla,
      },
      nombreObjeto: 'salvavidas',
      ...(opciones.intentosMaximos !== undefined
        ? { intentosMaximos: opciones.intentosMaximos }
        : {}),
      ...(opciones.pasoRejilla !== undefined ? { pasoRejilla: opciones.pasoRejilla } : {}),
    });
  }
}
