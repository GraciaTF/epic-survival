import * as THREE from 'three';
import type { Escenario } from './escenario';

/*
 * Texturas procedurales comunes para los escenarios de Epic Survival.
 *
 * Todo se genera con Canvas2D en tiempo de ejecución: no se descarga ni
 * se usa ningún recurso externo.
 *
 * Cada textura parte de UN campo de alturas (un único dibujo) y de él se
 * derivan los tres mapas PBR en una sola pasada de píxel:
 *
 *   color     -> modula el color original del material (no lo sustituye);
 *                se almacena en lineal y con la media ajustada para
 *                conservar el tono base del material
 *   normal    -> gradiente de ese mismo campo (Sobel con envoltura)
 *   rugosidad -> valor derivado de ese mismo campo (se multiplica por la
 *                rugosidad original del material)
 *
 * Como los tres salen del mismo array, representan el mismo dibujo por
 * construcción: sus detalles coinciden píxel a píxel y no pueden
 * desincronizarse.
 *
 * El dibujo es envolvente (los bordes opuestos encajan), así que las
 * texturas se repiten con RepeatWrapping para cubrir superficies
 * grandes sin estirarse.
 *
 * Para usar una textura en otro escenario basta con definir un campo de
 * alturas, una función de color y una de rugosidad (DefinicionTextura)
 * y llamar a generarMapas(); el resto del módulo es genérico.
 *
 * Nota sobre las UV: el GLB no incluye coordenadas UV (jungla.py no
 * genera capas de UV y exporta con export_texcoords=False), así que
 * este módulo las crea al cargar, sin tocar Blender ni el archivo
 * exportado. Ver generarUvPlano() y generarUvCilindrico().
 */

// =====================================================================
// 1. CONSTANTES
// =====================================================================

/** Metros que abarca una tesela de tierra (terreno). */
const TEJIDO_TIERRA_METROS = 4;

/** Metros que abarca una tesela de corteza (troncos). */
const TEJIDO_CORTEZA_METROS = 1;

/** Nivel de anisotropía pedido a la tarjeta gráfica (nítido en diagonal). */
const ANISOTROPIA = 8;

/** Tolerancia en metros al soldar vértices para buscar piezas sueltas. */
const TOLERANCIA_SOLDADURA = 1e-3;

/** Materiales del terreno que reciben la textura de tierra. */
const MATERIALES_TIERRA: ReadonlySet<string> = new Set<string>(['tierra', 'hierba']);

/**
 * Material de los troncos. Es el convenio de la "solución A" del paso 2:
 * dentro de un árbol, la parte que colisiona (y la que es tronco) se
 * distingue por este material, no por el nombre del objeto.
 */
const MATERIAL_TRONCO = 'tronco';

/** Tamaño de los mapas, en píxeles. */
const TAMANO_TIERRA = 1024;
const TAMANO_CORTEZA = 512;

// =====================================================================
// 2. UTILIDADES MATEMÁTICAS
// =====================================================================

/** Fuerza un valor al intervalo indicado. */
function limitar(valor: number, min: number, max: number): number {
  return valor < min ? min : valor > max ? max : valor;
}

/**
 * Desplaza un delta al intervalo [-0.5, 0.5]: distancia corta entre dos
 * coordenadas de una textura que se repite (por ejemplo, 0.02 - 0.98 da
 * 0.04, no -0.96).
 */
function desenvolver(delta: number): number {
  return delta - Math.round(delta);
}

