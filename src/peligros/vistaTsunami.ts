import * as THREE from 'three';
import { CONFIG } from '../config';
import type { EscenarioPeligros } from './escenarioPeligros';
import type { ZonaTsunami } from './tsunami';

/*
 * Vista Three.js del tsunami de Epic Survival (docs/diseno.md §3.5).
 *
 * - AVISO: retira temporalmente el agua del mar (baja la malla
 *   `agua_mar` del escenario) mientras dura el aviso previo, revelando
 *   la orilla. La ola aún no es visible.
 * - IMPACTO: restaura el nivel del mar y barre el sector sorteado con
 *   una ola curva: una pared de agua translúcida con cresta de espuma
 *   que avanza desde el exterior de la isla hacia el centro, con la
 *   apertura angular exactamente igual a la zona afectada (π/2 = un
 *   cuarto de la isla). El barrido es visual; el daño ya lo resolvió la
 *   lógica pura en el impacto.
 * - REINICIO / CANCELACIÓN: restaura el mar y oculta la ola.
 *
 * La ola se construye en coordenadas locales (radio unitario) y se
 * coloca en el centro de la isla con `rotation.y = -anguloCentro` y
 * `scale` por fotograma; no modifica la geometría del escenario.
 */

/** Opciones de creación de la vista del tsunami. */
export interface OpcionesVistaTsunami {
  /** Contenedor de la escena donde se añade la ola. */
  readonly contenedor: THREE.Object3D;
  /** Datos geométricos reales (isla y malla del mar). */
  readonly datos: EscenarioPeligros;
}

/** Perfil radial de la pared de agua: pares [radio unitario, altura 0..1]. */
const PERFIL_CUERPO: readonly (readonly [number, number])[] = [
  [0.8, 0],
  [0.84, 0.55],
  [0.9, 1],
  [0.96, 0.68],
  [1.0, 0],
];

/** Perfil de la cresta de espuma, algo por fuera de la cresta del agua. */
const PERFIL_ESPUMA: readonly (readonly [number, number])[] = [
  [0.868, 0.8],
  [0.9, 1.04],
  [0.935, 0.82],
];

/** Perfil de la base de espuma que toca el mar por delante. */
const PERFIL_BASE_ESPUMA: readonly (readonly [number, number])[] = [
  [0.775, 0],
  [0.8, 0.12],
  [0.83, 0],
];

/**
 * Construye una banda curva sectorial en coordenadas locales: cada
 * perfil (radio, altura) se extiende por el arco [-apertura/2, +apertura/2]
 * alrededor del eje +X local.
 */
