import type { AnimationClip, Vector3 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cargarRecursos, CLIPS_PRUEBA, extraerReposo } from '../pruebas/carga';
import type { NombreClip } from '../pruebas/carga';
import { adaptarClip } from '../pruebas/retarget';

/*
 * Recursos del sistema de personajes (sesión 3, paso 2).
 *
 * Se reutiliza el código verificado en la prueba técnica:
 *
 *   - cargarRecursos()  (src/pruebas/carga.ts): carga las dos bases y
 *     UAL1_Standard.glb corrigiendo al vuelo las 3 referencias de
 *     textura rotas, sin tocar los originales de personajes/.
 *   - extraerReposo()   (src/pruebas/carga.ts): posiciones de reposo.
 *   - adaptarClip()     (src/pruebas/retarget.ts): retargeting por delta
 *     que conserva las proporciones del personaje.
 *
 * A eso se añade la carga de los 6 peinados con esqueleto ("Rigged to
 * Head Bone") y el preajuste de los 4 clips de prueba adaptados a cada
 * género (una vez por género; las instancias comparten los clips, que
 * son de solo lectura en tiempo de ejecución).
 *
 * Sobre los peinados: cada uno trae el mismo esqueleto de 65 huesos, su
 * malla está ponderada únicamente al hueso `Head` y la matriz de enlace
 * de `Head` coincide exactamente con la de la base del MISMO género
 * (Δ = 0; entre géneros difiere). Por eso en personaje.ts la malla se
 * re-enlaza al esqueleto clonado del personaje con matriz identidad,
 * exactamente igual que hace GLTFLoader, y el resultado es idéntico al
 * del archivo original. Por eso cada configuración solo usa peinados
 * de su género.
 */

/** Género del personaje: define la base y los peinados compatibles. */
export type Genero = 'masculino' | 'femenino';

/** Peinados con esqueleto disponibles (carpeta "Rigged to Head Bone"). */
export const PEINADOS = [
  'Hair_Beard',
  'Hair_Buns',
  'Hair_Buzzed',
  'Hair_BuzzedFemale',
  'Hair_Long',
  'Hair_SimpleParted',
] as const;

/** Nombre de un peinado disponible. */
export type NombrePeinado = (typeof PEINADOS)[number];

/** Ruta base del proyecto (Vite la fija en /epic-survival/). */
const BASE = import.meta.env.BASE_URL;

/** Carpeta de los peinados con esqueleto (formato glTF apto para Three.js). */
const CARPETA_PEINADOS =
  `${BASE}personajes/Universal Base Characters[Standard]/` +
  'Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/';

/** Recursos ya cargados y preparados para crear personajes. */
export interface RecursosPersonajes {
  /** Base de cada género (GLTF con esqueleto de 65 huesos). */
  bases: Record<Genero, GLTF>;
  /** Peinados cargados por nombre. */
  peinados: Map<NombrePeinado, GLTF>;
  /** Posiciones de reposo de cada base (previas a cualquier mixer). */
  reposo: Record<Genero, Map<string, Vector3>>;
  /** Los 4 clips de prueba adaptados por delta a cada género. */
  clips: Record<Genero, Map<NombreClip, AnimationClip>>;
}

/** Carga los 6 peinados rigged (sus texturas no tienen referencias rotas). */
async function cargarPeinados(): Promise<Map<NombrePeinado, GLTF>> {
  const cargador = new GLTFLoader();
  const peinados = new Map<NombrePeinado, GLTF>();
  await Promise.all(
    PEINADOS.map(async (nombre) => {
      // encodeURI codifica espacios y corchetes de la carpeta "personajes".
      const gltf = await cargador.loadAsync(encodeURI(`${CARPETA_PEINADOS}${nombre}.gltf`));
      peinados.set(nombre, gltf);
    }),
  );
  return peinados;
}

/** Prepara bases, peinados y clips adaptados (se ejecuta una sola vez). */
async function prepararRecursos(): Promise<RecursosPersonajes> {
  const [recursosPrueba, peinados] = await Promise.all([cargarRecursos(), cargarPeinados()]);

  // Referencias de reposo: ANTES de que ningún mixer toque las escenas.
  const reposoOrigen = extraerReposo(recursosPrueba.animaciones.scene);
  const reposo: Record<Genero, Map<string, Vector3>> = {
    masculino: extraerReposo(recursosPrueba.personajeMasculino.scene),
    femenino: extraerReposo(recursosPrueba.personajeFemenino.scene),
  };

  // Retargeting por delta de los 4 clips, una vez por género.
  const clips: Record<Genero, Map<NombreClip, AnimationClip>> = {
    masculino: new Map(),
    femenino: new Map(),
  };
  for (const nombre of CLIPS_PRUEBA) {
    const original = recursosPrueba.animaciones.animations.find((clip) => clip.name === nombre);
    if (original === undefined) {
      throw new Error(`La librería UAL no contiene el clip "${nombre}".`);
    }
    clips.masculino.set(nombre, adaptarClip(original, reposoOrigen, reposo.masculino));
    clips.femenino.set(nombre, adaptarClip(original, reposoOrigen, reposo.femenino));
  }

  console.log(
    `[personajes] Recursos listos: 2 bases + ${peinados.size} peinados + ` +
      `${CLIPS_PRUEBA.length} clips adaptados × 2 géneros.`,
  );

  return {
    bases: {
      masculino: recursosPrueba.personajeMasculino,
      femenino: recursosPrueba.personajeFemenino,
    },
    peinados,
    reposo,
    clips,
  };
}

/** Promesa en curso de carga (caché compartida por todas las instancias). */
let enCurso: Promise<RecursosPersonajes> | null = null;

/**
 * Carga (con caché) todos los recursos del sistema de personajes.
 * Varias llamadas concurrentes comparten la misma carga.
 */
export function cargarPersonajes(): Promise<RecursosPersonajes> {
  if (enCurso === null) {
    enCurso = prepararRecursos();
  }
  return enCurso;
}