/** Curva suave de 0 a 1 (los pies de la mesa). */
function suavizar(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Transición suave de `a` a `b` según el valor `x` (tipo smoothstep). */
function fundir(a: number, b: number, x: number): number {
  return suavizar(limitar((x - a) / (b - a), 0, 1));
}

/** Generador pseudoaleatorio determinista (mulberry32). */
function crearAleatorio(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
 * por eso `frecuencia` debe ser un entero. Devuelve valores en [0, 1).
 */
function ruido(x: number, y: number, frecuenciaX: number, frecuenciaY: number, semilla: number): number {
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

/**
 * Varias octavas de ruido envolvente. `frecuenciaX` y `frecuenciaY`
 * deben ser enteros: se duplican en cada octava, así que se mantienen.
 */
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
// 3. CAMPO DE ALTURAS (el dibujo del que salen los tres mapas)
// =====================================================================

/** Superficie de alturas sobre la que se dibuja una textura. */
interface Campo {
  /** Lado del campo, en píxeles (cuadrado). */
  readonly tamano: number;
  /** Alturas normalizadas a [0, 1], tamaño `tamano * tamano`. */
  readonly alturas: Float32Array;
  /** Rellena todo el campo con una función de la posición (u, v). */
  rellenar(dibujo: (u: number, v: number) => number): void;
  /** Añade una mancha elíptica abombada (piedra, bulto). */
  mancha(cx: number, cy: number, rx: number, ry: number, altura: number): void;
  /** Excava una línea de grosor dado (grieta, veta profunda). */
  grieta(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    grosor: number,
    profundidad: number,
  ): void;
}

function crearCampo(tamano: number): Campo {
  const alturas = new Float32Array(tamano * tamano);

  /** Índice lineal con envoltura (la textura se repite en los bordes). */
  const indice = (x: number, y: number): number => {
    const columna = ((x % tamano) + tamano) % tamano;
    const fila = ((y % tamano) + tamano) % tamano;
    return fila * tamano + columna;
  };

  return {
    tamano,
    alturas,

    rellenar(dibujo) {
      for (let y = 0; y < tamano; y++) {
        const v = y / tamano;
        const fila = y * tamano;
        for (let x = 0; x < tamano; x++) {
          alturas[fila + x] = dibujo(x / tamano, v);
        }
      }
    },

    mancha(cx, cy, rx, ry, altura) {
      const x0 = Math.floor((cx - rx) * tamano);
      const x1 = Math.ceil((cx + rx) * tamano);
      const y0 = Math.floor((cy - ry) * tamano);
      const y1 = Math.ceil((cy + ry) * tamano);
      for (let y = y0; y <= y1; y++) {
        const dy = desenvolver(y / tamano - cy) / ry;
        for (let x = x0; x <= x1; x++) {
          const dx = desenvolver(x / tamano - cx) / rx;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 1) {
            continue;
          }
          const i = indice(x, y);
          // Perfil abombado: máximo en el centro, cero en el borde.
          const relieve = 1 - d2;
          alturas[i] = alturas[i]! + altura * relieve * relieve;
        }
      }
    },

    grieta(x0, y0, x1, y1, grosor, profundidad) {
      const ex = x1 - x0;
      const ey = y1 - y0;
      const longitud2 = ex * ex + ey * ey;
      if (longitud2 === 0) {
        return;
      }
      const bx0 = Math.min(x0, x1) - grosor;
      const bx1 = Math.max(x0, x1) + grosor;
      const by0 = Math.min(y0, y1) - grosor;
      const by1 = Math.max(y0, y1) + grosor;
      for (let y = Math.floor(by0 * tamano); y <= Math.ceil(by1 * tamano); y++) {
        const dy = desenvolver(y / tamano - y0);
        for (let x = Math.floor(bx0 * tamano); x <= Math.ceil(bx1 * tamano); x++) {
          const dx = desenvolver(x / tamano - x0);
          // Distancia del píxel al segmento (desarrollado).
          const t = limitar((dx * ex + dy * ey) / longitud2, 0, 1);
          const distancia = Math.hypot(dx - t * ex, dy - t * ey);
          if (distancia >= grosor) {
            continue;
          }
          const i = indice(x, y);
          const perfil = fundir(grosor, 0, distancia);
          alturas[i] = alturas[i]! - profundidad * perfil;
        }
      }
    },
  };
}

// =====================================================================
// 4. GENERACIÓN DE LOS TRES MAPAS
// =====================================================================

/** Los tres mapas PBR de un material, coherentes entre sí. */
export interface MapasTextura {
  /** Mapa de color (modula el color original del material). */
  color: THREE.CanvasTexture;
  /** Mapa de normales. */
  normal: THREE.CanvasTexture;
  /** Mapa de rugosidad (Three.js lee su canal verde). */
  rugosidad: THREE.CanvasTexture;
}

/** Descripción de una textura procedurale reutilizable. */
interface DefinicionTextura {
  /** Lado del mapa, en píxeles (cuadrado). */
  readonly tamano: number;
  /** Semilla: con la misma semilla sale siempre el mismo dibujo. */
  readonly semilla: number;
  /** Metros que abarca una tesela (controla la repetición). */
  readonly metrosPorTejido: number;
  /** Fuerza del relieve al convertir alturas en normales. */
  readonly intensidadNormal: number;
  /**
   * Media objetivo del mapa de color, en lineal (por ejemplo 0.96).
   * Se aplica automáticamente al final: el dibujo se escalona para que
   * su media coincida, sin recortar los valores por encima de 1.
   */
  readonly mediaColor: number;
  /**
   * Techo suave del color (0..1): por debajo no actúa y por encima
   * acerca el valor a 1 sin recortar. Cada textura fija su techo para
   * que el resto de mapas no cambien al ajustar uno.
   */
  readonly techoColor: number;
  /** Dibuja el campo de alturas. */
  construir(campo: Campo): void;
  /**
   * Escribe en `salida` el color de modulación (r, g, b) en **lineal**
   * (intervalo 0..1) para una altura y un matiz dados. Rodea el valor 1
   * para no alterar el tono original del material; la media final se
   * ajusta a `mediaColor`.
   */
  color(altura: number, matiz: number, salida: Float32Array): void;
  /** Rugosidad del píxel en [0, 1]; se multiplica por la del material. */
  rugosidad(altura: number, grano: number): number;
}

/** Crea un lienzo cuadrado de `tamano` píxeles. */
function crearLienzo(tamano: number): { lienzo: HTMLCanvasElement; contexto: CanvasRenderingContext2D } {
  const lienzo = document.createElement('canvas');
  lienzo.width = tamano;
  lienzo.height = tamano;
  const contexto = lienzo.getContext('2d');
  if (contexto === null) {
    throw new Error('No se pudo crear el contexto 2D para la textura.');
  }
  return { lienzo, contexto };
}

/** Convierte un lienzo en textura repetible y con anisotropía. */
function crearTextura(
  lienzo: HTMLCanvasElement,
  metrosPorTejido: number,
): THREE.CanvasTexture {
  const textura = new THREE.CanvasTexture(lienzo);
  // Los tres mapas guardan valores lineales: el color de modulación se
  // autoriza directamente en lineal (sin codificación sRGB), así que
  // ningún mapa lleva espacio de color.
  textura.colorSpace = THREE.NoColorSpace;
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.RepeatWrapping;
  // uv está en metros: 1/tesela hace que el dibujo se repita cada
  // `metrosPorTejido` metros, sin estirarse.
  textura.repeat.set(1 / metrosPorTejido, 1 / metrosPorTejido);
  textura.anisotropy = ANISOTROPIA;
  // Mipmaps y filtro lineal vienen por defecto en CanvasTexture.
  return textura;
}

/**
 * Tope suave para el color: por debajo de `techo` no hace nada;
 * por encima acerca el valor a 1 sin recortarlo (así no se pierde el
 * detalle de los píxeles claros ni se crea asimetría en los tonos).
 */
function limitarColor(valor: number, techo: number): number {
  if (valor <= techo) {
    return valor;
  }
  const ancho = 1 - techo;
  return techo + ancho * (1 - Math.exp(-(valor - techo) / ancho));
}

/**
 * Ajusta la media del color de modulación a `mediaObjetivo`, escalando
 * los valores y aplicando el tope suave `techo`. Como el escalado sube
 * también la media, se repite hasta converger (normalmente en dos
 * pasadas).
 */
function normalizarColor(
  datos: Float32Array,
  mediaObjetivo: number,
  techo: number,
): void {
  for (let intento = 0; intento < 8; intento++) {
    let suma = 0;
    for (let i = 0; i < datos.length; i++) {
      suma += datos[i]!;
    }
    const escala = mediaObjetivo / (suma / datos.length);
    let nuevaSuma = 0;
    for (let i = 0; i < datos.length; i++) {
      const valor = limitarColor(datos[i]! * escala, techo);
      datos[i] = valor;
      nuevaSuma += valor;
    }
    if (Math.abs(nuevaSuma / datos.length - mediaObjetivo) < 0.001) {
      break;
    }
  }
}

/**
 * Genera los tres mapas de una textura procedurale a partir de su
 * definición. Todos salen del mismo campo de alturas.
 */
function generarMapas(definicion: DefinicionTextura): MapasTextura {
  const { tamano, semilla, metrosPorTejido, intensidadNormal } = definicion;
  const campo = crearCampo(tamano);
  definicion.construir(campo);
  const { alturas } = campo;

  const lienzoColor = crearLienzo(tamano);
  const lienzoNormal = crearLienzo(tamano);
  const lienzoRugosidad = crearLienzo(tamano);
  const imagenColor = lienzoColor.contexto.createImageData(tamano, tamano);
  const imagenNormal = lienzoNormal.contexto.createImageData(tamano, tamano);
  const imagenRugosidad = lienzoRugosidad.contexto.createImageData(tamano, tamano);

  const salida = new Float32Array(3);
  // El color se calcula en lineal a float y se normaliza al final.
  const colorLineal = new Float32Array(tamano * tamano * 3);

  for (let y = 0; y < tamano; y++) {
    const v = y / tamano;
    const fila = y * tamano;
    for (let x = 0; x < tamano; x++) {
      const u = x / tamano;
      const i = fila + x;
      const altura = alturas[i]!;
      // Matiz suave (manchas de color) y grano fino por píxel.
      const matiz = ruidoFractal(u, v, 48, 48, 2, semilla + 55);
      const grano = hash(x, y, semilla + 313);

      // --- Color (lineal; se escribe al byte tras normalizar) ---
      definicion.color(altura, matiz, salida);
      colorLineal[3 * i] = salida[0]!;
      colorLineal[3 * i + 1] = salida[1]!;
      colorLineal[3 * i + 2] = salida[2]!;
      const p = i * 4;

      // --- Normal (Sobel sobre el mismo campo, con envoltura) ---
      const izquierda = alturas[fila + ((x - 1 + tamano) % tamano)]!;
      const derecha = alturas[fila + ((x + 1) % tamano)]!;
      const arriba = alturas[((y - 1 + tamano) % tamano) * tamano + x]!;
      const abajo = alturas[((y + 1) % tamano) * tamano + x]!;
      // La imagen crece hacia abajo y flipY invierte V al subirla, así
      // que el gradiente vertical se toma al revés.
      const nx = (izquierda - derecha) * intensidadNormal;
      const ny = (abajo - arriba) * intensidadNormal;
      const inversa = 1 / Math.hypot(nx, ny, 1);
      imagenNormal.data[p] = (nx * inversa * 0.5 + 0.5) * 255;
      imagenNormal.data[p + 1] = (ny * inversa * 0.5 + 0.5) * 255;
      imagenNormal.data[p + 2] = (inversa * 0.5 + 0.5) * 255;
      imagenNormal.data[p + 3] = 255;

      // --- Rugosidad (Three.js usa el canal verde) ---
      const rugosidad = limitar(definicion.rugosidad(altura, grano), 0, 1) * 255;
      imagenRugosidad.data[p] = rugosidad;
      imagenRugosidad.data[p + 1] = rugosidad;
      imagenRugosidad.data[p + 2] = rugosidad;
      imagenRugosidad.data[p + 3] = 255;
    }
  }

  // --- Color: media ajustada al objetivo y volcado a bytes ---
  normalizarColor(colorLineal, definicion.mediaColor, definicion.techoColor);
  for (let i = 0; i < tamano * tamano; i++) {
    const p = i * 4;
    imagenColor.data[p] = colorLineal[3 * i]! * 255;
    imagenColor.data[p + 1] = colorLineal[3 * i + 1]! * 255;
    imagenColor.data[p + 2] = colorLineal[3 * i + 2]! * 255;
    imagenColor.data[p + 3] = 255;
  }

  lienzoColor.contexto.putImageData(imagenColor, 0, 0);
  lienzoNormal.contexto.putImageData(imagenNormal, 0, 0);
  lienzoRugosidad.contexto.putImageData(imagenRugosidad, 0, 0);

  return {
    color: crearTextura(lienzoColor.lienzo, metrosPorTejido),
    normal: crearTextura(lienzoNormal.lienzo, metrosPorTejido),
    rugosidad: crearTextura(lienzoRugosidad.lienzo, metrosPorTejido),
  };
}

// =====================================================================
// 5. TEXTURAS DEL PROYECTO
// =====================================================================

/**
 * Tierra natural: irregularidades, pequeñas piedras y grietas.
 *
 * El color modula el marrón original del material `tierra` y el verde
 * original de `hierba`: los tonos base no cambian, solo ganan detalle.
 */
export function crearTexturaTierra(): MapasTextura {
  const semilla = 4211;
  return generarMapas({
    tamano: TAMANO_TIERRA,
    semilla,
    metrosPorTejido: TEJIDO_TIERRA_METROS,
    intensidadNormal: 10,
    // Media en lineal: casi 1 para conservar el tono original del
    // material, con margen por encima para las zonas claras (piedras).
    mediaColor: 0.96,
    // Techo alto: solo las piedras y crestas más claras se acercan a 1.
    techoColor: 0.99,

    construir(campo) {
      // Base irregular + grano fino. El grano usa una frecuencia
      // moderada (64) y una sola octava para que al acercar la cámara
      // no aparezca un patrón granulado, conservando piedras y grietas.
      campo.rellenar(
        (u, v) =>
          0.44 +
          0.32 * ruidoFractal(u, v, 8, 8, 4, semilla) +
          0.04 * (ruidoFractal(u, v, 64, 64, 1, semilla + 9) - 0.5),
      );
      const azar = crearAleatorio(semilla + 1);
      // Piedras: de 1,6 a 7 cm de radio sobre una tesela de 4 m.
      for (let i = 0; i < 90; i++) {
        const rx = 0.004 + azar() * 0.014;
        campo.mancha(azar(), azar(), rx, rx * (0.7 + azar() * 0.7), 0.1 + azar() * 0.22);
      }
      // Guijarros sueltos más pequeños.
      for (let i = 0; i < 60; i++) {
        const rx = 0.002 + azar() * 0.005;
        campo.mancha(azar(), azar(), rx, rx * (0.7 + azar() * 0.6), 0.06 + azar() * 0.12);
      }
      // Grietas de tierra seca.
      for (let i = 0; i < 12; i++) {
        const x0 = azar();
        const y0 = azar();
        const angulo = azar() * Math.PI * 2;
        const largo = 0.03 + azar() * 0.08;
        campo.grieta(
          x0,
          y0,
          x0 + Math.cos(angulo) * largo,
          y0 + Math.sin(angulo) * largo,
          0.003,
          0.1,
        );
      }
    },

    color(altura, matiz, salida) {
      const m = (matiz - 0.5) * 2;
      // Piedras y crestas: más claras y más neutras (grisáceas).
      const piedra = fundir(0.74, 0.96, altura);
      const neutro = 0.6 * piedra;
      // Color de modulación en lineal: rodea 1 para no cambiar el tono
      // original; la media la ajusta generarMapas a mediaColor. La
      // pendiente sobre la altura da contraste suficiente (zona clara y
      // oscura) sin manchar: la desviación objetivo es 2-3 %.
      const luminosidad = 0.96 + 0.35 * (altura - 0.6) + 0.045 * m;
      salida[0] = luminosidad * (1 + 0.04 * m) * (1 - neutro) + luminosidad * 1.06 * neutro;
      salida[1] = luminosidad * (1 + 0.01 * m) * (1 - neutro) + luminosidad * 1.03 * neutro;
      salida[2] = luminosidad * (1 - 0.05 * m) * (1 - neutro) + luminosidad * 0.99 * neutro;
    },

    rugosidad(altura, grano) {
      // Variación ligada al dibujo (valles y piedras) alrededor de
      // ~0.93; la rugosidad real del material (0.9) se conserva y
      // multiplica este mapa, así que todo sigue siendo mate. Manda el
      // relieve: las grietas (altura baja) son más mates y las piedras
      // (altura alta), algo más pulidas. El grano por píxel se reduce
      // para que la vista cercana no se vea granulada.
      const valle = fundir(0.6, 0.4, altura);
      const piedra = fundir(0.74, 0.96, altura);
      return 0.93 + 0.06 * valle - 0.06 * piedra + 0.004 * (grano - 0.5);
    },
  });
}

/**
 * Corteza de árbol: vetas verticales, grietas y placas.
 *
 * El color modula el marrón original del material `tronco`.
 */
export function crearTexturaCorteza(): MapasTextura {
  const semilla = 733;
  return generarMapas({
    tamano: TAMANO_CORTEZA,
    semilla,
    metrosPorTejido: TEJIDO_CORTEZA_METROS,
    intensidadNormal: 6,
    // Media en lineal: conserva el marrón original del material con
    // margen para las placas claras.
    mediaColor: 0.95,
    // Techo original de la corteza: se mantiene intacta.
    techoColor: 0.97,

    construir(campo) {
      // Vetas verticales: el ruido varía poco en Y y mucho en X.
      campo.rellenar(
        (u, v) =>
          0.47 +
          0.24 * (ruidoFractal(u, v, 12, 4, 3, semilla) - 0.5) +
          0.08 * (ruidoFractal(u, v, 64, 32, 2, semilla + 7) - 0.5),
      );
      const azar = crearAleatorio(semilla + 1);
      // Grietas largas, casi verticales.
      for (let i = 0; i < 16; i++) {
        const x0 = azar();
        const y0 = azar();
        const largo = 0.25 + azar() * 0.2;
        const inclinacion = (azar() - 0.5) * 0.12;
        campo.grieta(x0, y0, x0 + inclinacion, y0 + largo, 0.005 + azar() * 0.005, 0.14 + azar() * 0.1);
      }
      // Juntas cortas entre placas de corteza.
      for (let i = 0; i < 10; i++) {
        const x0 = azar();
        const y0 = azar();
        const largo = 0.04 + azar() * 0.1;
        campo.grieta(x0, y0, x0 + largo, y0 + (azar() - 0.5) * 0.04, 0.004, 0.08);
      }
    },

    color(altura, matiz, salida) {
      const m = (matiz - 0.5) * 2;
      // Lineal: rodea 1 para conservar el marrón original; la media la
      // ajusta generarMapas a mediaColor (0.95).
      const luminosidad = 0.83 + 0.2 * altura + 0.03 * m;
      salida[0] = luminosidad * (1 + 0.04 * m);
      salida[1] = luminosidad * (1 + 0.01 * m);
      salida[2] = luminosidad * (1 - 0.05 * m);
    },

    rugosidad(altura, grano) {
      // Variación sutil alrededor de ~0.97; la rugosidad original del
      // material (0.9) se conserva y multiplica este mapa. Manda el
      // relieve: las grietas profundas son más mates que las placas.
      const valle = fundir(0.55, 0.3, altura);
      return 0.95 + 0.045 * valle + 0.01 * (grano - 0.5);
    },
  });
}

// =====================================================================
// 6. COORDENADAS UV (el GLB no las trae: se generan al cargar)
// =====================================================================

/**
 * UV planar vista desde arriba: u = x y v = z, en metros.
 *
 * Al depender solo de la posición, los vértices duplicados por cara
 * reciben exactamente la misma UV: no hay desgarros ni costuras.
 * Vale para superficies de terreno (el acantilado vertical estira la
 * textura; con las pendientes suaves de la isla es aceptable).
 */
function generarUvPlano(geometria: THREE.BufferGeometry): void {
  if (geometria.hasAttribute('uv')) {
    return;
  }
  const posicion = geometria.getAttribute('position');
  if (posicion === undefined) {
    return;
  }
  const uv = new Float32Array(posicion.count * 2);
  for (let i = 0; i < posicion.count; i++) {
    uv[2 * i] = posicion.getX(i);
    uv[2 * i + 1] = posicion.getZ(i);
  }
  geometria.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * UV cilíndrica por pieza: cada trozo suelto de la malla (un tronco,
 * una rama) se envuelve alrededor de su propio eje más largo.
 *
 * El GLB no comparte vértices entre caras, así que primero se sueldan
 * por posición para encontrar las piezas reales. El dibujo depende solo
 * de la posición, por lo que los vértices duplicados reciben la misma
 * UV y no hay desgarros.
 *
 * El perímetro se ajusta a un número entero de teselas (`avance`), de
 * modo que la costura del cilindro cae justo en el borde de una tesela
 * y queda invisible con RepeatWrapping.
 */
function generarUvCilindrico(geometria: THREE.BufferGeometry, metrosPorTejido: number): void {
  if (geometria.hasAttribute('uv')) {
    return;
  }
  const posicion = geometria.getAttribute('position');
  if (posicion === undefined) {
    return;
  }
  const total = posicion.count;

  // --- 1) Seldar vértices por posición ---
  const raiz = new Int32Array(total);
  const identificadores = new Map<string, number>();
  const padre: number[] = [];
  const buscar = (a: number): number => {
    let raizA = a;
    while (padre[raizA] !== raizA) {
      padre[raizA] = padre[padre[raizA]!]!;
      raizA = padre[raizA]!;
    }
    return raizA;
  };
  const unir = (a: number, b: number): void => {
    const ra = buscar(a);
    const rb = buscar(b);
    if (ra !== rb) {
      padre[rb] = ra;
    }
  };

  for (let i = 0; i < total; i++) {
    const qx = Math.round(posicion.getX(i) / TOLERANCIA_SOLDADURA);
    const qy = Math.round(posicion.getY(i) / TOLERANCIA_SOLDADURA);
    const qz = Math.round(posicion.getZ(i) / TOLERANCIA_SOLDADURA);
    const clave = `${qx},${qy},${qz}`;
    let id = identificadores.get(clave);
    if (id === undefined) {
      id = padre.length;
      padre.push(id);
      identificadores.set(clave, id);
    }
    raiz[i] = id;
  }

  // --- 2) Unir los tres vértices de cada triángulo ---
  const indice = geometria.getIndex();
  const unirTriangulo = (a: number, b: number, c: number): void => {
    unir(raiz[a]!, raiz[b]!);
    unir(raiz[a]!, raiz[c]!);
  };
  if (indice !== null) {
    for (let t = 0; t + 2 < indice.count; t += 3) {
      unirTriangulo(indice.getX(t), indice.getX(t + 1), indice.getX(t + 2));
    }
  } else {
    for (let t = 0; t + 2 < total; t += 3) {
      unirTriangulo(t, t + 1, t + 2);
    }
  }

  // --- 3) Agrupar los vértices de cada pieza ---
  const grupos = new Map<number, number[]>();
  for (let i = 0; i < total; i++) {
    const raizI = buscar(raiz[i]!);
    const grupo = grupos.get(raizI);
    if (grupo === undefined) {
      grupos.set(raizI, [i]);
    } else {
      grupo.push(i);
    }
  }

  // --- 4) Envolver cada pieza en su propio cilindro ---
  const uv = new Float32Array(total * 2);
  for (const vertices of grupos.values()) {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let sumaX = 0;
    let sumaY = 0;
    let sumaZ = 0;
    for (const i of vertices) {
      const x = posicion.getX(i);
      const y = posicion.getY(i);
      const z = posicion.getZ(i);
      sumaX += x;
      sumaY += y;
      sumaZ += z;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const centroX = sumaX / vertices.length;
    const centroY = sumaY / vertices.length;
    const centroZ = sumaZ / vertices.length;

    // Eje más largo de la pieza y los otros dos como base.
    const anchoX = maxX - minX;
    const anchoY = maxY - minY;
    const anchoZ = maxZ - minZ;
    let ejeX: number;
    let ejeY: number;
    let ejeZ: number;
    let base1X: number;
    let base1Y: number;
    let base1Z: number;
    let base2X: number;
    let base2Y: number;
    let base2Z: number;
    if (anchoY >= anchoX && anchoY >= anchoZ) {
      ejeX = 0;
      ejeY = 1;
      ejeZ = 0;
      base1X = 1;
      base1Y = 0;
      base1Z = 0;
      base2X = 0;
      base2Y = 0;
      base2Z = 1;
    } else if (anchoX >= anchoZ) {
      ejeX = 1;
      ejeY = 0;
      ejeZ = 0;
      base1X = 0;
      base1Y = 0;
      base1Z = 1;
      base2X = 0;
      base2Y = 1;
      base2Z = 0;
    } else {
      ejeX = 0;
      ejeY = 0;
      ejeZ = 1;
      base1X = 1;
      base1Y = 0;
      base1Z = 0;
      base2X = 0;
      base2Y = 1;
      base2Z = 0;
    }

    // Radio medio: fija cuántas teselas caben en el perímetro.
    let radio = 0;
    for (const i of vertices) {
      const dx = posicion.getX(i) - centroX;
      const dy = posicion.getY(i) - centroY;
      const dz = posicion.getZ(i) - centroZ;
      radio += Math.hypot(dx * base1X + dy * base1Y + dz * base1Z, dx * base2X + dy * base2Y + dz * base2Z);
    }
    radio /= vertices.length;
    const teselas = Math.max(1, Math.round((2 * Math.PI * radio) / metrosPorTejido));
    // Avance en metros por radián: al dar la vuelta completa (2π) se
    // recorre un número entero de teselas.
    const avance = (teselas * metrosPorTejido) / (2 * Math.PI);

    for (const i of vertices) {
      const dx = posicion.getX(i) - centroX;
      const dy = posicion.getY(i) - centroY;
      const dz = posicion.getZ(i) - centroZ;
      const base1 = dx * base1X + dy * base1Y + dz * base1Z;
      const base2 = dx * base2X + dy * base2Y + dz * base2Z;
      const altura = dx * ejeX + dy * ejeY + dz * ejeZ;
      uv[2 * i] = Math.atan2(base2, base1) * avance;
      uv[2 * i + 1] = altura;
    }
  }

  geometria.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// =====================================================================
// 7. APLICACIÓN AL ESCENARIO
// =====================================================================

/** Devuelve los materiales de una malla (también si es un array). */
function materialesDe(malla: THREE.Mesh): THREE.Material[] {
  return Array.isArray(malla.material) ? malla.material : [malla.material];
}

/** Asigna los tres mapas a un material PBR, sin tocar el resto. */
function aplicarMapas(material: THREE.Material, mapas: MapasTextura): void {
  if (!(material instanceof THREE.MeshStandardMaterial)) {
    throw new Error(`El material "${material.name}" no es PBR (MeshStandardMaterial).`);
  }
  material.map = mapas.color;
  material.normalMap = mapas.normal;
  material.roughnessMap = mapas.rugosidad;
  // Se recompila el material porque ahora usa mapas.
  material.needsUpdate = true;
}

/**
 * Textura de tierra en los materiales `tierra` y `hierba` del terreno.
 *
 * `arena` y `roca` (también del terreno) no se tocan: ni UV ni mapas.
 * Como solo se modifican materiales propios del terreno, no puede
 * afectar a otros elementos.
 */
function aplicarTierra(escenario: Escenario, mapas: MapasTextura): void {
  for (const elemento of escenario.porTipo('terreno')) {
    elemento.objeto.traverse((objeto) => {
      if (!(objeto instanceof THREE.Mesh)) {
        return;
      }
      const objetivo = materialesDe(objeto).filter((material) =>
        MATERIALES_TIERRA.has(material.name),
      );
      if (objetivo.length === 0) {
        return;
      }
      generarUvPlano(objeto.geometry);
      for (const material of objetivo) {
        aplicarMapas(material, mapas);
      }
    });
  }
}

/**
 * Corteza en los troncos de los árboles en pie (decorativos y caíbles).
 *
 * El material `tronco` del GLB está compartido con `raices_decorativas`
 * y `troncos_decorativos`, que no deben texturizarse: por eso se trabaja
 * sobre una copia del material y solo se asigna a los troncos de los
 * árboles. El material original queda intacto para el resto.
 */
function aplicarCorteza(escenario: Escenario, mapas: MapasTextura): void {
  const arboles = [...escenario.porTipo('arbol'), ...escenario.porTipo('arbol_caidible')];
  /** Copia del material `tronco` que sí lleva textura (una sola). */
  let materialArboles: THREE.MeshStandardMaterial | undefined;

  for (const elemento of arboles) {
    elemento.objeto.traverse((objeto) => {
      if (!(objeto instanceof THREE.Mesh)) {
        return;
      }
      const materiales = materialesDe(objeto);
      if (!materiales.some((material) => material.name === MATERIAL_TRONCO)) {
        return; // Hojas u otras partes del árbol.
      }
      generarUvCilindrico(objeto.geometry, TEJIDO_CORTEZA_METROS);

      if (materialArboles === undefined) {
        const original = materiales.find((material) => material.name === MATERIAL_TRONCO);
        if (!(original instanceof THREE.MeshStandardMaterial)) {
          throw new Error('El material "tronco" no es PBR (MeshStandardMaterial).');
        }
        materialArboles = original.clone();
        aplicarMapas(materialArboles, mapas);
      }

      const texturizado = materialArboles;
      objeto.material = Array.isArray(objeto.material)
        ? objeto.material.map((material) =>
            material.name === MATERIAL_TRONCO ? texturizado : material,
          )
        : texturizado;
    });
  }
}

// =====================================================================
// 8. API PÚBLICA
// =====================================================================

/**
 * Aplica las texturas procedurales del proyecto a un escenario.
 *
 * Se llama desde la creación de la escena, después de cargar el GLB y
 * antes de añadirlo a la escena. Trabaja sobre las propiedades de los
 * elementos (`tipo`) y sobre los materiales, nunca sobre los nombres de
 * los objetos de Blender, y no modifica `userData` ni las colisiones.
 */
export function aplicarTexturasEscenario(escenario: Escenario): void {
  const tierra = crearTexturaTierra();
  const corteza = crearTexturaCorteza();
  aplicarTierra(escenario, tierra);
  aplicarCorteza(escenario, corteza);
}