function crearGeometriaBanda(
  perfil: readonly (readonly [number, number])[],
  apertura: number,
  segmentos = 20,
): THREE.BufferGeometry {
  const posiciones: number[] = [];
  const indices: number[] = [];
  const columnas = segmentos + 1;
  const inicio = -apertura / 2;

  for (let i = 0; i < columnas; i++) {
    const angulo = inicio + (apertura * i) / segmentos;
    const cos = Math.cos(angulo);
    const sin = Math.sin(angulo);
    for (const [radio, altura] of perfil) {
      posiciones.push(radio * cos, altura, radio * sin);
    }
  }

  const filas = perfil.length;
  for (let i = 0; i < segmentos; i++) {
    for (let j = 0; j < filas - 1; j++) {
      const a = i * filas + j;
      const b = (i + 1) * filas + j;
      const c = (i + 1) * filas + j + 1;
      const d = i * filas + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(posiciones, 3),
  );
  geometria.setIndex(indices);
  geometria.computeVertexNormals();
  return geometria;
}

/** Interpolación suave de Hermite en [0, 1]. */
function suavizar(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export class VistaTsunami {
  private readonly mallaMar: THREE.Mesh | null;
  private readonly yMarOriginal: number;
  private readonly isla = { centro: { x: 0, z: 0 }, radio: 1 };
  private readonly ola: THREE.Group;
  private readonly materialCuerpo: THREE.MeshStandardMaterial;
  private readonly materialEspuma: THREE.MeshStandardMaterial;
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private aperturaActual: number;

  private retiradaProgreso = 0;
  private bajandoMar = false;
  private duracionAviso = 0;
  private tiempoAviso = 0;
  private olaActivaActual = false;
  private progresoOlaActual = 0;
  private radioOlaActual = 0;
  private zonaActual: ZonaTsunami | null = null;

  constructor(opciones: OpcionesVistaTsunami) {
    const { datos } = opciones;
    this.mallaMar = datos.mallaMar;
    this.yMarOriginal = datos.mallaMar?.position.y ?? CONFIG.peligros.tsunami.nivelMar;
    this.isla.centro.x = datos.isla.centro.x;
    this.isla.centro.z = datos.isla.centro.z;
    this.isla.radio = datos.isla.radio;

    this.aperturaActual = CONFIG.peligros.tsunami.anguloSector;
    this.materialCuerpo = new THREE.MeshStandardMaterial({
      color: 0x2a8fc0,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      emissive: 0x0a2c42,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materialEspuma = new THREE.MeshStandardMaterial({
      color: 0xf2fbff,
      roughness: 0.35,
      metalness: 0.02,
      transparent: true,
      opacity: 0.92,
      emissive: 0x3a5668,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.ola = new THREE.Group();
    this.ola.name = 'ola-tsunami';
    this.ola.visible = false;
    this.ola.position.set(
      this.isla.centro.x,
      CONFIG.peligros.tsunami.nivelMar,
      this.isla.centro.z,
    );
    this.construirMallaOla(this.aperturaActual);
    opciones.contenedor.add(this.ola);
  }

  /** Progreso de retirada del mar durante el aviso (0..1). */
  get retiradaMar(): number {
    return this.retiradaProgreso;
  }

  /** Altura actual de la malla del mar (y original − retirada), o null. */
  get alturaMar(): number | null {
    return this.mallaMar?.position.y ?? null;
  }

  /** true mientras la ola está barriendo el sector. */
  get olaActiva(): boolean {
    return this.olaActivaActual;
  }

  /** true mientras la malla de la ola es visible. */
  get olaVisible(): boolean {
    return this.ola.visible;
  }

  /** Progreso del barrido de la ola (0..1). */
  get progresoOla(): number {
    return this.progresoOlaActual;
  }

  /** Radio actual del borde exterior de la ola respecto al centro, en m. */
  get radioOla(): number {
    return this.radioOlaActual;
  }

  /** Sector del tsunami en curso (aviso u ola), o null si no hay ninguno. */
  get zona(): ZonaTsunami | null {
    return this.zonaActual;
  }

  /** Objeto Three.js de la ola (para inspección en pruebas). */
  get objetoOla(): THREE.Group {
    return this.ola;
  }

  /**
   * Aviso previo: empieza a retirar el mar durante `duracion` s para el
   * sector indicado. No muestra la ola todavía.
   */
  iniciarAviso(duracion: number, zona: ZonaTsunami): void {
    this.detenerOla();
    this.zonaActual = this.copiarZona(zona);
    this.prepararSector(zona.apertura);
    this.ola.rotation.y = -zona.anguloCentro;
    this.retiradaProgreso = 0;
    this.bajandoMar = true;
    this.duracionAviso = Number.isFinite(duracion) && duracion > 0 ? duracion : 0;
    this.tiempoAviso = 0;
    if (this.mallaMar !== null) {
      this.mallaMar.position.y = this.yMarOriginal;
    }
  }

  /**
   * Impacto: restaura el nivel del mar de inmediato y comienza el
   * barrido visual de la ola por el sector indicado desde el borde de la
   * isla hacia el centro.
   */
  impacto(zona: ZonaTsunami): void {
    this.bajandoMar = false;
    this.retiradaProgreso = 0;
    if (this.mallaMar !== null) {
      this.mallaMar.position.y = this.yMarOriginal;
    }
    this.zonaActual = this.copiarZona(zona);
    this.prepararSector(zona.apertura);
    this.ola.rotation.y = -zona.anguloCentro;
    this.olaActivaActual = true;
    this.progresoOlaActual = 0;
    this.ola.visible = true;
    this.aplicarBarrido(0);
  }

  /** Detiene el aviso o la ola y restaura el mar (cancelación/impacto). */
  detenerAviso(): void {
    this.bajandoMar = false;
    this.retiradaProgreso = 0;
    if (this.mallaMar !== null) {
      this.mallaMar.position.y = this.yMarOriginal;
    }
    this.detenerOla();
    this.zonaActual = null;
  }

  /** Restablece la vista para una partida nueva. */
  reiniciar(): void {
    this.detenerAviso();
  }

  /** Avanza la retirada del mar o el barrido de la ola. */
  actualizar(dt: number): void {
    if (!(dt > 0)) {
      return;
    }

    if (this.bajandoMar) {
      this.tiempoAviso += dt;
      const progreso =
        this.duracionAviso > 0
          ? Math.min(1, this.tiempoAviso / this.duracionAviso)
          : 1;
      this.retiradaProgreso = suavizar(progreso);
      if (this.mallaMar !== null) {
        this.mallaMar.position.y =
          this.yMarOriginal -
          CONFIG.peligros.tsunami.retiradaAgua * this.retiradaProgreso;
      }
    }

    if (this.olaActivaActual) {
      const duracion = Math.max(0.001, CONFIG.peligros.tsunami.duracionOla);
      this.progresoOlaActual = Math.min(1, this.progresoOlaActual + dt / duracion);
      this.aplicarBarrido(this.progresoOlaActual);
      if (this.progresoOlaActual >= 1) {
        this.detenerOla();
      }
    }
  }

  private copiarZona(zona: ZonaTsunami): ZonaTsunami {
    return {
      centro: { x: zona.centro.x, z: zona.centro.z },
      radio: zona.radio,
      anguloCentro: zona.anguloCentro,
      apertura: zona.apertura,
    };
  }

  private prepararSector(apertura: number): void {
    if (Math.abs(apertura - this.aperturaActual) > 1e-9) {
      this.aperturaActual = apertura;
      this.construirMallaOla(apertura);
    }
  }

  private construirMallaOla(apertura: number): void {
    for (const hija of [...this.ola.children]) {
      this.ola.remove(hija);
    }
    for (const geometria of this.geometrias) {
      geometria.dispose();
    }
    this.geometrias.length = 0;

    const anadir = (
      perfil: readonly (readonly [number, number])[],
      material: THREE.Material,
      nombre: string,
    ): void => {
      const geometria = crearGeometriaBanda(perfil, apertura);
      this.geometrias.push(geometria);
      const malla = new THREE.Mesh(geometria, material);
      malla.name = nombre;
      malla.castShadow = false;
      malla.receiveShadow = false;
      malla.frustumCulled = false;
      this.ola.add(malla);
    };

    anadir(PERFIL_CUERPO, this.materialCuerpo, 'ola-cuerpo');
    anadir(PERFIL_ESPUMA, this.materialEspuma, 'ola-espuma-cresta');
    anadir(PERFIL_BASE_ESPUMA, this.materialEspuma, 'ola-espuma-base');
  }

  private aplicarBarrido(progreso: number): void {
    const config = CONFIG.peligros.tsunami;
    const radioInicial = config.radioInicialOla * this.isla.radio;
    const radioFinal = config.radioFinalOla * this.isla.radio;
    const radio = radioInicial + (radioFinal - radioInicial) * progreso;
    this.radioOlaActual = radio;

    // La cresta crece al entrar en la isla y se desvanece al final.
    const alturaFactor = 0.65 + 0.35 * Math.min(1, progreso / 0.25);
    this.ola.scale.set(
      radio,
      config.alturaOla * alturaFactor,
      radio,
    );
    this.ola.position.set(
      this.isla.centro.x,
      config.nivelMar,
      this.isla.centro.z,
    );

    const desvanecido = 1 - suavizar((progreso - 0.72) / 0.28);
    this.materialCuerpo.opacity = 0.82 * desvanecido;
    this.materialEspuma.opacity = 0.92 * desvanecido;
  }

  private detenerOla(): void {
    this.olaActivaActual = false;
    this.progresoOlaActual = 0;
    this.radioOlaActual = 0;
    this.zonaActual = null;
    this.ola.visible = false;
    this.ola.scale.set(1, 1, 1);
    this.materialCuerpo.opacity = 0.82;
    this.materialEspuma.opacity = 0.92;
  }
}
