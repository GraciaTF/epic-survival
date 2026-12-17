import * as THREE from 'three';

/*
 * Medición de deformación y adaptación de clips (prueba de animaciones).
 *
 * Contexto: los clips de UAL1_Standard.glb nombran exactamente los mismos
 * 65 huesos que los personajes y con la misma jerarquía, pero fueron
 * horneados sobre el esqueleto del mannequin UAL, que tiene proporciones
 * distintas (longitudes de hueso con una diferencia media del ~13 %).
 *
 * Cada clip trae pistas ABSOLUTAS de posición para los 65 huesos. Si se
 * reproducen tal cual, los huesos del personaje adoptan las longitudes
 * del mannequin y la malla se deforma (estiramientos), sobre todo en el
 * modelo femenino.
 *
 * La adaptación aplicada aquí es un retargeting por deltas:
 *
 *   posición_adaptada(t) = reposo_personaje + (posición_clip(t) - reposo_UAL)
 *
 * - Los huesos cuya traslación es constante (= reposo UAL) quedan
 *   EXACTAMENTE en su reposo de personaje: se conservan sus
 *   proporciones originales.
 * - `pelvis` sí se mueve en el tiempo (balanceo, agacharse, caerse):
 *   su delta se conserva, de modo que el movimiento sigue existiendo
 *   pero desplazándose desde la cadera del personaje, no de UAL.
 * - Las rotaciones se copian tal cual (definen la pose) y las escalas
 *   también (prácticamente constantes en 1; en Death01 aplastan los
 *   pies contra el suelo).
 */

/** Huesos excluidos de la medición: su traslación cambia legítimamente. */
export const HUESOS_EXCLUIDOS: ReadonlySet<string> = new Set(['root', 'pelvis']);

/**
 * Longitud de reposo de cada objeto con nombre (módulo de su posición
 * local). Es la referencia contra la que se mide la deformación.
 */
export function crearLongitudesReposo(raiz: THREE.Object3D): Map<string, number> {
  const largos = new Map<string, number>();
  raiz.traverse((objeto) => {
    if (objeto.name.length > 0) {
      largos.set(objeto.name, objeto.position.length());
    }
  });
  return largos;
}

/** Desviación de las longitudes óseas respecto a su pose de reposo. */
export interface Desviacion {
  /** Desviación media, en porcentaje, de los huesos medidos. */
  media: number;
  /** Mayor desviación individual encontrada, en porcentaje. */
  maximo: number;
}

/**
 * Mide cuánto se han alejado los huesos de sus longitudes de reposo.
 *
 * La distancia entre un hueso y su padre es el módulo de la posición
 * local del hueso: las rotaciones no la cambian, así que este valor
 * mide exactamente la pérdida de proporciones (0 % = proporciones
 * intactas). Se ignoran `root` y `pelvis` (desplazamiento legítimo) y
 * los huesos de longitud nula.
 */
export function medirDesviacion(
  huesos: readonly THREE.Bone[],
  largos: ReadonlyMap<string, number>,
): Desviacion {
  let suma = 0;
  let muestras = 0;
  let maximo = 0;

  for (const hueso of huesos) {
    if (HUESOS_EXCLUIDOS.has(hueso.name)) {
      continue;
    }
    const referencia = largos.get(hueso.name);
    if (referencia === undefined || referencia < 1e-6) {
      continue;
    }
    const desvio = (Math.abs(hueso.position.length() - referencia) / referencia) * 100;
    suma += desvio;
    muestras++;
    if (desvio > maximo) {
      maximo = desvio;
    }
  }

  return { media: muestras > 0 ? suma / muestras : 0, maximo };
}

/**
 * Convierte un clip de UAL en un clip apto para el personaje indicado,
 * conservando sus proporciones (ver cabecera del módulo).
 *
 * @param clip Clip original de UAL1_Standard.glb.
 * @param reposoOrigen Posiciones de reposo del esqueleto UAL.
 * @param reposoDestino Posiciones de reposo del personaje destino.
 * @returns Clip nuevo; no se modifica el original.
 */
export function adaptarClip(
  clip: THREE.AnimationClip,
  reposoOrigen: ReadonlyMap<string, THREE.Vector3>,
  reposoDestino: ReadonlyMap<string, THREE.Vector3>,
): THREE.AnimationClip {
  const pistas: THREE.KeyframeTrack[] = [];

  for (const pista of clip.tracks) {
    if (pista.name.endsWith('.position')) {
      const hueso = pista.name.slice(0, pista.name.lastIndexOf('.'));
      const origen = reposoOrigen.get(hueso);
      const destino = reposoDestino.get(hueso);

      if (origen !== undefined && destino !== undefined) {
        const salida = new Float32Array(pista.values.length);
        for (let i = 0; i + 2 < pista.values.length; i += 3) {
          // (los índices son seguros: el avance es de 3 en 3)
          const ox = pista.values[i] ?? 0;
          const oy = pista.values[i + 1] ?? 0;
          const oz = pista.values[i + 2] ?? 0;
          salida[i] = destino.x + (ox - origen.x);
          salida[i + 1] = destino.y + (oy - origen.y);
          salida[i + 2] = destino.z + (oz - origen.z);
        }
        pistas.push(
          new THREE.VectorKeyframeTrack(
            pista.name,
            pista.times,
            salida,
            pista.getInterpolation(),
          ),
        );
        continue;
      }
      // Si faltara la referencia de reposo, la pista se copia tal cual
      // (mejor una pista sin adaptar que una pista ausente).
    }

    // Rotaciones y escalas: se conservan tal cual; el clon evita que
    // los dos modos compartan la misma pista modificable.
    pistas.push(pista.clone());
  }

  return new THREE.AnimationClip(clip.name, clip.duration, pistas);
}
