/*
 * Detección de contactos por proximidad horizontal (XZ) compartida por
 * los objetos únicos y los cofres de Epic Survival.
 *
 * Es lógica pura: no conoce Three.js, Rapier ni el DOM. Centraliza el
 * cálculo de distancia horizontal, qué participantes están dentro de un
 * radio y qué contactos son nuevos respecto al paso anterior (flancos de
 * entrada). Así `ObjetoUnico` y `Cofre` no duplican la misma mecánica.
 */

/** Punto horizontal del escenario (coordenadas X/Z). */
export interface PuntoXZ {
  readonly x: number;
  readonly z: number;
}

/** Posición horizontal de un participante para detectar contactos. */
export interface ParticipantePosicion {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

/** Distancia horizontal XZ entre dos puntos, en metros. */
export function distanciaHorizontal(
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  return Math.hypot(bx - ax, bz - az);
}

/**
 * Devuelve los participantes cuyo punto (x, z) está a distancia horizontal
 * menor o igual que `radio` respecto a `ubicacion`, conservando el orden
 * de la lista recibida.
 */
export function participantesDentroDelRadio(
  ubicacion: PuntoXZ,
  participantes: readonly ParticipantePosicion[],
  radio: number,
): ParticipantePosicion[] {
  return participantes.filter(
    (participante) =>
      distanciaHorizontal(ubicacion.x, ubicacion.z, participante.x, participante.z) <=
      radio,
  );
}

/**
 * Contactos nuevos de este paso: participantes que están dentro ahora y
 * no lo estaban en el paso anterior. Un participante que permanece dentro
 * no vuelve a generar contacto hasta salir y entrar de nuevo.
 */
export function contactosNuevos(
  participantesDentro: readonly ParticipantePosicion[],
  idsDentroAnterior: ReadonlySet<string>,
): ParticipantePosicion[] {
  return participantesDentro.filter((participante) => !idsDentroAnterior.has(participante.id));
}
