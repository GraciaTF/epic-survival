import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

/*
 * Carga de los recursos de la prueba técnica de animaciones (sesión 3).
 *
 * Se cargan tres archivos GLTF/GLB:
 *
 *   - Superhero_Male_FullBody.gltf  (personaje masculino)
 *   - Superhero_Female_FullBody.gltf (personaje femenino)
 *   - UAL1_Standard.glb             (43 animaciones, sin root motion)
 *
 * Nota sobre las texturas: los dos glTF de personaje referencian tres
 * PNG con un nombre que no existe en disco (defecto de exportación de
 * Quaternius, verificado en el informe de recursos):
 *
 *   T_Hair_1_Normal_png.png  -> existe como T_Hair_1_Normal.png
 *   T_Eye_Normal_png.png     -> existe como T_Eye_Normal.png
 *
 * En lugar de renombrar o copiar los originales (no se toca la carpeta
 * personajes/), se corrige la URL al vuelo con un LoadingManager: la
 * petición se redirige al archivo válido que está en la misma carpeta.
 */

/** Animaciones comprobadas en esta prueba. */
export const CLIPS_PRUEBA = ['Idle_Loop', 'Walk_Loop', 'Sprint_Loop', 'Death01'] as const;

/** Nombre de una de las animaciones de la prueba. */
export type NombreClip = (typeof CLIPS_PRUEBA)[number];

/** Ruta base del proyecto (Vite la fija en /epic-survival/). */
const BASE = import.meta.env.BASE_URL;

/** Carpeta de los modelos base (formato glTF apto para Three.js). */
const CARPETA_PERSONAJES = `${BASE}personajes/Universal Base Characters[Standard]/Universal Base Characters[Standard]/Base Characters/Godot - UE/`;

/** Carpeta de la librería de animaciones (GLB autocontenido). */
const CARPETA_ANIMACIONES = `${BASE}personajes/Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/`;

/** Rutas completas de los tres recursos. */
const RUTA_MASCULINO = `${CARPETA_PERSONAJES}Superhero_Male_FullBody.gltf`;
const RUTA_FEMENINO = `${CARPETA_PERSONAJES}Superhero_Female_FullBody.gltf`;
const RUTA_ANIMACIONES = `${CARPETA_ANIMACIONES}UAL1_Standard.glb`;

/**
 * Sustituciones de textura: nombre referenciado -> nombre real en disco.
 * Solo se altera el final de la URL; el resto de la ruta queda intacta.
 */
const TEXTURAS_ROTAS: ReadonlyMap<string, string> = new Map([
  ['T_Hair_1_Normal_png.png', 'T_Hair_1_Normal.png'],
  ['T_Eye_Normal_png.png', 'T_Eye_Normal.png'],
]);

/** Redirige las referencias rotas al archivo que sí existe. */
function corregirUrl(url: string): string {
  for (const [referida, valida] of TEXTURAS_ROTAS) {
    if (url.endsWith(referida)) {
      return url.slice(0, -referida.length) + valida;
    }
  }
  return url;
}

/** Crea un cargador GLTF con la corrección de texturas aplicada. */
function crearCargador(): GLTFLoader {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(corregirUrl);
  manager.onError = (url) => {
    console.warn('[prueba-animaciones] No se pudo cargar un recurso:', url);
  };
  return new GLTFLoader(manager);
}

/** Carga un GLTF y envuelve cualquier error con la ruta que falló. */
async function cargarGltf(cargador: GLTFLoader, ruta: string): Promise<GLTF> {
  try {
    // encodeURI codifica espacios y corchetes de la carpeta "personajes".
    return await cargador.loadAsync(encodeURI(ruta));
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo cargar "${ruta}": ${detalle}`);
  }
}

/** Recursos necesarios para la prueba, ya cargados. */
export interface RecursosPrueba {
  /** Modelo masculino con esqueleto de 65 huesos (sin animaciones). */
  personajeMasculino: GLTF;
  /** Modelo femenino con esqueleto de 65 huesos (sin animaciones). */
  personajeFemenino: GLTF;
  /** Librería UAL1: esqueleto de referencia + 43 clips de animación. */
  animaciones: GLTF;
}

/**
 * Carga en paralelo los dos personajes y la librería de animaciones.
 * Comprueba que los cuatro clips de la prueba existen antes de devolver.
 */
export async function cargarRecursos(): Promise<RecursosPrueba> {
  const cargador = crearCargador();
  const [personajeMasculino, personajeFemenino, animaciones] = await Promise.all([
    cargarGltf(cargador, RUTA_MASCULINO),
    cargarGltf(cargador, RUTA_FEMENINO),
    cargarGltf(cargador, RUTA_ANIMACIONES),
  ]);

  const faltan = CLIPS_PRUEBA.filter(
    (nombre) => !animaciones.animations.some((clip) => clip.name === nombre),
  );
  if (faltan.length > 0) {
    throw new Error(`La librería no contiene las animaciones: ${faltan.join(', ')}.`);
  }

  console.log(
    `[prueba-animaciones] Recursos cargados: 2 personajes + ${animaciones.animations.length} clips ` +
      `(prueba: ${CLIPS_PRUEBA.join(', ')}).`,
  );

  return { personajeMasculino, personajeFemenino, animaciones };
}

/**
 * Posiciones locales de todos los objetos con nombre, en su pose de
 * reposo. Estas posiciones son las que las pistas `.position` de las
 * animaciones sobrescriben, de modo que sirven de referencia tanto para
 * medir la deformación como para reconvertir los clips (ver retarget.ts).
 *
 * Hay que llamarla ANTES de que ningún AnimationMixer toque la escena.
 */
export function extraerReposo(raiz: THREE.Object3D): Map<string, THREE.Vector3> {
  const reposo = new Map<string, THREE.Vector3>();
  raiz.traverse((objeto) => {
    if (objeto.name.length > 0) {
      reposo.set(objeto.name, objeto.position.clone());
    }
  });
  return reposo;
}
