import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';
import type { ElementoEscenario, Escenario } from '../mundo/escenario';

/*
 * Mundo físico de Epic Survival (primer paso de la incorporación de Rapier).
 *
 * Qué hace este módulo:
 *
 * - Inicializa Rapier de forma ASÍNCRONA. Se usa la variante
 *   `rapier3d-compat`, que lleva el WASM empaquetado en JS: no hace
 *   falta ningún plugin de WASM en Vite. Hay que esperar a
 *   `crearMundoFisico` antes de tocar el mundo.
 * - Crea el mundo físico con la gravedad de `CONFIG.fisica.gravedad`.
 * - Construye UN ÚNICO colisionador trimesh ESTÁTICO con la geometría
 *   del escenario que hoy bloquea o pisable:
 *
 *     · terreno (tipo `terreno`): su propia geometría;
 *     · puentes (tipo `puente`): las 5 piezas (3 tramos + 2 apoyos);
 *     · árboles en pie (tipo `arbol` con `colision`): SOLO la primitiva
 *       de material `tronco` del objeto agrupado `arboles_decorativos`
 *       (180 troncos); las copas (`hoja_1`, `hoja_2`, `hoja_3`) quedan
 *       fuera;
 *     · rocas obstáculo (tipo `roca` con `colision`): las 6 piezas
 *       independientes `roca_obstaculo_01..06`; `rocas_decorativas`
 *       queda fuera por tener `colision=false`.
 *
 * Qué queda FUERA y por qué:
 *
 * - Copas: no bloquean al personaje (empiezan a unos 3,2 m de altura);
 *   meterlas en el trimesh haría chocar al personaje con la vegetación.
 * - Vegetación y agua (`colision=false`): decoración que se pisa o se
 *   atraviesa; el filtro por `tipo` ya las excluye.
 * - Los 8 árboles caíbles (`arbol_caidible`): necesitarán cuerpos
 *   PROPIOS para poder caer más adelante; dentro del trimesh estático
 *   serían permanentes.
 * - `rocas_decorativas`: decoración que se pisa (`colision=false`).
 *
 * Sobre las rocas obstáculo: cada una es un objeto independiente, una
 * esfera low-poly medio hundida de 20 triángulos con material `roca`
 * (herramientas/blender/jungla.py, `construir_roca`). Son elementos
 * estáticos que no cambian en el juego, así que comparten el mismo
 * cuerpo fijo que el resto del escenario.
 *
 * Convención de mallas: el GLB cumple la especificación glTF (caras en
 * sentido antihorario vistas desde fuera), así que se copian los
 * índices tal cual y el sentido del trimesh coincide con el visible.
 *
 * Este paso NO conecta el mundo con el bucle ni con el personaje: el
 * controlador de movimiento (src/nucleo/movimiento.ts) y la consulta de
 * la superficie pisable (src/mundo/suelo.ts) siguen intactos.
 */

/** Material del GLB que identifica la parte colisionable de un árbol. */
const MATERIAL_TRONCO = 'tronco';

/** Triángulos aportados por cada origen al colisionador general. */
export interface RecuentoTriangulos {
  /** Geometría del terreno. */
  terreno: number;
  /** Piezas del puente (apoyos y tramos). */
  puente: number;
  /** Primitiva `tronco` de los árboles en pie. */
  arbol: number;
  /** Rocas obstáculo (`roca` con `colision`). */
  roca: number;
  /** Suma de los anteriores. */
  total: number;
}

/** Mundo físico creado por `crearMundoFisico`. */
export interface MundoFisico {
  /** Mundo de Rapier: aquí viven los cuerpos y los colisionadores. */
  mundo: RAPIER.World;
  /** Cuerpo estático único que soporta el colisionador general. */
  cuerpoEscenario: RAPIER.RigidBody;
  /** Colisionador trimesh estático: terreno + puentes + troncos + rocas. */
  colisionadorEscenario: RAPIER.Collider;
  /** Triángulos de cada origen (resumen para el registro en consola). */
  triangulos: RecuentoTriangulos;
}

/** Material o materiales asignados a una malla. */
function materialesDe(malla: THREE.Mesh): THREE.Material[] {
  return Array.isArray(malla.material) ? malla.material : [malla.material];
}

/**
 * Comprueba si una malla pertenece a la primitiva de material `tronco`
 * de un árbol: es la parte que colisiona (misma distinción que usan
 * `texturas.ts` para la corteza y `jungla.py` en Blender).
 */
function esPrimitivaTronco(malla: THREE.Mesh): boolean {
  return materialesDe(malla).some((material) => material.name === MATERIAL_TRONCO);
}

/**
 * Añade una malla al acumulador, transformando cada vértice al espacio
 * del mundo con `matrixWorld`.
 *
 * Los elementos del GLB no llevan transformada propia, pero se aplica
 * la matriz por si el escenario cambia: así el colisionador coincide
 * siempre con lo que se ve en pantalla.
 *
 * @param malla Malla a volcar (con todos sus grupos de materiales).
 * @param vertices Acumulador de coordenadas (x, y, z) en el mundo.
 * @param indices Acumulador de índices de triángulos.
 * @returns Triángulos añadidos.
 */
