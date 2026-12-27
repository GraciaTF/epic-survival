import * as THREE from 'three';
import type { Escenario } from './escenario';

/*
 * Corriente visual del río de Epic Survival.
 *
 * El río (`tipo 'rio'`) tiene un aspecto más peligroso que el mar: agua
 * oscura con vetas de corriente y espuma blanca que avanzan aguas abajo.
 * Todo es procedural y determinista (sin recursos externos ni
 * dependencias nuevas):
 *
 * - `crearMapasCorriente()` genera en memoria los mapas de color,
 *   normal y rugosidad a partir de un campo de alturas periódico, con
 *   ruido de valor envolvente alargado a lo largo del cauce (vetas).
 * - `generarUvsCorrienteRio()` crea las UV de la malla del río a partir
 *   de la propia geometría real: reconstruye la línea central con las
 *   filas de vértices, mide la longitud de arco `s` aguas abajo y la
 *   distancia lateral `l`, y usa u = s / metrosPorTesela, v = l /
 *   metrosPorTesela. La cabecera en abanico queda cubierta con s < 0.
 * - `crearCorrienteRio()` clona SOLO el material de las mallas de tipo
 *   `rio` (el mar, el puente y el resto de elementos no se tocan),
 *   asigna los mapas con RepeatWrapping y devuelve el actualizador que
 *   desplaza las texturas una vez por fotograma.
 *
 * El movimiento de la corriente es puramente visual: no modifica
 * geometría, `userData`, colisiones ni la consulta de altura del río
 * (`src/mundo/rio.ts`), que sigue leyendo la misma malla.
 */

/** Ajustes de la corriente visual del río. */
export interface ParametrosCorriente {
  /** Lado de los mapas procedurales, en píxeles. */
  readonly tamanoTextura: number;
  /** Metros de río que abarca una tesela de la textura. */
  readonly metrosPorTesela: number;
  /** Velocidad aparente de la corriente, en m/s. */
  readonly velocidad: number;
  /** Intensidad del mapa de normales (0 = plano). */
  readonly fuerzaNormal: number;
  /** Anisotropía pedida a la tarjeta gráfica. */
  readonly anisotropia: number;
}

/** Valores por defecto de la corriente visual. */
export const PARAMETROS_CORRIENTE: ParametrosCorriente = {
  tamanoTextura: 256,
  metrosPorTesela: 8,
  velocidad: 1.8,
  fuerzaNormal: 0.65,
  anisotropia: 4,
};

/** Mapas procedurales de la corriente (datos RGBA listos para DataTexture). */
export interface MapasCorriente {
  /** Lado de cada mapa, en píxeles. */
  readonly tamano: number;
  /** Color en sRGB (RGBA). */
  readonly color: Uint8Array;
  /** Normales en espacio tangente (RGBA, sin espacio de color). */
  readonly normal: Uint8Array;
  /** Rugosidad final 0..1 replicada en RGB (gris, sin espacio de color). */
  readonly rugosidad: Uint8Array;
}

/** Corriente animada ya aplicada al escenario. */
export interface CorrienteRio {
  /**
   * Avanza la animación de la corriente una vez por fotograma.
   * @param dt Segundos transcurridos desde el fotograma anterior.
   */
  actualizar(dt: number): void;
  /** Desplazamiento actual de las texturas a lo largo del cauce (-1..0). */
  readonly desplazamiento: number;
}

// =====================================================================
// 1. RUIDO ENVOLVENTE (mismo enfoque determinista que texturas.ts)
// =====================================================================

function limitar(valor: number, min: number, max: number): number {
  return valor < min ? min : valor > max ? max : valor;
}

