import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/*
 * Cargador común de escenarios GLB.
 *
 * Un escenario es un modelo exportado desde Blender con el convenio de
 * propiedades personalizadas definido en herramientas/blender/jungla.py:
 * cada elemento lleva en userData tres campos (colision, tipo, altura).
 *
 * El cargador no conoce nombres internos de Blender: identifica los
 * elementos por sus propiedades, de modo que sirve para cualquier
 * escenario exportado con el mismo convenio, sin duplicar lógica.
 */

/** Tipos de elemento que reconoce el juego (contrato con Blender). */
export const TIPOS_ELEMENTO = [
  'terreno',
  'agua',
  'rio',
  'arbol',
  'arbol_caidible',
  'roca',
  'puente',
  'vegetacion',
] as const;

/** Categoría de un elemento del escenario. */
export type TipoElemento = (typeof TIPOS_ELEMENTO)[number];

/** Elemento del escenario leído desde `userData` del modelo GLB. */
export interface ElementoEscenario {
  /** Objeto Three.js correspondiente (malla o grupo de mallas). */
  objeto: THREE.Object3D;
  /** Categoría del elemento (propiedad `tipo`). */
  tipo: TipoElemento;
  /** true si el elemento bloqueará al personaje (propiedad `colision`). */
  colision: boolean;
  /** Altura del sólido de colisión en metros (0 si no colisiona). */
  altura: number;
}

/** Escenario cargado desde un archivo GLB. */
export interface Escenario {
  /** Ruta del archivo que se ha cargado. */
  ruta: string;
  /** Raíz del modelo: hay que añadirla a la escena para verla. */
  modelo: THREE.Group;
  /** Todos los elementos con sus propiedades, en orden de recorrido. */
  elementos: readonly ElementoEscenario[];
  /** Elementos de un tipo concreto (p. ej. todos los árboles caíbles). */
  porTipo(tipo: TipoElemento): readonly ElementoEscenario[];
  /** Solo los elementos que bloquean al personaje (colision = true). */
  colisionables: readonly ElementoEscenario[];
}

/**
 * Elementos que proyectan sombra sobre el resto.
 * La vegetación pequeña no la proyecta: son cientos de piezas diminutas
 * que apenas se notan y encarecerían el mapa de sombras.
 */
const TIPOS_CON_SOMBRA: ReadonlySet<TipoElemento> = new Set<TipoElemento>([
  'terreno',
  'arbol',
  'arbol_caidible',
  'roca',
  'puente',
]);

/** Comprueba que un valor es uno de los tipos reconocidos. */
function esTipo(valor: unknown): valor is TipoElemento {
  return typeof valor === 'string' && (TIPOS_ELEMENTO as readonly string[]).includes(valor);
}

/**
 * Lee las propiedades personalizadas de un objeto del modelo.
 *
 * - Devuelve `null` si el objeto no es un elemento (por ejemplo, una
 *   malla hija de un grupo que no lleva propiedades).
 * - Lanza un error si las propiedades existen pero no son válidas: así
 *   un fallo del exportador se ve en cuanto se carga el escenario.
 */
function leerPropiedades(objeto: THREE.Object3D): ElementoEscenario | null {
  const { colision, tipo, altura } = objeto.userData as Record<string, unknown>;

  if (colision === undefined && tipo === undefined && altura === undefined) {
    return null;
  }
  if (typeof colision !== 'boolean') {
    throw new Error(`"${objeto.name}" no tiene userData.colision booleana.`);
  }
  if (!esTipo(tipo)) {
    throw new Error(`"${objeto.name}" tiene userData.tipo no reconocido: ${String(tipo)}.`);
  }
  if (typeof altura !== 'number' || !Number.isFinite(altura) || altura < 0) {
    throw new Error(`"${objeto.name}" no tiene userData.altura válida.`);
  }
  return { objeto, tipo, colision, altura };
}

/**
 * Activa las sombras en las mallas de un elemento.
 *
 * Todo elemento recibe sombra (también el agua y la vegetación); solo
 * los sólidos la proyectan. Los materiales del modelo no se tocan.
 */
function aplicarSombras(elemento: ElementoEscenario): void {
  const proyecta = TIPOS_CON_SOMBRA.has(elemento.tipo);
  elemento.objeto.traverse((hijo) => {
    if (hijo instanceof THREE.Mesh) {
      hijo.castShadow = proyecta;
      hijo.receiveShadow = true;
    }
  });
}

/**
 * Carga un escenario GLB y devuelve su modelo junto con la información
 * de cada elemento (colision, tipo y altura leídos de `userData`).
 *
 * La función es genérica: recibe la ruta de cualquier GLB exportado con
 * el convenio de propiedades y devuelve el mismo formato de resultado.
 */
export async function cargarEscenario(ruta: string): Promise<Escenario> {
  const gltf = await new GLTFLoader().loadAsync(ruta);
  const modelo = gltf.scene;

  const elementos: ElementoEscenario[] = [];
  modelo.traverse((objeto) => {
    const elemento = leerPropiedades(objeto);
    if (elemento !== null) {
      aplicarSombras(elemento);
      elementos.push(elemento);
    }
  });

  if (elementos.length === 0) {
    throw new Error(`El escenario "${ruta}" no contiene elementos con userData.`);
  }

  return {
    ruta,
    modelo,
    elementos,
    porTipo(tipo: TipoElemento): readonly ElementoEscenario[] {
      return elementos.filter((elemento) => elemento.tipo === tipo);
    },
    colisionables: elementos.filter((elemento) => elemento.colision),
  };
}
