import type { GeneradorAleatorio } from '../nucleo/aleatorio';
import { participantesDentroDelRadio } from './contacto';
import type { ParticipantePosicion, PuntoXZ } from './contacto';

export type { ParticipantePosicion, PuntoXZ } from './contacto';

/*
 * Lógica pura compartida por los objetos únicos y recogibles de Epic
 * Survival (salvavidas, casco…).
 *
 * Este módulo decide dos cosas sin conocer Three.js, Rapier ni el DOM:
 *
 * - DÓNDE aparece un objeto: una única ubicación XZ sorteada al comenzar
 *   la partida entre puntos que cumplan el predicado de validez inyectado
 *   (`esUbicacionValida`). El azar también se inyecta (`aleatorio`), de
 *   modo que las pruebas son deterministas y la partida real puede usar
 *   Math.random. El sorteo usa rechazo sobre los límites del escenario y,
 *   si los intentos aleatorios no bastan, una rejilla determinista de
 *   respaldo para no fallar por mala suerte.
 * - CUÁNDO se recoge: `ObjetoUnico` mantiene una única instancia con su
 *   posición fija durante la partida. `detectarRecogida` busca al primer
 *   participante activo dentro del radio horizontal de recogida; al
 *   encontrarlo el objeto queda retirado (no disponible) y se registra
 *   quién lo lleva. Una nueva partida (`reiniciarPartida`) vuelve a
 *   sortear la ubicación y lo deja disponible.
 *
 * Cada objeto concreto (src/objetos/salvavidas.ts, src/objetos/casco.ts)
 * aporta su configuración (radio, intentos, rejilla) y su nombre; el
 * validador geométrico vive en src/objetos/ubicacionSalvavidas.ts y las
 * reglas de protección en src/reglas/partida.ts.
 */

/** Rectángulo XZ que acota las ubicaciones candidatas. */
export interface LimitesXZ {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Opciones del sorteo de una ubicación válida. */
export interface OpcionesSorteoUbicacion {
  /** Límites XZ dentro de los que se sortea. */
  readonly limites: LimitesXZ;
  /** Predicado de validez: true si (x, z) es una ubicación admitida. */
  readonly esUbicacionValida: (x: number, z: number) => boolean;
  /** Generador aleatorio inyectado (uniforme en [0, 1)). */
  readonly aleatorio: GeneradorAleatorio;
  /** Intentos aleatorios antes de la rejilla de respaldo. */
  readonly intentosMaximos?: number;
  /** Paso de la rejilla de respaldo, en m. */
  readonly pasoRejilla?: number;
}

/** Valores por defecto del sorteo de un objeto concreto. */
export interface ParametrosSorteo {
  /** Intentos aleatorios antes de recorrer la rejilla de respaldo. */
  readonly intentosMaximos: number;
  /** Paso de la rejilla de respaldo, en m. */
  readonly pasoRejilla: number;
}

/** Opciones completas para crear la instancia única de un objeto. */
export interface OpcionesObjetoUnico extends OpcionesSorteoUbicacion {
  /** Radio horizontal de recogida, en m. */
  readonly radioRecogida: number;
  /** Valores por defecto del sorteo si no se sobrescriben en las opciones. */
  readonly parametrosSorteo: ParametrosSorteo;
  /** Nombre visible del objeto para los mensajes de error. */
  readonly nombreObjeto: string;
}

/** Normaliza un valor de `aleatorio` a [0, 1) para no salir de los límites. */
function valorAleatorio(aleatorio: GeneradorAleatorio): number {
  const valor = aleatorio();
  if (!Number.isFinite(valor)) {
    throw new Error(`El generador aleatorio devolvió un valor no finito: ${valor}.`);
  }
  return Math.min(Math.max(valor, 0), 1 - Number.EPSILON);
}

/**
 * Sortea una ubicación XZ válida dentro de `limites`.
 *
 * Estrategia:
 * 1. Muestreo por rechazo: hasta `intentosMaximos` pares (x, z)
 *    uniformes en el rectángulo; se devuelve el primero que cumpla
 *    `esUbicacionValida`.
 * 2. Respaldo determinista: si el azar no encuentra ninguno, se recorre
 *    una rejilla regular con paso `pasoRejilla` y se devuelve el primer
 *    punto válido. Así el sorteo nunca falla mientras exista al menos
 *    una ubicación válida.
 *
 * @throws Si los parámetros no son válidos o no existe ninguna ubicación válida.
 */
export function sortearUbicacion(
  opciones: OpcionesSorteoUbicacion,
  parametrosPorDefecto: ParametrosSorteo,
  nombreObjeto: string,
): PuntoXZ {
  const { limites } = opciones;
  for (const valor of [limites.minX, limites.maxX, limites.minZ, limites.maxZ]) {
    if (!Number.isFinite(valor)) {
      throw new Error(`Los límites del sorteo deben ser finitos (recibido: ${valor}).`);
    }
  }
  if (limites.maxX < limites.minX || limites.maxZ < limites.minZ) {
    throw new Error('Los límites del sorteo tienen mínimo mayor que máximo.');
  }

  const intentosMaximos = opciones.intentosMaximos ?? parametrosPorDefecto.intentosMaximos;
  if (!Number.isInteger(intentosMaximos) || intentosMaximos < 1) {
    throw new Error(`intentosMaximos debe ser un entero >= 1 (recibido: ${intentosMaximos}).`);
  }
  const pasoRejilla = opciones.pasoRejilla ?? parametrosPorDefecto.pasoRejilla;
  if (!Number.isFinite(pasoRejilla) || pasoRejilla <= 0) {
    throw new Error(`pasoRejilla debe ser finito y > 0 (recibido: ${pasoRejilla}).`);
  }

  const ancho = limites.maxX - limites.minX;
  const fondo = limites.maxZ - limites.minZ;

  // 1. Muestreo por rechazo con el generador inyectado.
  for (let intento = 0; intento < intentosMaximos; intento++) {
    const x = limites.minX + valorAleatorio(opciones.aleatorio) * ancho;
    const z = limites.minZ + valorAleatorio(opciones.aleatorio) * fondo;
    if (opciones.esUbicacionValida(x, z)) {
      return { x, z };
    }
  }

  // 2. Respaldo determinista sobre rejilla (incluye los bordes).
  const recorrer = (x: number, z: number): PuntoXZ | null =>
    opciones.esUbicacionValida(x, z) ? { x, z } : null;
  const pasosX = Math.max(1, Math.ceil(ancho / pasoRejilla));
  const pasosZ = Math.max(1, Math.ceil(fondo / pasoRejilla));
  for (let iz = 0; iz <= pasosZ; iz++) {
    const z = limites.minZ + (fondo * iz) / pasosZ;
    for (let ix = 0; ix <= pasosX; ix++) {
      const x = limites.minX + (ancho * ix) / pasosX;
      const encontrado = recorrer(x, z);
      if (encontrado !== null) {
        return encontrado;
      }
    }
  }

  throw new Error(`No hay ninguna ubicación válida para el ${nombreObjeto} en el escenario.`);
}

/**
 * Instancia única de un objeto recogible durante una partida.
 *
 * Mantiene la ubicación sorteada fija hasta `reiniciarPartida`, que
 * vuelve a sortearla. `detectarRecogida` solo puede retirar el objeto
 * una vez; a partir de entonces `disponible` es false y las llamadas
 * posteriores devuelven null.
 */
export class ObjetoUnico {
  private readonly opcionesSorteo: OpcionesSorteoUbicacion;
  private readonly parametrosSorteo: ParametrosSorteo;
  private readonly nombreObjeto: string;
  private readonly radioRecogida: number;
  private ubicacionActual: PuntoXZ;
  private disponibleActual = true;
  private portadorActual: string | null = null;