function suavizar(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Transición suave de `a` a `b` según `x` (smoothstep). */
function fundir(a: number, b: number, x: number): number {
  return suavizar(limitar((x - a) / (b - a), 0, 1));
}

/** Hash determinista de una coordenada -> [0, 1). */
function hash(x: number, y: number, semilla: number): number {
  let h =
    (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(semilla, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Ruido de valor 2D con envoltura: la retícula se repite en los bordes,
 * por eso `frecuenciaX` y `frecuenciaY` deben ser enteros.
 */
function ruido(
  x: number,
  y: number,
  frecuenciaX: number,
  frecuenciaY: number,
  semilla: number,
): number {
  const fx = x * frecuenciaX;
  const fy = y * frecuenciaY;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = suavizar(fx - x0);
  const ty = suavizar(fy - y0);
  const ix0 = ((x0 % frecuenciaX) + frecuenciaX) % frecuenciaX;
  const iy0 = ((y0 % frecuenciaY) + frecuenciaY) % frecuenciaY;
  const ix1 = (ix0 + 1) % frecuenciaX;
  const iy1 = (iy0 + 1) % frecuenciaY;
  const a = hash(ix0, iy0, semilla);
  const b = hash(ix1, iy0, semilla);
  const c = hash(ix0, iy1, semilla);
  const d = hash(ix1, iy1, semilla);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** Varias octavas de ruido envolvente (frecuencias enteras). */
function ruidoFractal(
  x: number,
  y: number,
  frecuenciaX: number,
  frecuenciaY: number,
  octavas: number,
  semilla: number,
): number {
  let suma = 0;
  let amplitud = 1;
  let normalizacion = 0;
  let fx = frecuenciaX;
  let fy = frecuenciaY;
  for (let i = 0; i < octavas; i++) {
    suma += ruido(x, y, fx, fy, semilla + i * 1013) * amplitud;
    normalizacion += amplitud;
    amplitud *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return suma / normalizacion;
}

// =====================================================================
// 2. MAPAS PROCEDURALES DE CORRIENTE
// =====================================================================

/**
 * Genera los tres mapas de la corriente: agua profunda oscura, vetas
 * turquesa alargadas aguas abajo y crestas de espuma blanca. Todos
 * salen del mismo campo de alturas y son envolventes en ambos ejes.
 */
export function crearMapasCorriente(tamano: number = PARAMETROS_CORRIENTE.tamanoTextura): MapasCorriente {
  if (!Number.isInteger(tamano) || tamano < 8) {
    throw new Error(`El tamano de la textura de corriente debe ser un entero >= 8 (recibido: ${tamano}).`);
  }
  const total = tamano * tamano;
  const color = new Uint8Array(total * 4);
  const normal = new Uint8Array(total * 4);
  const rugosidad = new Uint8Array(total * 4);
  const altura = new Float32Array(total);

  // --- Pasada 1: color, rugosidad y campo de alturas ---
  for (let y = 0; y < tamano; y++) {
    const v = y / tamano;
    // Curvatura suave de las vetas (solo depende de v: sigue siendo
    // periódica al envolver u y v).
    const curva = 0.06 * Math.sin(2 * Math.PI * (v + 0.15)) + 0.03 * Math.sin(4 * Math.PI * v + 1.3);
    for (let x = 0; x < tamano; x++) {
      const u = x / tamano;
      // `filamento`: muchas variaciones a lo ancho y pocas a lo largo
      // => vetas alargadas en el sentido de la corriente (u).
      const filamento = ruidoFractal(u + curva, v, 2, 16, 3, 211);
      // `turbo`: remolinos más redondos que rompen la corriente.
      const turbo = ruidoFractal(u, v, 4, 12, 4, 97);
      const h = 0.55 * turbo + 0.45 * filamento;
      const indice = y * tamano + x;
      altura[indice] = h;

      const luz = fundir(0.45, 0.85, filamento) * (0.35 + 0.65 * turbo);
      const cresta = fundir(0.62, 0.9, turbo) * fundir(0.42, 0.78, filamento);
      const otraCresta = fundir(0.74, 0.94, filamento) * fundir(0.46, 0.74, turbo);
      const espuma = Math.min(1, Math.max(cresta, otraCresta) * 1.15);

      // Agua profunda (azul petróleo) -> agua removida -> veta clara -> espuma.
      const profundo = fundir(0.2, 0.8, turbo);
      let r = 6 + 18 * profundo;
      let g = 38 + 54 * profundo;
      let b = 54 + 62 * profundo;
      const brillo = 0.55 * luz;
      r += (86 - r) * brillo;
      g += (172 - g) * brillo;
      b += (186 - b) * brillo;
      r += (238 - r) * espuma;
      g += (250 - g) * espuma;
      b += (255 - b) * espuma;

      const base = indice * 4;
      color[base] = Math.round(limitar(r, 0, 255));
      color[base + 1] = Math.round(limitar(g, 0, 255));
      color[base + 2] = Math.round(limitar(b, 0, 255));
      color[base + 3] = 255;

      // El agua es brillante (rugosidad baja) y la espuma mate.
      const rug = limitar(0.14 + 0.14 * luz + 0.58 * espuma, 0, 1);
      const gris = Math.round(rug * 255);
      rugosidad[base] = gris;
      rugosidad[base + 1] = gris;
      rugosidad[base + 2] = gris;
      rugosidad[base + 3] = 255;
    }
  }

  // --- Pasada 2: normales a partir del gradiente periódico del campo ---
  const fuerza = 5;
  for (let y = 0; y < tamano; y++) {
    const yAnterior = (y + tamano - 1) % tamano;
    const ySiguiente = (y + 1) % tamano;
    for (let x = 0; x < tamano; x++) {
      const xAnterior = (x + tamano - 1) % tamano;
      const xSiguiente = (x + 1) % tamano;
      const dx = (altura[y * tamano + xSiguiente]! - altura[y * tamano + xAnterior]!) * fuerza;
      const dy = (altura[ySiguiente * tamano + x]! - altura[yAnterior * tamano + x]!) * fuerza;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const base = (y * tamano + x) * 4;
      normal[base] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      normal[base + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      normal[base + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      normal[base + 3] = 255;
    }
  }

  return { tamano, color, normal, rugosidad };
}

/**
 * Avanza la fase de la corriente (0..1) un intervalo `dt` de segundos.
 * La fase crece siempre en el sentido de avance del río.
 */
export function avanzarFaseCorriente(
  fase: number,
  dt: number,
  velocidad: number = PARAMETROS_CORRIENTE.velocidad,
  metrosPorTesela: number = PARAMETROS_CORRIENTE.metrosPorTesela,
): number {
  if (!Number.isFinite(dt) || dt <= 0) {
    return fase;
  }
  const avance = (dt * velocidad) / metrosPorTesela;
  return (((fase + avance) % 1) + 1) % 1;
}

// =====================================================================
// 3. UV DEL RÍO A PARTIR DE LA GEOMETRÍA REAL
// =====================================================================

interface PuntoXZ {
  readonly x: number;
  readonly z: number;
}

interface FilaRio {
  readonly y: number;
  readonly puntos: readonly PuntoXZ[];
}

/**
 * Reconstruye la línea central del río a partir de las filas de
 * vértices de la malla real. Las filas limpias tienen exactamente dos
 * posiciones únicas (orilla izquierda y derecha). La fila de cabecera
 * (con el abanico) puede tener más: su centro se extrapola con las dos
 * filas limpias siguientes, ya que las filas avanzan de forma uniforme
 * en `t` y el nivel del agua es lineal en `t`.
 */
function extraerLineaCentral(geometria: THREE.BufferGeometry): PuntoXZ[] {
  const posicion = geometria.getAttribute('position');
  if (posicion === undefined) {
    return [];
  }
  const filas = new Map<number, Map<string, PuntoXZ>>();
  for (let i = 0; i < posicion.count; i++) {
    const x = posicion.getX(i);
    const y = posicion.getY(i);
    const z = posicion.getZ(i);
    const claveY = Math.round(y * 1e4);
    let fila = filas.get(claveY);
    if (fila === undefined) {
      fila = new Map<string, PuntoXZ>();
      filas.set(claveY, fila);
    }
    fila.set(`${Math.round(x * 1e4)},${Math.round(z * 1e4)}`, { x, z });
  }

  const ordenadas: FilaRio[] = [...filas.entries()]
    .map(([claveY, puntos]) => ({
      y: claveY / 1e4,
      puntos: [...puntos.values()],
    }))
    .sort((a, b) => b.y - a.y);
  if (ordenadas.length === 0) {
    return [];
  }

  const centroDe = (puntos: readonly PuntoXZ[]): PuntoXZ => {
    let x = 0;
    let z = 0;
    for (const p of puntos) {
      x += p.x;
      z += p.z;
    }
    return { x: x / puntos.length, z: z / puntos.length };
  };

  const limpias = ordenadas.filter((fila) => fila.puntos.length === 2);
  const centros: PuntoXZ[] = [];
  const primera = ordenadas[0]!;
  if (primera.puntos.length === 2) {
    // Sin cabecera en abanico: todas las filas limpias ya forman la línea.
    for (const fila of limpias) {
      centros.push(centroDe(fila.puntos));
    }
    return centros;
  }

  // Cabecera con más de dos vértices: extrapolar su centro desde las
  // dos primeras filas limpias (las de Y inmediatamente inferior).
  const primeraLimpia = limpias[0];
  const segundaLimpia = limpias[1];
  if (primeraLimpia === undefined || segundaLimpia === undefined) {
    return [];
  }
  const c1 = centroDe(primeraLimpia.puntos);
  const c2 = centroDe(segundaLimpia.puntos);
  const denominador = primeraLimpia.y - segundaLimpia.y;
  const factor =
    Math.abs(denominador) > 1e-9 ? (primera.y - primeraLimpia.y) / denominador : 1;
  centros.push({
    x: c1.x + (c1.x - c2.x) * factor,
    z: c1.z + (c1.z - c2.z) * factor,
  });
  for (const fila of limpias) {
    centros.push(centroDe(fila.puntos));
  }
  return centros;
}

/**
 * Genera las UV de corriente de la malla del río:
 *   u = longitud de arco aguas abajo / metrosPorTesela
 *   v = distancia lateral / metrosPorTesela
 * La cabecera (detrás de la primera fila) recibe u negativo, de modo
 * que la corriente continúa sin costura por el abanico.
 *
 * @returns true si se generaron las UV; false si la malla no tenía una
 *   línea central reconocible.
 */
export function generarUvsCorrienteRio(
  geometria: THREE.BufferGeometry,
  metrosPorTesela: number = PARAMETROS_CORRIENTE.metrosPorTesela,
): boolean {
  const posicion = geometria.getAttribute('position');
  if (posicion === undefined) {
    return false;
  }
  const centros = extraerLineaCentral(geometria);
  if (centros.length < 2) {
    return false;
  }

  interface Segmento {
    readonly ax: number;
    readonly az: number;
    readonly dx: number;
    readonly dz: number;
    readonly longitud: number;
    readonly inicio: number;
  }
  const segmentos: Segmento[] = [];
  let acumulado = 0;
  for (let i = 0; i < centros.length - 1; i++) {
    const a = centros[i]!;
    const b = centros[i + 1]!;
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const longitud = Math.hypot(vx, vz);
    if (longitud <= 1e-6) {
      continue;
    }
    segmentos.push({
      ax: a.x,
      az: a.z,
      dx: vx / longitud,
      dz: vz / longitud,
      longitud,
      inicio: acumulado,
    });
    acumulado += longitud;
  }
  if (segmentos.length === 0) {
    return false;
  }

  const uv = new Float32Array(posicion.count * 2);
  const ultimo = segmentos.length - 1;
  for (let i = 0; i < posicion.count; i++) {
    const px = posicion.getX(i);
    const pz = posicion.getZ(i);
    let mejorSegmento = 0;
    let mejorDistancia = Infinity;
    let mejorProyeccion = 0;
    let mejorDesvio = 0;

    for (let j = 0; j < segmentos.length; j++) {
      const s = segmentos[j]!;
      const ox = px - s.ax;
      const oz = pz - s.az;
      const proyeccion = ox * s.dx + oz * s.dz;
      const t = limitar(proyeccion / s.longitud, 0, 1);
      const ex = ox - s.dx * t * s.longitud;
      const ez = oz - s.dz * t * s.longitud;
      const distancia = ex * ex + ez * ez;
      if (distancia < mejorDistancia) {
        mejorDistancia = distancia;
        mejorSegmento = j;
        mejorProyeccion = proyeccion;
        mejorDesvio = ox * s.dz - oz * s.dx;
      }
    }

    const s = segmentos[mejorSegmento]!;
    let u = mejorProyeccion / s.longitud;
    if (mejorSegmento !== 0 && mejorSegmento !== ultimo) {
      u = limitar(u, 0, 1);
    }
    const arco = s.inicio + u * s.longitud;
    uv[2 * i] = arco / metrosPorTesela;
    uv[2 * i + 1] = mejorDesvio / metrosPorTesela;
  }

  geometria.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return true;
}

// =====================================================================
// 4. APLICACIÓN AL ESCENARIO Y ANIMACIÓN
// =====================================================================

function crearTexturaCorriente(
  datos: Uint8Array,
  tamano: number,
  anisotropia: number,
  esColor: boolean,
  nombre: string,
): THREE.DataTexture {
  const textura = new THREE.DataTexture(datos, tamano, tamano, THREE.RGBAFormat);
  textura.name = nombre;
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.RepeatWrapping;
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.anisotropy = anisotropia;
  if (esColor) {
    textura.colorSpace = THREE.SRGBColorSpace;
  }
  textura.needsUpdate = true;
  return textura;
}

/**
 * Aplica la corriente visual a las mallas de tipo `rio` del escenario.
 *
 * Solo se clona y modifica el material de esas mallas: el material del
 * mar (`tipo 'agua'`), el puente y el resto quedan intactos aunque
 * compartieran propiedades visuales con el río.
 */
export function crearCorrienteRio(
  escenario: Escenario,
  opciones: Partial<ParametrosCorriente> = {},
): CorrienteRio {
  const parametros: ParametrosCorriente = {
    ...PARAMETROS_CORRIENTE,
    ...opciones,
  };
  const mapas = crearMapasCorriente(parametros.tamanoTextura);
  const texturaColor = crearTexturaCorriente(
    mapas.color,
    mapas.tamano,
    parametros.anisotropia,
    true,
    'corriente_rio_color',
  );
  const texturaNormal = crearTexturaCorriente(
    mapas.normal,
    mapas.tamano,
    parametros.anisotropia,
    false,
    'corriente_rio_normal',
  );
  const texturaRugosidad = crearTexturaCorriente(
    mapas.rugosidad,
    mapas.tamano,
    parametros.anisotropia,
    false,
    'corriente_rio_rugosidad',
  );

  escenario.modelo.updateMatrixWorld(true);
  const clones = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  for (const elemento of escenario.porTipo('rio')) {
    elemento.objeto.traverse((hijo) => {
      if (!(hijo instanceof THREE.Mesh)) {
        return;
      }
      generarUvsCorrienteRio(hijo.geometry, parametros.metrosPorTesela);
      const originales = Array.isArray(hijo.material) ? hijo.material : [hijo.material];
      const reemplazos = originales.map((material) => {
        const existente = clones.get(material);
        if (existente !== undefined) {
          return existente;
        }
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          throw new Error(
            `El material "${material.name}" del río no es PBR (MeshStandardMaterial).`,
          );
        }
        const clon = material.clone();
        clon.name = `${material.name}_corriente`;
        // El color del material pasa a blanco: el mapa de color define
        // directamente el tono (agua oscura, vetas y espuma).
        clon.color.set(0xffffff);
        clon.map = texturaColor;
        clon.normalMap = texturaNormal;
        clon.normalScale = new THREE.Vector2(
          parametros.fuerzaNormal,
          parametros.fuerzaNormal,
        );
        // La rugosidad final viene del mapa (agua brillante, espuma mate).
        clon.roughness = 1;
        clon.roughnessMap = texturaRugosidad;
        clon.metalness = 0;
        clon.needsUpdate = true;
        clones.set(material, clon);
        return clon;
      });
      if (Array.isArray(hijo.material)) {
        hijo.material = reemplazos;
      } else {
        hijo.material = reemplazos[0]!;
      }
    });
  }

  const texturas: THREE.DataTexture[] = [texturaColor, texturaNormal, texturaRugosidad];
  let fase = 0;

  return {
    get desplazamiento(): number {
      return -fase;
    },
    actualizar(dt: number): void {
      if (!Number.isFinite(dt) || dt <= 0) {
        return;
      }
      fase = avanzarFaseCorriente(
        fase,
        dt,
        parametros.velocidad,
        parametros.metrosPorTesela,
      );
      // u crece aguas abajo: desplazar la muestra hacia -u hace que el
      // dibujo (vetas y espuma) avance hacia +u, es decir, río abajo.
      const offset = -fase;
      for (const textura of texturas) {
        textura.offset.x = offset;
      }
    },
  };
}
