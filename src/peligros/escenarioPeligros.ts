import * as THREE from 'three';
import { CONFIG } from '../config';
import type { ElementoEscenario, Escenario } from '../mundo/escenario';
import type { ArbolCaidiblePeligro, IslaPeligro } from './tipos';

/*
 * Adaptador geométrico de los peligros de Epic Survival: lee la
 * geometría REAL del escenario cargado (public/modelos/jungla.glb) y la
 * convierte en los datos sencillos que consume la lógica pura.
 *
 * - ISLA: centro y radio de la tierra emergida. Se recorren los vértices
 *   de las mallas `terreno` que quedan por encima del nivel del mar
 *   (CONFIG.peligros.tsunami.nivelMar): el centro es el punto medio de
 *   su caja X/Z y el radio es la distancia horizontal máxima desde ese
 *   centro hasta un vértice emergido. No se usa un radio fijo de código.
 * - ÁRBOLES CAÍBLES: para cada elemento `arbol_caidible`, la base es el
 *   centro X/Z y la altura mínima de su primitiva de material `tronco`;
 *   la altura total es la de la caja del árbol completo menos la base.
 *   Así la caída gira desde el pie real y su alcance coincide con la
 *   copa visible.
 * - MAR: malla del elemento tipo `agua` (`agua_mar`), que la vista del
 *   tsunami baja durante el aviso y restaura después.
 * - PUENTE: elementos tipo `puente`, cuyas piezas la vista del terremoto
 *   hace colapsar (la colisión la retira el mundo físico).
 *
 * Los objetos del GLB tienen las coordenadas de mundo dentro de su
 * geometría y transformadas identidad; aun así se usa `matrixWorld` para
 * respetar cualquier transformación futura del modelo.
 */

/** Árbol caíble con sus datos puros y su objeto real en la escena. */
export interface ArbolCaidibleEscenario {
  readonly datos: ArbolCaidiblePeligro;
  readonly objeto: THREE.Object3D;
  readonly elemento: ElementoEscenario;
}

/** Datos geométricos reales que consumen peligros y vistas. */
export interface EscenarioPeligros {
  readonly isla: IslaPeligro;
  readonly arboles: readonly ArbolCaidiblePeligro[];
  readonly arbolesEscenario: readonly ArbolCaidibleEscenario[];
  readonly mallaMar: THREE.Mesh | null;
  readonly piezasPuente: readonly ElementoEscenario[];
}

/** Materiales asignados a una malla (uno o varios). */
function materialesDe(malla: THREE.Mesh): THREE.Material[] {
  return Array.isArray(malla.material) ? malla.material : [malla.material];
}

/** Primera malla del objeto (él mismo o una hija), o null. */
function primeraMalla(objeto: THREE.Object3D): THREE.Mesh | null {
  if (objeto instanceof THREE.Mesh) {
    return objeto;
  }
  let encontrada: THREE.Mesh | null = null;
  objeto.traverse((hijo) => {
    if (encontrada === null && hijo instanceof THREE.Mesh) {
      encontrada = hijo;
    }
  });
  return encontrada;
}

/** Recorre los vértices de las mallas indicadas aplicando `matrixWorld`. */
function recorrerVertices(
  malla: THREE.Mesh,
  visitar: (x: number, y: number, z: number) => void,
): void {
  const posicion = malla.geometry.getAttribute('position');
  if (posicion === undefined) {
    return;
  }
  const punto = new THREE.Vector3();
  for (let i = 0; i < posicion.count; i++) {
    punto.fromBufferAttribute(posicion, i).applyMatrix4(malla.matrixWorld);
    visitar(punto.x, punto.y, punto.z);
  }
}

/** Mide centro y radio de la tierra emergida sobre las mallas de terreno. */
function medirIsla(escenario: Escenario): IslaPeligro {
  const nivelMar = CONFIG.peligros.tsunami.nivelMar;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  const puntos: { x: number; z: number }[] = [];

  for (const elemento of escenario.porTipo('terreno')) {
    elemento.objeto.traverse((hijo) => {
      if (!(hijo instanceof THREE.Mesh)) {
        return;
      }
      recorrerVertices(hijo, (x, y, z) => {
        if (y > nivelMar) {
          puntos.push({ x, z });
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      });
    });
  }

  if (puntos.length === 0) {
    throw new Error('El terreno no tiene vértices emergidos sobre el nivel del mar.');
  }

  const centro = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  let radio = 0;
  for (const punto of puntos) {
    const distancia = Math.hypot(punto.x - centro.x, punto.z - centro.z);
    if (distancia > radio) {
      radio = distancia;
    }
  }
  return { centro, radio };
}

/** Extrae los 8 árboles caíbles reales con base en el tronco y altura total. */
function medirArboles(escenario: Escenario): readonly ArbolCaidibleEscenario[] {
  const arboles: ArbolCaidibleEscenario[] = [];
  for (const elemento of escenario.porTipo('arbol_caidible')) {
    let minTroncoX = Number.POSITIVE_INFINITY;
    let maxTroncoX = Number.NEGATIVE_INFINITY;
    let minTroncoY = Number.POSITIVE_INFINITY;
    let minTroncoZ = Number.POSITIVE_INFINITY;
    let maxTroncoZ = Number.NEGATIVE_INFINITY;
    let tieneTronco = false;

    elemento.objeto.traverse((hijo) => {
      if (!(hijo instanceof THREE.Mesh)) {
        return;
      }
      if (!materialesDe(hijo).some((material) => material.name === 'tronco')) {
        return;
      }
      tieneTronco = true;
      recorrerVertices(hijo, (x, y, z) => {
        if (x < minTroncoX) minTroncoX = x;
        if (x > maxTroncoX) maxTroncoX = x;
        if (y < minTroncoY) minTroncoY = y;
        if (z < minTroncoZ) minTroncoZ = z;
        if (z > maxTroncoZ) maxTroncoZ = z;
      });
    });

    if (!tieneTronco) {
      throw new Error(`El árbol caíble "${elemento.objeto.name}" no tiene malla de tronco.`);
    }

    const caja = new THREE.Box3().setFromObject(elemento.objeto);
    const altura = Math.max(0, caja.max.y - minTroncoY);
    const datos: ArbolCaidiblePeligro = {
      id: elemento.objeto.name,
      x: (minTroncoX + maxTroncoX) / 2,
      y: minTroncoY,
      z: (minTroncoZ + maxTroncoZ) / 2,
      altura,
    };
    arboles.push({ datos, objeto: elemento.objeto, elemento });
  }
  return arboles;
}

/**
 * Mide la geometría real de peligros del escenario cargado.
 *
 * @param escenario Escenario GLB ya cargado.
 */
export function crearEscenarioPeligros(escenario: Escenario): EscenarioPeligros {
  // Raycaster y lecturas de caja usan matrixWorld: actualizarlo una vez.
  escenario.modelo.updateMatrixWorld(true);

  const isla = medirIsla(escenario);
  const arbolesEscenario = medirArboles(escenario);

  let mallaMar: THREE.Mesh | null = null;
  for (const elemento of escenario.porTipo('agua')) {
    const malla = primeraMalla(elemento.objeto);
    if (malla !== null) {
      mallaMar = malla;
      break;
    }
  }

  return {
    isla,
    arboles: arbolesEscenario.map((arbol) => arbol.datos),
    arbolesEscenario,
    mallaMar,
    piezasPuente: escenario.porTipo('puente'),
  };
}
