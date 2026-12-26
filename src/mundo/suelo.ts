import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Escenario, TipoElemento } from './escenario';

/*
 * Consulta de la superficie pisable en Epic Survival (sesión 5-6).
 *
 * La función responde "¿a qué altura puedo pisar en (x, z)?"
 * consultando solo dos tipos de elemento:
 *
 * - TERRENO: un rayo vertical contra sus 4 mallas (24.200
 *   triángulos); la primera intersección desde arriba es la
 *   superficie visible. En el origen el suelo está a 0,768 m y a
 *   pocos metros varía (pendientes de 4°-9°).
 * - PUENTES: las 7 piezas tipo 'puente' (3 tramos + 2 apoyos + 2
 *   rampas, 348 triángulos), con las reglas de sondas y umbral
 *   explicadas más abajo.
 *
 * El AGUA queda fuera de las dos: el personaje vadea el río apoyado
 * en su lecho, no sobre la superficie. Las colisiones ya las resuelve
 * el mundo físico (src/fisica/mundo.ts): aquí solo se evita que la
 * altura de las barandillas (2,93 m) determine la superficie pisable.
 *
 * --- Por qué 9 sondas en el puente ---
 *
 * La cubierta es plana a 2,23 m y lleva un piso continuo 3 cm por
 * debajo (2,20 m) que cierra los huecos entre tablones; las rampas
 * bajan desde el borde de la cubierta hasta el terreno real (pendientes
 * máximas de ~10° y ~14°). Aun así quedan dos cosas que un solo rayo
 * no resuelve (medido en el GLB):
 *
 * - Barandillas: en los bordes (±1,14 m) el primer golpe es su cima,
 *   0,70 m por encima del tablero.
 * - Juntas y rampas: sobre el piso continuo el golpe es 2,20 m (3 cm
 *   bajo los tablones) y en las rampas la altura varía con el avance;
 *   una sola sonda podría caer en una barandilla o en el borde de una
 *   junta.
 *
 * Por eso la consulta del puente lanza 9 SONDAS (centro + 4 axiales
 * + 4 diagonales, a 0,25 m) y se queda con el MENOR golpe:
 *
 * - El mínimo descarta las barandillas (2,93) cuando otra sonda toca
 *   la superficie de paso (2,20–2,23 en cubierta, rampa inclinada en
 *   los accesos): la altura transitable es SIEMPRE la de paso, también
 *   en extremos, apoyos, juntas y bordes.
 *
 * --- Umbral de subida ---
 *
 * La superficie del puente solo se pisa si su altura no supera
 * `yActual + 0,75 m`. Las rampas de acceso ya conectan las orillas con
 * la cubierta sin escalón; el umbral sigue evitando que desde el lecho
 * del río (2,55 m por debajo) se pise la cubierta (2,23 m). Con la
 * superficie accesible se elige la mayor altura entre terreno y puente;
 * sin ella manda solo el terreno.
 *
 * --- Detalles de implementación ---
 *
 * - Raycaster y vectores reutilizables: la consulta corre en cada
 *   paso de lógica (1/60 s); three solo asigna sus propios arreglos
 *   de intersección (minúsculos). Las sondas del puente barren 348
 *   triángulos con descarte previo de caja: despreciable.
 * - `updateMatrixWorld(true)` UNA vez al crear la consulta: la
 *   primera consulta puede llegar antes del primer render, y
 *   Raycaster lee `matrixWorld`.
 * - `null` cuando no hay superficie debajo (p. ej. fuera del mundo):
 *   el llamador conserva su altura (con gravedad futura, caería).
 *
 * El tipo `ConsultaSuelo` es el contrato que consume la colocación
 * inicial de main.ts (el controlador de movimiento ya no lo usa: la
 * altura en cada paso la resuelve el controlador físico del
 * personaje, src/jugador/control.ts); más adelante lo usará el
 * sistema de caídas (gravedad y salto).
 */

/**
 * Desplazamientos (dx, dz) de las 9 sondas del puente: centro, 4
 * axiales y 4 diagonales, a 0,25 m. La distribución cubre el ancho
 * útil y permite descartar las barandillas laterales al quedarse con
 * el menor golpe.
 */
