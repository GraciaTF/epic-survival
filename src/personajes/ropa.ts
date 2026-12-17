import * as THREE from 'three';
import type { Genero } from './carga';

/*
 * Indumentaria común derivada del cuerpo (sesión 3, ajustes).
 *
 * En personajes/ NO hay prendas (solo cuerpos, pelo y animaciones), así
 * que la ropa se genera a partir de la propia malla del cuerpo, que ya
 * trae los pesos de skinning (JOINTS_0 / WEIGHTS_0, ~7.300 vértices):
 *
 *   1. Cada vértice se clasifica por su hueso DOMINANTE (el de mayor
 *      peso en WEIGHTS_0):
 *        - pantalón: pelvis, thigh_*, calf_* (pies descubiertos).
 *        - camiseta: spine_01..03, clavicle_*, upperarm_* (manga corta;
 *          cuello, antebrazos y manos descubiertos).
 *        - chaleco: spine_02..03 + clavicle_* (por encima de la camiseta).
 *   2. Cada triángulo se asigna a una sola capa por mayoría de vértices.
 *      Reglas que garantizan la ausencia de agujeros:
 *        - un triángulo cuyos 3 vértices están en la región siempre se
 *          incluye (no puede haber huecos INTERIORES);
 *        - un triángulo que toca al menos un vértice de prenda nunca se
 *          descarta (se desempata: camiseta > pantalón), de modo que las
 *          capas vecinas comparten exactamente sus vértices de frontera:
 *          la costura cierra sin fisuras en cualquier pose;
 *        - cada triángulo va a UNA sola capa: sin solapes ni z-fighting
 *          entre pantalón y camiseta (el chaleco sí solapa a propósito,
 *          con un desplazamiento mayor).
 *   3. Los vértices se desplazan 2 cm a lo largo de su normal de reposo
 *      para que la ropa "abrigue" el cuerpo sin z-fighting; el chaleco,
 *      2,6 cm, queda por encima de la camiseta.
 *   4. Se copian position/normal/uv/skinIndex/skinWeight TAL CUAL: la
 *      ropa se deforma idéntica al cuerpo, así que se adapta sola a los
 *      dos esqueletos (65 huesos) y a las 4 animaciones y sus fundidos
 *      sin ningún retargeting adicional. En personaje.ts la malla se
 *      enlaza al esqueleto clonado con matriz identidad, igual que los
 *      peinados y igual que GLTFLoader.
 *
 * Las geometrías se cachean por género: se construyen una sola vez y se
 * comparten entre todas las instancias (son de solo lectura).
 */

/** Prendas de la indumentaria común. */
export type Prenda = 'pantalon' | 'camiseta' | 'chaleco';

/** Las tres prendas, en orden de capa (la última va por encima). */
export const PRENDAS: readonly Prenda[] = ['pantalon', 'camiseta', 'chaleco'];

/** Color compartido del pantalón (vaquero oscuro) para los 8 personajes. */
export const COLOR_PANTALON = '#34495e';

/** Color compartido del chaleco (cuero) para los 8 personajes. */
export const COLOR_CHALECO = '#5d4037';

/** Desplazamiento de pantalón y camiseta respecto al cuerpo, en metros. */
const DESPLAZAMIENTO = 0.02;

/** Desplazamiento del chaleco: 6 mm por encima de la camiseta. */
const DESPLAZAMIENTO_CHALECO = 0.026;

/** Geometrías de las 3 prendas de un género. */
export interface GeometriasPrendas {
  pantalon: THREE.BufferGeometry;
  camiseta: THREE.BufferGeometry;
  chaleco: THREE.BufferGeometry;
}

/** Devuelve la prenda a la que pertenece un hueso (null = piel descubierta). */
function prendaDelHueso(nombre: string): Prenda | null {
  if (nombre === 'pelvis' || nombre.startsWith('thigh_') || nombre.startsWith('calf_')) {
    return 'pantalon';
  }
  if (
    /^spine_0[1-3]$/.test(nombre) ||
    nombre.startsWith('clavicle_') ||
    nombre.startsWith('upperarm_')
  ) {
    return 'camiseta';
  }
  return null;
}

