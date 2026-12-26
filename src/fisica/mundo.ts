import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';
import type { ElementoEscenario, Escenario } from '../mundo/escenario';

/*
 * Mundo físico de Epic Survival (Rapier).
 *
 * Qué hace este módulo:
 *
 * - Inicializa Rapier de forma ASÍNCRONA. Se usa la variante
 *   `rapier3d-compat`, que lleva el WASM empaquetado en JS: no hace
 *   falta ningún plugin de WASM en Vite. Hay que esperar a
 *   `crearMundoFisico` antes de tocar el mundo.
 * - Crea el mundo físico con la gravedad de `CONFIG.fisica.gravedad`.
 * - Construye un colisionador trimesh ESTÁTICO BASE con la geometría
 *   que nunca desaparece:
 *
 *     · terreno (tipo `terreno`): su propia geometría;
 *     · árboles en pie (tipo `arbol` con `colision`): SOLO la primitiva
 *       de material `tronco` del objeto agrupado `arboles_decorativos`;
 *       las copas (`hoja_1`, `hoja_2`, `hoja_3`) quedan fuera;
 *     · rocas obstáculo (tipo `roca` con `colision`): las 6 piezas
 *       independientes `roca_obstaculo_01..06`; `rocas_decorativas`
 *       queda fuera por tener `colision=false`.
 * - Construye las piezas del puente (tipo `puente`) por SEPARADO: cada
 *   una (3 tramos + 2 apoyos + 2 rampas) tiene su propio cuerpo fijo y
 *   su propio colisionador trimesh, expuesto en `piezasPuente`. Así se
 *   pueden desactivar o destruir individualmente quitando su colisión
 *   (y reactivarlas mientras no se destruyan de verdad), sin tocar las
 *   demás ni el terreno. Mientras están activas, el conjunto de sus
 *   colisionadores es exactamente el mismo que si el puente formara un
 *   único trimesh: cubierta, rampas y barandillas siguen intactas.
 *
 * Qué queda FUERA y por qué:
 *
 * - Copas: no bloquean al personaje (empiezan a unos 3,2 m de altura);
 *   meterlas en el trimesh haría chocar al personaje con la vegetación.
 * - Vegetación y agua (`colision=false`): decoración que se pisa o se
 *   atraviesa; el filtro por `tipo` ya las excluye.
 * - Los 8 árboles caíbles (`arbol_caidible`): cada uno tiene su propio
 *   cuerpo fijo + colisionador trimesh (solo la primitiva `tronco`, como
 *   los árboles en pie), expuesto en `arbolesCaibles`. Se pueden retirar
 *   por separado cuando el terremoto los tira; dentro del trimesh base
 *   serían permanentes.
 * - `rocas_decorativas`: decoración que se pisa (`colision=false`).
 *
 * Sobre las rocas obstáculo: cada una es un objeto independiente, una
 * esfera low-poly medio hundida de 20 triángulos con material `roca`
 * (herramientas/blender/jungla.py, `construir_roca`). Son elementos
 * estáticos que no cambian en el juego, así que comparten el mismo
 * cuerpo fijo que el resto del escenario base.
 *
 * Convención de mallas: el GLB cumple la especificación glTF (caras en
 * sentido antihorario vistas desde fuera), así que se copian los
 * índices tal cual y el sentido del trimesh coincide con el visible.
 */

/** Material del GLB que identifica la parte colisionable de un árbol. */
const MATERIAL_TRONCO = 'tronco';

/** Triángulos aportados por cada origen al conjunto de colisionadores. */
export interface RecuentoTriangulos {
  /** Geometría del terreno. */
  terreno: number;
  /** Piezas del puente (tramos, apoyos y rampas). */
  puente: number;
  /** Primitiva `tronco` de los árboles en pie. */
  arbol: number;
  /** Primitiva `tronco` de los árboles caíbles con cuerpo propio. */
  arbolCaidible: number;
  /** Rocas obstáculo (`roca` con `colision`). */
  roca: number;
  /** Suma de los anteriores. */
  total: number;
}

/**
 * Pieza física individual que puede retirarse y restituirse en el mundo.
 * Su colisionador se crea y se retira por separado: desactivarla deja
 * sin colisión solo a esa pieza (los personajes que estén sobre ella
 * caerán) y activarla de nuevo la restituye.
 */
