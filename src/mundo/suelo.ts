import * as THREE from 'three';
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
 * - PUENTES: las 5 piezas tipo 'puente' (3 tramos + 2 apoyos, 240
 *   triángulos), con las reglas de sondas y umbral explicadas más
 *   abajo.
 *
 * El AGUA queda fuera de las dos: el personaje vadea el río apoyado
 * en su lecho, no sobre la superficie. No hay colisiones todavía:
 * las barandillas no bloquean al personaje, solo se evita que su
 * altura (2,93 m) determine la superficie pisable.
 *
 * --- Por qué 9 sondas en el puente ---
 *
 * La cubierta es plana a 2,23 m, pero su malla tiene dos
 * particularidades que UN SOLO rayo no resuelve (medido en el GLB):
 *
 * - Huecos entre tablones: bandas de 0,19 m cada ~1,05 m que
 *   atraviesan la cubierta; un rayo central caería al río en ~1 de
 *   cada 6 puntos y el personaje se hundiría al cruzar.
 * - Barandillas: en los bordes (±1,14 m) el primer golpe es su
 *   cima, 0,70 m por encima del tablón.
 *
 * Por eso la consulta del puente lanza 9 SONDAS (centro + 4 axiales
 * + 4 diagonales, a 0,25 m) y se queda con el MENOR golpe:
 *
 * - La separación axial mínima entre sondas es 0,354 m > hueco de
 *   0,19 m con cualquier orientación del puente ⇒ siempre hay una
 *   sonda sobre un tablón (los apoyos rematan a la altura de la
 *   cubierta, así que también sirven).
 * - El mínimo descarta las barandillas (2,93) cuando otra sonda
 *   toca el tablón (2,23): la altura transitable es SIEMPRE la de
 *   la cubierta, también en extremos, apoyos y bordes.
 *
 * --- Umbral de subida ---
 *
 * El tablero solo se pisa si su altura no supera `yActual + 0,75 m`.
 * Medido en el escenario: los escalones reales desde las orillas son
 * 0,36 y 0,46 m (se sube) y el lecho del río está 2,55 m por
 * debajo (no se sube: se vadea por debajo). Con la cubierta
 * accesible se elige la mayor altura entre terreno y puente; sin
 * ella manda solo el terreno.
 *
 * --- Detalles de implementación ---
 *
 * - Raycaster y vectores reutilizables: la consulta corre en cada
 *   paso de lógica (1/60 s); three solo asigna sus propios arreglos
 *   de intersección (minúsculos). Las sondas del puente barren 240
 *   triángulos con descarte previo de caja: despreciable.
 * - `updateMatrixWorld(true)` UNA vez al crear la consulta: la
 *   primera consulta puede llegar antes del primer render, y
 *   Raycaster lee `matrixWorld`.
 * - `null` cuando no hay superficie debajo (p. ej. fuera del mundo):
 *   el llamador conserva su altura (con gravedad futura, caería).
 *
 * El tipo `ConsultaSuelo` es el contrato que consumen el controlador
 * de movimiento (pegar a la superficie en el paso 4) y la colocación
 * inicial de main.ts; más adelante lo usará el sistema de físicas
 * (gravedad y salto): la misma función alimenta los tres.
 */

/** Altura de la que se lanza el rayo: por encima del punto más alto del terreno (15,56 m). */
const ORIGEN_RAYO = 500;

/** Longitud del rayo: alcanza hasta y = −500, muy por debajo del suelo (mínimo −4,5 m). */
const LONGITUD_RAYO = 1000;

/**
 * Desplazamientos (dx, dz) de las 9 sondas del puente: centro, 4
 * axiales y 4 diagonales, a 0,25 m. La separación entre la pareja
 * axial en X y la en Z es ≥ 0,354 m en cualquier orientación, mayor
 * que el hueco de 0,19 m entre tablones.
 */
const SONDAS_PUENTE: readonly (readonly [number, number])[] = [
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
 * Subida máxima al tablero en metros: la cubierta se pisa si no
 * supera `yActual + 0,75`. Medido: escalones de orilla 0,36/0,46 m;
 * lecho del río a 2,55 m por debajo.
 */
const UMBRAL_SUBIDA = 0.75;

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
  rayo.far = LONGITUD_RAYO;
  const origen = new THREE.Vector3();
  const haciaAbajo = new THREE.Vector3(0, -1, 0);

  /** Altura del primer golpe desde arriba contra `mallas`, o `null`. */
  const alturaEn = (mallas: THREE.Mesh[], x: number, z: number): number | null => {
    origen.set(x, ORIGEN_RAYO, z);
    rayo.set(origen, haciaAbajo);
    const golpe = rayo.intersectObjects(mallas, false)[0];
    // Sin intersección (no hay nada de ese tipo debajo) → null.
    return golpe === undefined ? null : golpe.point.y;
  };

  /** Cubierta bajo (x, z): el MENOR golpe de las 9 sondas, o `null`. */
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
    // Sin tablero debajo, o por encima del umbral (p. ej. desde el
    // lecho del río): solo manda el terreno.
    if (yPuente === null || yPuente > yActual + UMBRAL_SUBIDA) {
      return yTerreno;
    }
    // Tablero accesible: la mayor altura entre terreno y puente.
    return yTerreno !== null && yTerreno > yPuente ? yTerreno : yPuente;
  };
}
