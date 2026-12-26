import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Escenario } from '../mundo/escenario';
import { crearConsultaSuelo } from '../mundo/suelo';
import type { ConsultaSuelo } from '../mundo/suelo';
import { crearConsultaAlturaRio } from '../mundo/rio';
import type { ConsultaAlturaRio } from '../mundo/rio';
import { crearConsultaTransitable } from '../mundo/transitable';
import type { ConsultaTransitable } from '../mundo/transitable';
import type { LimitesXZ } from './salvavidas';

/*
 * Validación geométrica de ubicaciones para el salvavidas de Epic
 * Survival.
 *
 * Responde "¿es (x, z) un punto de TERRENO transitable, accesible y
 * fuera del río y del mar?" usando la geometría real del escenario
 * cargado:
 *
 * - TERRENO: debe existir superficie de terreno en el punto y en un
 *   pequeño entorno (`margenOrilla`), con la consulta `suelo`. Se exige
 *   que el terreno esté por encima del agua (`transitable`) y que ni el
 *   punto ni su entorno caigan sobre la proyección del río (`alturaRio`
 *   null): así queda fuera del río, del mar y de la cubierta del puente.
 * - ACCESIBLE: debe haber holgura horizontal (`margenObstaculo`) frente
 *   a los obstáculos colisionables del escenario. Se extraen sus
 *   triángulos en XZ (troncos de árboles, rocas obstáculo y piezas del
 *   puente) y se indexan en una rejilla espacial para consultar rápido
 *   la distancia del punto a cada triángulo. No se usan las copas de los
 *   árboles: no bloquean al personaje (misma distinción que
 *   src/fisica/mundo.ts).
 * - LÍMITES: el rectángulo XZ que ocupan las mallas de terreno acota el
 *   muestreo aleatorio; fuera de él no se sortea.
 *
 * La consulta es pura respecto al estado del juego (solo lee la
 * geometría) y puede construirse con consultas ya creadas en main.ts
 * para no duplicar índices espaciales.
 */

/** Resultado del validador geométrico de ubicaciones del salvavidas. */
export interface ValidadorUbicacionSalvavidas {
  /** Rectángulo XZ de las mallas de terreno. */
  readonly limites: LimitesXZ;
  /** true si (x, z) es una ubicación válida para el salvavidas. */
  readonly esValida: (x: number, z: number) => boolean;
  /** Altura del terreno en (x, z), o 0 si no hubiera superficie. */
  readonly altura: (x: number, z: number) => number;
}

/** Ajustes opcionales del validador; los ausentes salen de CONFIG. */
export interface OpcionesValidadorUbicacion {
  /** Consulta de transitabilidad ya creada (se crea si falta). */
  readonly transitable?: ConsultaTransitable;
  /** Consulta de altura del río ya creada (se crea si falta). */
  readonly alturaRio?: ConsultaAlturaRio;
  /** Consulta de superficie pisable ya creada (se crea si falta). */
  readonly suelo?: ConsultaSuelo;
  /** Holgura mínima frente a obstáculos, en m. */
  readonly margenObstaculo?: number;
  /** Margen de tierra alrededor del punto, en m. */
  readonly margenOrilla?: number;
}

/** Triángulo de obstáculo proyectado en el plano XZ (coordenadas del mundo). */
interface TrianguloXZ {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly cx: number;
  readonly cz: number;
}

/** Lado de la celda del índice espacial XZ de obstáculos, en m. */
const TAMANO_CELDA = 2;
/** Clave entera única de una celda (ix, iz). */
const DESPLAZAMIENTO_CELDA = 32768;
function claveCelda(ix: number, iz: number): number {
  return (ix + DESPLAZAMIENTO_CELDA) * 65536 + (iz + DESPLAZAMIENTO_CELDA);
}

/** Materiales asignados a una malla. */
function materialesDe(malla: THREE.Mesh): THREE.Material[] {
  return Array.isArray(malla.material) ? malla.material : [malla.material];
}

/**
 * Misma distinción que el mundo físico: la parte que bloquea de un árbol
 * es su primitiva de material `tronco` (las copas no chocan).
 */
function esPrimitivaTronco(malla: THREE.Mesh): boolean {
  return materialesDe(malla).some((material) => material.name === 'tronco');
}