export interface PiezaRetirableFisica {
  /** Nombre del objeto en el GLB (`puente_tramo_01`, `arbol_caidible_01`…). */
  readonly nombre: string;
  /** Triángulos de la pieza. */
  readonly triangulos: number;
  /** true mientras su colisionador está presente en el mundo. */
  readonly activa: boolean;
  /** Retira su cuerpo y su colisionador del mundo (idempotente). */
  desactivar(): void;
  /** Vuelve a crear su cuerpo y su colisionador (idempotente). */
  activar(): void;
}

/** Pieza individual del puente en el mundo físico. */
export type PiezaPuenteFisica = PiezaRetirableFisica;

/** Árbol caíble con cuerpo físico propio (se retira al caer). */
export type PiezaArbolFisica = PiezaRetirableFisica;

/** Mundo físico creado por `crearMundoFisico`. */
export interface MundoFisico {
  /** Mundo de Rapier: aquí viven los cuerpos y los colisionadores. */
  mundo: RAPIER.World;
  /** Cuerpo estático fijo que soporta el colisionador base. */
  cuerpoEscenario: RAPIER.RigidBody;
  /**
   * Colisionador trimesh estático base: terreno + troncos + rocas.
   * Es null solo si el escenario no aporta geometría base (p. ej. un
   * escenario de prueba formado únicamente por piezas de puente).
   */
  colisionadorEscenario: RAPIER.Collider | null;
  /** Triángulos de cada origen (resumen para el registro en consola). */
  triangulos: RecuentoTriangulos;
  /** Piezas del puente, cada una con su colisión independiente. */
  readonly piezasPuente: readonly PiezaPuenteFisica[];
  /** Busca una pieza del puente por el nombre de su objeto en el GLB. */
  piezaPuente(nombre: string): PiezaPuenteFisica | undefined;
  /** Árboles caíbles, cada uno con su colisión independiente. */
  readonly arbolesCaibles: readonly PiezaArbolFisica[];
  /** Busca un árbol caíble por el nombre de su objeto en el GLB. */
  arbolCaidible(nombre: string): PiezaArbolFisica | undefined;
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
 * Crea la representación física independiente de una pieza retirable
 * (pieza del puente o árbol caíble): su geometría se copia a arrays
 * propios y su cuerpo/colisionador se crea o se retira según el estado
 * activo. `incluir` filtra las mallas que aportan colisión (p. ej. solo
 * el tronco de un árbol).
 */
function crearPiezaRetirable(
  mundo: RAPIER.World,
  elemento: ElementoEscenario,
  incluir?: (malla: THREE.Mesh) => boolean,
): PiezaRetirableFisica {
  const vertices: number[] = [];
  const indices: number[] = [];
  const triangulos = acumularElementos([elemento], vertices, indices, incluir);
  const verticesTrimesh = new Float32Array(vertices);
  const indicesTrimesh = new Uint32Array(indices);
  const nombre = elemento.objeto.name;

  let cuerpo: RAPIER.RigidBody | null = null;

  const crearCuerpo = (): void => {
    if (cuerpo !== null || triangulos === 0) {
      return;
    }
    cuerpo = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    mundo.createCollider(
      RAPIER.ColliderDesc.trimesh(verticesTrimesh, indicesTrimesh),
      cuerpo,
    );
  };

  const retirarCuerpo = (): void => {
    if (cuerpo === null) {
      return;
    }
    // removeRigidBody elimina también sus colisionadores asociados.
    mundo.removeRigidBody(cuerpo);
    cuerpo = null;
  };

  crearCuerpo();

  return {
    nombre,
    triangulos,
    get activa(): boolean {
      return cuerpo !== null;
    },
    desactivar(): void {
      retirarCuerpo();
    },
    activar(): void {
      crearCuerpo();
    },
  };
}

/**
 * Crea el mundo físico de un escenario ya cargado.
 *
 * Inicializa Rapier, crea el mundo con la gravedad configurada y
 * construye:
 *
 * - un colisionador trimesh estático base con terreno + troncos de los
 *   árboles en pie + rocas obstáculo;
 * - una pieza física independiente por cada elemento `puente` (sus
 *   colisionadores se pueden retirar de uno en uno);
 * - un cuerpo independiente por cada árbol caíble (`arbol_caidible`
 *   con colisión), también retirable al caer.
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

  // --- 3. Geometría del colisionador base ---
  // Raycaster y Rapier leen `matrixWorld`: se actualiza antes de volcar
  // (la primera consulta puede llegar antes del primer render).
  escenario.modelo.updateMatrixWorld(true);

  const verticesBase: number[] = [];
  const indicesBase: number[] = [];

  const triangulosTerreno = acumularElementos(
    escenario.porTipo('terreno'),
    verticesBase,
    indicesBase,
  );

  // Solo los ÁRBOLES EN PIE marcados para colisión y, dentro de ellos,
  // solo su primitiva de material `tronco`: ni las copas ni el resto de
  // elementos del escenario (los caíbles quedan para sus propios cuerpos).
  const arbolesEnPie = escenario.colisionables.filter((elemento) => elemento.tipo === 'arbol');
  const triangulosArbol = acumularElementos(
    arbolesEnPie,
    verticesBase,
    indicesBase,
    esPrimitivaTronco,
  );

  // Rocas obstáculo: solo las marcadas `colision` (las 6 piezas
  // `roca_obstaculo_01..06`; `rocas_decorativas` no colisiona). Cada
  // una es un objeto independiente y estático, así que se volca entera.
  const rocasObstaculo = escenario.colisionables.filter((elemento) => elemento.tipo === 'roca');
  const triangulosRoca = acumularElementos(
    rocasObstaculo,
    verticesBase,
    indicesBase,
  );

  // --- 4. Piezas del puente, cada una con su propia colisión ---
  // No se meten en el trimesh base: cada elemento `puente` recibe su
  // propio cuerpo fijo + trimesh para poder desactivarlo por separado.
  const piezasPuente = escenario
    .porTipo('puente')
    .map((elemento) => crearPiezaRetirable(mundo, elemento));
  const triangulosPuente = piezasPuente.reduce(
    (total, pieza) => total + pieza.triangulos,
    0,
  );

  // --- 4 bis. Árboles caíbles, cada uno con su propia colisión ---
  // También fuera del trimesh base: el terremoto los tira y su cuerpo
  // debe poder retirarse. Solo colisiona la primitiva `tronco`, igual
  // que en los árboles en pie.
  const arbolesCaibles = escenario
    .colisionables.filter((elemento) => elemento.tipo === 'arbol_caidible')
    .map((elemento) => crearPiezaRetirable(mundo, elemento, esPrimitivaTronco));
  const triangulosArbolCaidible = arbolesCaibles.reduce(
    (total, arbol) => total + arbol.triangulos,
    0,
  );

  const triangulos: RecuentoTriangulos = {
    terreno: triangulosTerreno,
    puente: triangulosPuente,
    arbol: triangulosArbol,
    arbolCaidible: triangulosArbolCaidible,
    roca: triangulosRoca,
    total:
      triangulosTerreno +
      triangulosPuente +
      triangulosArbol +
      triangulosArbolCaidible +
      triangulosRoca,
  };
  if (triangulos.total === 0) {
    throw new Error('El escenario no aporta ninguna geometría al mundo físico.');
  }

  // --- 5. Cuerpo estático base con el trimesh que no desaparece ---
  const cuerpoEscenario = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const colisionadorEscenario =
    indicesBase.length > 0
      ? mundo.createCollider(
          RAPIER.ColliderDesc.trimesh(
            new Float32Array(verticesBase),
            new Uint32Array(indicesBase),
          ),
          cuerpoEscenario,
        )
      : null;

  return {
    mundo,
    cuerpoEscenario,
    colisionadorEscenario,
    triangulos,
    piezasPuente,
    piezaPuente(nombre: string): PiezaPuenteFisica | undefined {
      return piezasPuente.find((pieza) => pieza.nombre === nombre);
    },
    arbolesCaibles,
    arbolCaidible(nombre: string): PiezaArbolFisica | undefined {
      return arbolesCaibles.find((arbol) => arbol.nombre === nombre);
    },
  };
}