function acumularMalla(malla: THREE.Mesh, vertices: number[], indices: number[]): number {
  const posicion = malla.geometry.getAttribute('position');
  const inicio = vertices.length / 3;
  const punto = new THREE.Vector3();

  for (let i = 0; i < posicion.count; i++) {
    punto.fromBufferAttribute(posicion, i).applyMatrix4(malla.matrixWorld);
    vertices.push(punto.x, punto.y, punto.z);
  }

  const indice = malla.geometry.index;
  if (indice === null) {
    // Malla sin índice: los vértices ya vienen en orden de triángulos.
    for (let i = 0; i < posicion.count; i++) {
      indices.push(inicio + i);
    }
    return posicion.count / 3;
  }

  for (let i = 0; i < indice.count; i++) {
    indices.push(inicio + indice.getX(i));
  }
  return indice.count / 3;
}

/**
 * Añade al acumulador todas las mallas de los elementos recibidos,
 * incluidas las de sus grupos anidados (el GLB agrupa las primitivas
 * en un `Group`).
 *
 * @param elementos Elementos del escenario a volcar.
 * @param vertices Acumulador de coordenadas en el mundo.
 * @param indices Acumulador de índices de triángulos.
 * @param incluir Filtro opcional de mallas (p. ej. solo el tronco).
 * @returns Triángulos añadidos.
 */
function acumularElementos(
  elementos: readonly ElementoEscenario[],
  vertices: number[],
  indices: number[],
  incluir?: (malla: THREE.Mesh) => boolean,
): number {
  let triangulos = 0;
  for (const elemento of elementos) {
    elemento.objeto.traverse((objeto) => {
      if (!(objeto instanceof THREE.Mesh)) {
        return;
      }
      if (incluir !== undefined && !incluir(objeto)) {
        return;
      }
      triangulos += acumularMalla(objeto, vertices, indices);
    });
  }
  return triangulos;
}

/**
 * Crea el mundo físico de un escenario ya cargado.
 *
 * Inicializa Rapier, crea el mundo con la gravedad configurada y
 * construye el único colisionador trimesh estático del escenario
 * (terreno + puentes + troncos de los árboles en pie + rocas
 * obstáculo). Los árboles caíbles quedan fuera: necesitarán sus
 * propios cuerpos.
 *
 * Hay que esperar a la promesa antes de usar `mundo` (Rapier se
 * inicializa de forma asíncrona).
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @returns Mundo físico junto con el recuento de su geometría.
 */
export async function crearMundoFisico(escenario: Escenario): Promise<MundoFisico> {
  // --- 1. Inicialización asíncrona de Rapier (WASM en JS) ---
  await RAPIER.init();

  // --- 2. Mundo y gravedad (eje Y: hacia abajo) ---
  const mundo = new RAPIER.World({ x: 0, y: CONFIG.fisica.gravedad, z: 0 });

  // --- 3. Geometría del colisionador general ---
  // Raycaster y Rapier leen `matrixWorld`: se actualiza antes de volcar
  // (la primera consulta puede llegar antes del primer render).
  escenario.modelo.updateMatrixWorld(true);

  const vertices: number[] = [];
  const indices: number[] = [];

  const triangulosTerreno = acumularElementos(escenario.porTipo('terreno'), vertices, indices);
  const triangulosPuente = acumularElementos(escenario.porTipo('puente'), vertices, indices);

  // Solo los ÁRBOLES EN PIE marcados para colisión y, dentro de ellos,
  // solo su primitiva de material `tronco`: ni las copas ni el resto de
  // elementos del escenario (los caíbles quedan para sus propios cuerpos).
  const arbolesEnPie = escenario.colisionables.filter((elemento) => elemento.tipo === 'arbol');
  const triangulosArbol = acumularElementos(arbolesEnPie, vertices, indices, esPrimitivaTronco);

  // Rocas obstáculo: solo las marcadas `colision` (las 6 piezas
  // `roca_obstaculo_01..06`; `rocas_decorativas` no colisiona). Cada
  // una es un objeto independiente y estático, así que se volca entera.
  const rocasObstaculo = escenario.colisionables.filter((elemento) => elemento.tipo === 'roca');
  const triangulosRoca = acumularElementos(rocasObstaculo, vertices, indices);

  const triangulos: RecuentoTriangulos = {
    terreno: triangulosTerreno,
    puente: triangulosPuente,
    arbol: triangulosArbol,
    roca: triangulosRoca,
    total: triangulosTerreno + triangulosPuente + triangulosArbol + triangulosRoca,
  };
  if (triangulos.total === 0) {
    throw new Error('El escenario no aporta ninguna geometría al colisionador general.');
  }

  // --- 4. Cuerpo estático único con el trimesh ---
  const cuerpoEscenario = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const colisionadorEscenario = mundo.createCollider(
    RAPIER.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices)),
    cuerpoEscenario,
  );

  return { mundo, cuerpoEscenario, colisionadorEscenario, triangulos };
}