/** Recopila los triángulos XZ de un conjunto de mallas. */
function extraerTriangulosXZ(
  mallas: readonly THREE.Mesh[],
  triangulos: TrianguloXZ[],
): void {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (const malla of mallas) {
    const posicion = malla.geometry.getAttribute('position');
    if (posicion === undefined) {
      continue;
    }
    const indice = malla.geometry.index;
    const cuenta = indice !== null ? indice.count : posicion.count;
    const copiar = (i: number, destino: THREE.Vector3): void => {
      destino.fromBufferAttribute(posicion, i).applyMatrix4(malla.matrixWorld);
    };

    for (let i = 0; i + 2 < cuenta; i += 3) {
      const ia = indice !== null ? indice.getX(i) : i;
      const ib = indice !== null ? indice.getX(i + 1) : i + 1;
      const ic = indice !== null ? indice.getX(i + 2) : i + 2;
      copiar(ia, a);
      copiar(ib, b);
      copiar(ic, c);
      triangulos.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        cx: c.x,
        cz: c.z,
      });
    }
  }
}

/** Distancia mínima en XZ de un punto a un segmento. */
function distanciaPuntoSegmento(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const longitud2 = dx * dx + dz * dz;
  if (longitud2 < 1e-12) {
    return Math.hypot(px - ax, pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / longitud2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** Distancia mínima en XZ de un punto a un triángulo (0 si está dentro). */
function distanciaPuntoTriangulo(px: number, pz: number, t: TrianguloXZ): number {
  // Dentro del triángulo (proyección XZ): distancia 0.
  const den = (t.bz - t.cz) * (t.ax - t.cx) + (t.cx - t.bx) * (t.az - t.cz);
  if (Math.abs(den) >= 1e-12) {
    const u = ((t.bz - t.cz) * (px - t.cx) + (t.cx - t.bx) * (pz - t.cz)) / den;
    const v = ((t.cz - t.az) * (px - t.cx) + (t.ax - t.cx) * (pz - t.cz)) / den;
    const w = 1 - u - v;
    if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) {
      return 0;
    }
  }
  return Math.min(
    distanciaPuntoSegmento(px, pz, t.ax, t.az, t.bx, t.bz),
    distanciaPuntoSegmento(px, pz, t.bx, t.bz, t.cx, t.cz),
    distanciaPuntoSegmento(px, pz, t.cx, t.cz, t.ax, t.az),
  );
}

/** Índice espacial XZ de triángulos de obstáculo. */
interface IndiceObstaculos {
  readonly triangulos: readonly TrianguloXZ[];
  readonly celdas: ReadonlyMap<number, readonly number[]>;
  readonly grandes: readonly number[];
}

/** Crea el índice espacial XZ de los triángulos de obstáculo. */
function crearIndiceObstaculos(triangulos: readonly TrianguloXZ[]): IndiceObstaculos {
  const celdas = new Map<number, number[]>();
  const grandes: number[] = [];
  for (let i = 0; i < triangulos.length; i++) {
    const t = triangulos[i];
    if (t === undefined) {
      continue;
    }
    const minX = Math.min(t.ax, t.bx, t.cx);
    const maxX = Math.max(t.ax, t.bx, t.cx);
    const minZ = Math.min(t.az, t.bz, t.cz);
    const maxZ = Math.max(t.az, t.bz, t.cz);
    const ix0 = Math.floor(minX / TAMANO_CELDA);
    const ix1 = Math.floor(maxX / TAMANO_CELDA);
    const iz0 = Math.floor(minZ / TAMANO_CELDA);
    const iz1 = Math.floor(maxZ / TAMANO_CELDA);
    if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > 256) {
      grandes.push(i);
      continue;
    }
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const clave = claveCelda(ix, iz);
        let lista = celdas.get(clave);
        if (lista === undefined) {
          lista = [];
          celdas.set(clave, lista);
        }
        lista.push(i);
      }
    }
  }
  return { triangulos, celdas, grandes };
}

/** Comprueba si (x, z) está a menos de `margen` de algún obstáculo. */
function tocaObstaculo(
  indice: IndiceObstaculos,
  x: number,
  z: number,
  margen: number,
): boolean {
  if (indice.triangulos.length === 0) {
    return false;
  }
  const ix = Math.floor(x / TAMANO_CELDA);
  const iz = Math.floor(z / TAMANO_CELDA);
  const radioCeldas = Math.ceil(margen / TAMANO_CELDA);
  const vistos = new Set<number>();

  const comprobar = (id: number): boolean => {
    if (vistos.has(id)) {
      return false;
    }
    vistos.add(id);
    const t = indice.triangulos[id];
    return t !== undefined && distanciaPuntoTriangulo(x, z, t) <= margen;
  };

  for (let dx = -radioCeldas; dx <= radioCeldas; dx++) {
    for (let dz = -radioCeldas; dz <= radioCeldas; dz++) {
      const lista = indice.celdas.get(claveCelda(ix + dx, iz + dz));
      if (lista === undefined) {
        continue;
      }
      for (const id of lista) {
        if (comprobar(id)) {
          return true;
        }
      }
    }
  }
  for (const id of indice.grandes) {
    if (comprobar(id)) {
      return true;
    }
  }
  return false;
}