/** Zona del chaleco: torso superior y hombros (siempre dentro de la camiseta). */
function esZonaChaleco(nombre: string): boolean {
  return /^spine_0[2-3]$/.test(nombre) || nombre.startsWith('clavicle_');
}

/**
 * Malla skinned más grande bajo la raíz: el cuerpo. (La primera que se
 * encuentra es Eyebrows, que solo tiene vértices de cabeza y no sirve
 * para derivar la ropa.)
 */
function mallaCuerpo(raiz: THREE.Object3D): THREE.SkinnedMesh | null {
  let mejor: THREE.SkinnedMesh | null = null;
  let maxVertices = -1;
  raiz.traverse((objeto) => {
    if (objeto instanceof THREE.SkinnedMesh) {
      const vertices = objeto.geometry.getAttribute('position')?.count ?? 0;
      if (vertices > maxVertices) {
        maxVertices = vertices;
        mejor = objeto;
      }
    }
  });
  return mejor;
}

/** Extrae las 3 prendas de la geometría skinned de un cuerpo. */
function extraerPrendas(malla: THREE.SkinnedMesh): GeometriasPrendas {
  const geometria = malla.geometry;
  const posicion = geometria.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normal = geometria.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uv = geometria.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const skinIndex = geometria.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWeight = geometria.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (posicion === undefined || normal === undefined || skinIndex === undefined || skinWeight === undefined) {
    throw new Error('El cuerpo no tiene los atributos position/normal/skin necesarios.');
  }

  // --- 1. Clasificación por vértice (hueso dominante) ---
  const prendaPorVertice: (Prenda | null)[] = new Array(posicion.count);
  const chalecoPorVertice: boolean[] = new Array(posicion.count);
  const huesos = malla.skeleton.bones;
  for (let i = 0; i < posicion.count; i++) {
    // Argmax de pesos (la normalización no altera el orden).
    let mejor = 0;
    let pesoMejor = -1;
    for (let k = 0; k < 4; k++) {
      const peso = skinWeight.getComponent(i, k);
      if (peso > pesoMejor) {
        pesoMejor = peso;
        mejor = k;
      }
    }
    const hueso = huesos[Math.round(skinIndex.getComponent(i, mejor))];
    const nombre = hueso?.name ?? '';
    prendaPorVertice[i] = prendaDelHueso(nombre);
    chalecoPorVertice[i] = esZonaChaleco(nombre);
  }

  // --- 2. Asignación de triángulos por mayoría (sin agujeros) ---
  const listas: Record<Prenda, number[]> = { pantalon: [], camiseta: [], chaleco: [] };
  const indice = geometria.index;
  const totalTriangulos = (indice?.count ?? posicion.count) / 3;
  const verticeDe = (tri: number, lado: number): number =>
    indice !== null ? indice.getX(tri * 3 + lado) : tri * 3 + lado;

  for (let t = 0; t < totalTriangulos; t++) {
    const a = verticeDe(t, 0);
    const b = verticeDe(t, 1);
    const c = verticeDe(t, 2);

    const pa = prendaPorVertice[a];
    const pb = prendaPorVertice[b];
    const pc = prendaPorVertice[c];
    const cuentaPantalon = (pa === 'pantalon' ? 1 : 0) + (pb === 'pantalon' ? 1 : 0) + (pc === 'pantalon' ? 1 : 0);
    const cuentaCamiseta = (pa === 'camiseta' ? 1 : 0) + (pb === 'camiseta' ? 1 : 0) + (pc === 'camiseta' ? 1 : 0);

    if (cuentaPantalon >= 2) {
      listas.pantalon.push(a, b, c);
    } else if (cuentaCamiseta >= 2) {
      listas.camiseta.push(a, b, c);
    } else if (cuentaPantalon + cuentaCamiseta > 0) {
      // Frontera de 1 vértice: nunca se descarta (evita fisuras entre capas).
      listas[cuentaCamiseta >= cuentaPantalon ? 'camiseta' : 'pantalon'].push(a, b, c);
    }

    // El chaleco es una capa independiente por encima de la camiseta.
    const cuentaChaleco =
      (chalecoPorVertice[a] ? 1 : 0) + (chalecoPorVertice[b] ? 1 : 0) + (chalecoPorVertice[c] ? 1 : 0);
    if (cuentaChaleco >= 2) {
      listas.chaleco.push(a, b, c);
    }
  }

  // --- 3. Construcción de la geometría de cada prenda ---
  const desplazamiento: Record<Prenda, number> = {
    pantalon: DESPLAZAMIENTO,
    camiseta: DESPLAZAMIENTO,
    chaleco: DESPLAZAMIENTO_CHALECO,
  };
  return {
    pantalon: construirGeometria(listas.pantalon, posicion, normal, uv, skinIndex, skinWeight, desplazamiento.pantalon),
    camiseta: construirGeometria(listas.camiseta, posicion, normal, uv, skinIndex, skinWeight, desplazamiento.camiseta),
    chaleco: construirGeometria(listas.chaleco, posicion, normal, uv, skinIndex, skinWeight, desplazamiento.chaleco),
  };
}