export const SONDAS_PUENTE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.25, 0],
  [-0.25, 0],
  [0, 0.25],
  [0, -0.25],
  [0.25, 0.25],
  [0.25, -0.25],
  [-0.25, 0.25],
  [-0.25, -0.25],
];

/**
 * Altura de la superficie pisable en unas coordenadas X/Z del mundo.
 *
 * @param x Coordenada X.
 * @param z Coordenada Z.
 * @param yActual Altura a la que está quien consulta, antes de
 *                decidir (con ella se valida el umbral de subida a
 *                un tablero de puente).
 * @returns Altura (y) de la superficie pisable, o `null` si no hay
 *          ninguna debajo de ese punto.
 */
export type ConsultaSuelo = (x: number, z: number, yActual: number) => number | null;

/** Recopila las mallas de un tipo de elemento (una sola vez). */
function recolectarMallas(escenario: Escenario, tipo: TipoElemento): THREE.Mesh[] {
  const mallas: THREE.Mesh[] = [];
  for (const elemento of escenario.porTipo(tipo)) {
    elemento.objeto.traverse((hijo) => {
      if (hijo instanceof THREE.Mesh) {
        mallas.push(hijo);
      }
    });
  }
  return mallas;
}

/**
 * Crea la consulta de superficie pisable para un escenario cargado.
 *
 * Recopila las mallas de terreno y de puente una sola vez y devuelve
 * la función que, para cada par X/Z y altura actual, resuelve la
 * superficie (ver la cabecera de este archivo para el porqué).
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 */
export function crearConsultaSuelo(escenario: Escenario): ConsultaSuelo {
  // --- Mallas consultables (una vez): terreno y puentes, sin agua ---
  const mallasTerreno = recolectarMallas(escenario, 'terreno');
  const mallasPuente = recolectarMallas(escenario, 'puente');

  // Antes de la primera consulta: Raycaster usa matrixWorld y todavía
  // no ha habido ningún render que lo actualice.
  escenario.modelo.updateMatrixWorld(true);

  // --- Estado reutilizable (rayo y vectores compartidos por consulta) ---
  const rayo = new THREE.Raycaster();
  // Límites del rayo: desde el origen (y = 500) hasta y = −500.
  rayo.near = 0;
  rayo.far = CONFIG.suelo.longitudRayo;
  const origen = new THREE.Vector3();
  const haciaAbajo = new THREE.Vector3(0, -1, 0);

  /** Altura del primer golpe desde arriba contra `mallas`, o `null`. */
  const alturaEn = (mallas: THREE.Mesh[], x: number, z: number): number | null => {
    origen.set(x, CONFIG.suelo.origenRayo, z);
    rayo.set(origen, haciaAbajo);
    const golpe = rayo.intersectObjects(mallas, false)[0];
    // Sin intersección (no hay nada de ese tipo debajo) → null.
    return golpe === undefined ? null : golpe.point.y;
  };

  /** Superficie del puente bajo (x, z): el MENOR golpe de las 9 sondas, o `null`. */
  const alturaPuente = (x: number, z: number): number | null => {
    let menor: number | null = null;
    for (const [dx, dz] of SONDAS_PUENTE) {
      const y = alturaEn(mallasPuente, x + dx, z + dz);
      if (y !== null && (menor === null || y < menor)) {
        menor = y;
      }
    }
    return menor;
  };

  return (x: number, z: number, yActual: number): number | null => {
    const yTerreno = alturaEn(mallasTerreno, x, z);
    const yPuente = alturaPuente(x, z);
    // Sin superficie de puente debajo, o por encima del umbral (p. ej.
    // desde el lecho del río): solo manda el terreno.
    if (yPuente === null || yPuente > yActual + CONFIG.suelo.umbralSubida) {
      return yTerreno;
    }
    // Tablero accesible: la mayor altura entre terreno y puente.
    return yTerreno !== null && yTerreno > yPuente ? yTerreno : yPuente;
  };
}