/**
 * Crea el validador de ubicaciones del salvavidas para un escenario.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @param opciones Consultas reutilizables y márgenes opcionales.
 * @returns Límites, predicado de validez y altura del terreno.
 * @throws Si el escenario no tiene mallas de terreno con geometría.
 */
export function crearValidadorUbicacionSalvavidas(
  escenario: Escenario,
  opciones: OpcionesValidadorUbicacion = {},
): ValidadorUbicacionSalvavidas {
  const margenObstaculo =
    opciones.margenObstaculo ?? CONFIG.objetos.salvavidas.margenObstaculo;
  const margenOrilla = opciones.margenOrilla ?? CONFIG.objetos.salvavidas.margenOrilla;
  if (!Number.isFinite(margenObstaculo) || margenObstaculo < 0) {
    throw new Error(`margenObstaculo debe ser finito y >= 0 (recibido: ${margenObstaculo}).`);
  }
  if (!Number.isFinite(margenOrilla) || margenOrilla < 0) {
    throw new Error(`margenOrilla debe ser finito y >= 0 (recibido: ${margenOrilla}).`);
  }

  escenario.modelo.updateMatrixWorld(true);

  const transitable = opciones.transitable ?? crearConsultaTransitable(escenario);
  const alturaRio = opciones.alturaRio ?? crearConsultaAlturaRio(escenario);
  const suelo = opciones.suelo ?? crearConsultaSuelo(escenario);

  // --- Límites XZ a partir de las mallas de terreno ---
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let mallasTerreno = 0;
  const caja = new THREE.Box3();
  for (const elemento of escenario.porTipo('terreno')) {
    elemento.objeto.traverse((hijo) => {
      if (!(hijo instanceof THREE.Mesh)) {
        return;
      }
      caja.setFromObject(hijo);
      if (caja.isEmpty()) {
        return;
      }
      mallasTerreno++;
      minX = Math.min(minX, caja.min.x);
      maxX = Math.max(maxX, caja.max.x);
      minZ = Math.min(minZ, caja.min.z);
      maxZ = Math.max(maxZ, caja.max.z);
    });
  }
  if (mallasTerreno === 0) {
    throw new Error('El escenario no tiene mallas de terreno para acotar el salvavidas.');
  }
  const limites: LimitesXZ = { minX, maxX, minZ, maxZ };

  // --- Triángulos XZ de obstáculos colisionables ---
  const triangulosObstaculo: TrianguloXZ[] = [];
  for (const elemento of escenario.colisionables) {
    if (elemento.tipo === 'terreno') {
      continue;
    }
    const mallas: THREE.Mesh[] = [];
    elemento.objeto.traverse((hijo) => {
      if (hijo instanceof THREE.Mesh) {
        mallas.push(hijo);
      }
    });

    if (elemento.tipo === 'arbol' || elemento.tipo === 'arbol_caidible') {
      const troncos = mallas.filter(esPrimitivaTronco);
      extraerTriangulosXZ(troncos.length > 0 ? troncos : mallas, triangulosObstaculo);
    } else {
      // Rocas obstáculo y piezas del puente: toda su geometría bloquea.
      extraerTriangulosXZ(mallas, triangulosObstaculo);
    }
  }
  const indiceObstaculos = crearIndiceObstaculos(triangulosObstaculo);

  // --- Puntos del entorno que también deben ser tierra fuera de agua ---
  const puntosEntorno: Array<readonly [number, number]> = [[0, 0]];
  for (let i = 0; i < 8; i++) {
    const angulo = (Math.PI * 2 * i) / 8;
    puntosEntorno.push([
      Math.cos(angulo) * margenOrilla,
      Math.sin(angulo) * margenOrilla,
    ]);
  }

  const esValida = (x: number, z: number): boolean => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      return false;
    }
    if (x < minX || x > maxX || z < minZ || z > maxZ) {
      return false;
    }
    for (const [dx, dz] of puntosEntorno) {
      const px = x + dx;
      const pz = z + dz;
      if (alturaRio(px, pz) !== null) {
        return false;
      }
      if (!transitable(px, pz)) {
        return false;
      }
    }
    // Debe existir terreno (no vale solo la cubierta del puente).
    if (suelo(x, z, 0) === null) {
      return false;
    }
    if (tocaObstaculo(indiceObstaculos, x, z, margenObstaculo)) {
      return false;
    }
    return true;
  };

  const altura = (x: number, z: number): number => suelo(x, z, 0) ?? 0;

  return { limites, esValida, altura };
}