/** Copia los atributos de los vértices indicados, desplazados por la normal. */
function construirGeometria(
  indices: number[],
  posicion: THREE.BufferAttribute,
  normal: THREE.BufferAttribute,
  uv: THREE.BufferAttribute | undefined,
  skinIndex: THREE.BufferAttribute,
  skinWeight: THREE.BufferAttribute,
  desplazamiento: number,
): THREE.BufferGeometry {
  // Re-indexado: cada vértice original solo aparece una vez por prenda.
  const mapa = new Map<number, number>();
  const nuevosIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const original = indices[i] ?? 0;
    let nuevo = mapa.get(original);
    if (nuevo === undefined) {
      nuevo = mapa.size;
      mapa.set(original, nuevo);
    }
    nuevosIndices[i] = nuevo;
  }

  const total = mapa.size;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const idx = new Uint16Array(total * 4);
  const wgt = new Float32Array(total * 4);
  const coordenadas = uv !== undefined ? new Float32Array(total * 2) : null;

  for (const [original, destino] of mapa) {
    const x = posicion.getX(original);
    const y = posicion.getY(original);
    const z = posicion.getZ(original);
    // Normal de reposo: el desplazamiento se deforma con la superficie.
    const nx = normal.getX(original);
    const ny = normal.getY(original);
    const nz = normal.getZ(original);
    pos[destino * 3] = x + nx * desplazamiento;
    pos[destino * 3 + 1] = y + ny * desplazamiento;
    pos[destino * 3 + 2] = z + nz * desplazamiento;
    nor[destino * 3] = nx;
    nor[destino * 3 + 1] = ny;
    nor[destino * 3 + 2] = nz;
    for (let k = 0; k < 4; k++) {
      idx[destino * 4 + k] = Math.round(skinIndex.getComponent(original, k));
      wgt[destino * 4 + k] = skinWeight.getComponent(original, k);
    }
    if (coordenadas !== null) {
      coordenadas[destino * 2] = uv?.getX(original) ?? 0;
      coordenadas[destino * 2 + 1] = uv?.getY(original) ?? 0;
    }
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometria.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometria.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  geometria.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
  if (coordenadas !== null) {
    geometria.setAttribute('uv', new THREE.BufferAttribute(coordenadas, 2));
  }
  geometria.setIndex(new THREE.BufferAttribute(nuevosIndices, 1));
  return geometria;
}

/** Geometrías ya construidas por género (compartidas entre instancias). */
const cache = new Map<Genero, GeometriasPrendas>();

/**
 * Devuelve las geometrías de las 3 prendas para un género, derivadas de
 * la malla del cuerpo de esa base. Se construyen una sola vez y se
 * comparten entre todas las instancias (solo lectura).
 */
export function obtenerGeometriasPrendas(genero: Genero, base: THREE.Object3D): GeometriasPrendas {
  const cacheado = cache.get(genero);
  if (cacheado !== undefined) {
    return cacheado;
  }
  const malla = mallaCuerpo(base);
  if (malla === null) {
    throw new Error(`La base ${genero} no contiene malla skinned para derivar la ropa.`);
  }
  const geometrias = extraerPrendas(malla);
  cache.set(genero, geometrias);
  return geometrias;
}
