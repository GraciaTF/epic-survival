/*
 * Tipos compartidos de los peligros de Epic Survival (docs/diseno.md §3.5).
 *
 * Igual que el resto de lógica pura del juego, estos tipos no dependen de
 * Three.js, Rapier ni del DOM. El director, los peligros concretos, los
 * adaptadores geométricos y las vistas trabajan sobre estas estructuras de
 * datos sencillas.
 */

/** Peligros del mínimo jugable del mapa Jungla. */
export type TipoPeligro = 'terremoto' | 'tsunami' | 'serpiente';

/** Punto horizontal (plano X/Z) del mundo. */
export interface PuntoXZ {
  readonly x: number;
  readonly z: number;
}

/** Punto del mundo con altura (pies de un participante o centro de un aviso). */
export interface Punto3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Participante activo con la posición de sus PIES en el mundo. */
export interface ParticipantePeligro extends Punto3D {
  readonly id: string;
}

/** Árbol caíble del escenario con su base y su altura reales. */
export interface ArbolCaidiblePeligro {
  /** Identificador estable (nombre del objeto en el GLB). */
  readonly id: string;
  /** Coordenada X de la base del tronco. */
  readonly x: number;
  /** Altura de la base del tronco sobre el nivel del mundo, en m. */
  readonly y: number;
  /** Coordenada Z de la base del tronco. */
  readonly z: number;
  /** Altura total del árbol sobre su base, en m (radio de caída). */
  readonly altura: number;
}

/** Isla medida sobre la geometría real: centro y radio de tierra emergida. */
export interface IslaPeligro {
  readonly centro: PuntoXZ;
  /** Radio máximo horizontal desde el centro hasta tierra por encima del mar. */
  readonly radio: number;
}