  constructor(opciones: OpcionesObjetoUnico) {
    const radio = opciones.radioRecogida;
    if (!Number.isFinite(radio) || radio < 0) {
      throw new Error(`radioRecogida debe ser finito y >= 0 (recibido: ${radio}).`);
    }
    this.radioRecogida = radio;
    this.parametrosSorteo = opciones.parametrosSorteo;
    this.nombreObjeto = opciones.nombreObjeto;
    this.opcionesSorteo = {
      limites: opciones.limites,
      esUbicacionValida: opciones.esUbicacionValida,
      aleatorio: opciones.aleatorio,
      ...(opciones.intentosMaximos !== undefined
        ? { intentosMaximos: opciones.intentosMaximos }
        : {}),
      ...(opciones.pasoRejilla !== undefined ? { pasoRejilla: opciones.pasoRejilla } : {}),
    };
    this.ubicacionActual = sortearUbicacion(
      this.opcionesSorteo,
      this.parametrosSorteo,
      this.nombreObjeto,
    );
  }

  /** Ubicación fija del objeto durante la partida actual. */
  get ubicacion(): PuntoXZ {
    return { x: this.ubicacionActual.x, z: this.ubicacionActual.z };
  }

  /** true mientras sigue en el escenario y puede recogerse. */
  get disponible(): boolean {
    return this.disponibleActual;
  }

  /** Identificador de quien lo recogió, o null si sigue disponible. */
  get portador(): string | null {
    return this.portadorActual;
  }

  /** Radio horizontal de recogida actual, en metros. */
  get radio(): number {
    return this.radioRecogida;
  }

  /**
   * Comprueba si algún participante activo está dentro del radio de
   * recogida (distancia horizontal XZ). Si lo encuentra, el objeto deja
   * de estar disponible y queda asociado a ese participante.
   *
   * @param participantes Participantes activos con su posición XZ, en orden de prioridad.
   * @returns Identificador del primero que lo recoge, o null.
   */
  detectarRecogida(participantes: readonly ParticipantePosicion[]): string | null {
    if (!this.disponibleActual) {
      return null;
    }
    const primero = participantesDentroDelRadio(
      this.ubicacionActual,
      participantes,
      this.radioRecogida,
    )[0];
    if (primero === undefined) {
      return null;
    }
    this.disponibleActual = false;
    this.portadorActual = primero.id;
    return primero.id;
  }

  /**
   * Prepara el objeto para una nueva partida: vuelve a sortear la
   * ubicación y lo deja disponible y sin portador.
   *
   * @returns La nueva ubicación sorteada.
   */
  reiniciarPartida(): PuntoXZ {
    this.ubicacionActual = sortearUbicacion(
      this.opcionesSorteo,
      this.parametrosSorteo,
      this.nombreObjeto,
    );
    this.disponibleActual = true;
    this.portadorActual = null;
    return this.ubicacion;
  }
}
