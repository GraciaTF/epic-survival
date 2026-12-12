import * as THREE from 'three';
import { CONFIG_CIELO } from './cielo';

/*
 * Mapa de entorno de Epic Survival (paso 6, sesión 2).
 *
 * Un entorno equirectangular dibujado con Canvas2D en tiempo de
 * ejecución: sin imágenes externas, sin servicios y sin dependencias
 * nuevas, igual que las texturas procedurales de texturas.ts.
 *
 * Contenido (512 × 256):
 *
 *   - Cielo: degradado con los MISMOS colores del cielo (cenit y
 *     horizonte de CONFIG_CIELO), de modo que los reflejos coincidan
 *     con lo que se ve en la cúpula.
 *   - Vegetación: banda de verde/jungla bajo el horizonte, para que
 *     los reflejos de los objetos y del agua no aparezcan negros.
 *   - Sol: disco claro en la dirección EXACTA de la luz direccional
 *     (80, 140, 60), de modo que el reflejo especular del agua apunte
 *     al sol real.
 *
 * Se asigna a `scene.environment`: three 0.187 convierte solo la
 * textura equirectangular a PMREM (WebGLCubeUVMaps) y la aplica a los
 * materiales MeshStandardMaterial, MeshLambertMaterial y
 * MeshPhongMaterial que no tengan envMap propio. La intensidad global
 * es `scene.environmentIntensity` (knob único, adjustable desde
 * CONFIG_ENTORNO.intensidad).
 *
 * Nota: la cúpula es un ShaderMaterial y NO usa el entorno; las nubes
 * (Lambert) sí lo reciben, por eso la intensidad se mantiene baja.
 */

// =====================================================================
// CONFIGURACIÓN
// =====================================================================

/** Ajustes del mapa de entorno procedural. */
export const CONFIG_ENTORNO = {
  /** Tamaño del lienzo equirectangular (ancho × alto). */
  ancho: 512,
  alto: 256,
  /** Intensidad global del entorno (scene.environmentIntensity). */
  intensidad: 0.3,
  /** Dirección MUNDANA de la luz solar (misma que DirectionalLight). */
  direccionSolar: { x: 80, y: 140, z: 60 },
  /** Radio del disco solar en píxeles del lienzo. */
  radioSolarPx: 9,
  /** Radio del halo solar en píxeles del lienzo. */
  radioHaloPx: 34,
  /** Verde de jungla junto al horizonte (rebote de vegetación). */
  colorVegetacion: 0x4a6b3a,
  /** Suelo profundo bajo la vegetación (tierra sombreada). */
  colorSuelo: 0x2f3d28,
} as const;

// =====================================================================
// UTILIDADES
// =====================================================================

/**
 * Convierte una dirección mundial en coordenadas (u, v) del mapa
 * equirectangular, usando la misma convención que three:
 *   u = atan2(z, x) / 2π + 0,5   v = asin(y) / π + 0,5
 * (v = 0,5 en el horizonte; v = 1 en el cenit).
 */
function direccionAUv(d: { x: number; y: number; z: number }): { u: number; v: number } {
  const longitud = Math.hypot(d.x, d.y, d.z);
  const y = Math.min(1, Math.max(-1, d.y / longitud));
  const u = Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5;
  const v = Math.asin(y) / Math.PI + 0.5;
  return { u, v };
}

// =====================================================================
// DIBUJO DEL ENTORNO
// =====================================================================

/**
 * Dibuja el entorno equirectangular en un lienzo:
 * cielo con los colores de CONFIG_CIELO, vegetación bajo el
 * horizonte y el sol en su dirección real.
 */
function dibujarEntorno(): HTMLCanvasElement {
  const { ancho, alto, radioSolarPx, radioHaloPx } = CONFIG_ENTORNO;
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (ctx === null) {
    throw new Error('No se pudo crear el contexto 2D del mapa de entorno.');
  }

  const colorCenit = '#' + new THREE.Color(CONFIG_CIELO.colorCenit).getHexString();
  const colorHorizonte = '#' + new THREE.Color(CONFIG_CIELO.colorHorizonte).getHexString();
  const colorVegetacion = '#' + new THREE.Color(CONFIG_ENTORNO.colorVegetacion).getHexString();
  const colorSuelo = '#' + new THREE.Color(CONFIG_ENTORNO.colorSuelo).getHexString();

  // El horizonte del lienzo está en la mitad exacta (v = 0,5).
  const horizonteY = alto / 2;

  // --- Cielo: cenit arriba -> horizonte en el centro ---
  const cielo = ctx.createLinearGradient(0, 0, 0, horizonteY);
  cielo.addColorStop(0, colorCenit);
  cielo.addColorStop(1, colorHorizonte);
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, ancho, horizonteY);

  // --- Vegetación: rebote verde bajo el horizonte -> suelo profundo ---
  const suelo = ctx.createLinearGradient(0, horizonteY, 0, alto);
  suelo.addColorStop(0, colorHorizonte);
  suelo.addColorStop(0.18, colorVegetacion);
  suelo.addColorStop(1, colorSuelo);
  ctx.fillStyle = suelo;
  ctx.fillRect(0, horizonteY, ancho, alto - horizonteY);

  // --- Sol en la dirección de la luz principal ---
  // El mapa es envolvente en U: se dibuja también desplazado ±ancho para
  // que el disco no se corte si cae en el borde del lienzo.
  const { u, v } = direccionAUv(CONFIG_ENTORNO.direccionSolar);
  const solX = u * ancho;
  const solY = (1 - v) * alto;
  for (const desplazamiento of [-ancho, 0, ancho]) {
    const x = solX + desplazamiento;
    const halo = ctx.createRadialGradient(x, solY, 0, x, solY, radioHaloPx);
    halo.addColorStop(0, 'rgba(255, 252, 235, 0.95)');
    halo.addColorStop(0.35, 'rgba(255, 246, 214, 0.35)');
    halo.addColorStop(1, 'rgba(255, 246, 214, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, solY, radioHaloPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fffdf2';
    ctx.beginPath();
    ctx.arc(x, solY, radioSolarPx, 0, Math.PI * 2);
    ctx.fill();
  }

  return lienzo;
}

// =====================================================================
// ENTRADA PRINCIPAL
// =====================================================================

/**
 * Genera el mapa de entorno procedural y lo asigna a la escena.
 *
 * Solo crea una textura y asigna `scene.environment` y
 * `scene.environmentIntensity`: no toca materiales, texturas
 * existentes, luces ni sombras.
 */
export function añadirEntorno(scene: THREE.Scene): void {
  const textura = new THREE.CanvasTexture(dibujarEntorno());
  textura.mapping = THREE.EquirectangularReflectionMapping;
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.name = 'entorno-procedural';
  // three convierte automáticamente la equirectangular a PMREM la
  // primera vez que se usa como scene.environment.
  scene.environment = textura;
  scene.environmentIntensity = CONFIG_ENTORNO.intensidad;
}
