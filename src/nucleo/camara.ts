import * as THREE from 'three';
import type { Entrada } from './entrada';
import { CONFIG } from '../config';

/*
 * Cámara en tercera persona de Epic Survival (paso 5): giro e
 * inclinación libres + seguimiento suave con retardo. Sustituye a la
 * cámara rígida de la sesión 4, que solo podía moverse con el
 * personaje. Modelo C del análisis:
 *
 * - La cámara tiene ESTADO PROPIO (yaw y pitch); no los deriva del
 *   personaje. El ratón (movimiento X/Y) y el stick derecho del mando
 *   la giran e inclinan SIN mover al personaje: sus botones siguen
 *   siendo del personaje (src/nucleo/entrada.ts).
 * - Las flechas (y el stick izquierdo) giran al personaje con la
 *   MISMA tasa que a la cámara (CONFIG.movimiento.velocidadGiro), de
 *   modo que quedan en bloque: si nadie toca el ratón, el yaw de la
 *   cámara ≡ orientación del personaje y todo se comporta como en la
 *   sesión 4 (la cámara detrás, el avance hacia donde se mira).
 * - El personaje NO gira al mover la cámara: solo se alinea con ella
 *   mientras se desplaza (src/nucleo/movimiento.ts). En reposo
 *   conserva su orientación.
 *
 * Seguimiento suave: el foco (base del personaje + puntoMira) se
 * acerca al objetivo con retardo exponencial de constante
 * `retardoSeguimiento` (τ = 0,1 s). En marcha constante la cámara va
 * `velocidad × τ` por detrás (0,2 m caminando a 2 m/s): un pequeño
 * retardo que suaviza los cambios de dirección.
 *
 * Posición: esférica alrededor del foco, con radio
 * `R = hipot(distancia, altura − puntoMira)` e inclinación inicial
 * `atan2(altura − puntoMira, distancia)`. Esa combinación reproduce
 * EXACTAMENTE los 4,5 m horizontales y 2,2 m de altura de partida.
 * El pitch va limitado a [pitchMin, pitchMax]; no hay colisión con el
 * terreno (fuera de alcance, como las colisiones generales).
 *
 * Se actualiza en la fase de LÓGICA (juego.actualizar, paso fijo,
 * después de entrada.actualizar): los ejes se convierten una sola vez
 * por paso y la cámara queda en sincronía con el personaje. La mira
 * apunta siempre al foco suavizado.
 *
 * El cielo sigue funcionando porque es hija de la cámara (ver
 * src/mundo/escena.ts); la niebla y las sombras no dependen de ella.
 */

/** Ajustes opcionales de `CamaraTerceraPersona`. */
export interface OpcionesCamara {
  /** Distancia detrás del personaje en metros (4,5). */
  readonly distancia?: number;
  /** Altura sobre la base del personaje en metros (2,2). */
  readonly altura?: number;
  /** Altura del punto mirado en metros (1,5). */
  readonly puntoMira?: number;
  /** Velocidad de giro/inclinación con el eje a tope, en rad/s (π). */
  readonly sensibilidadGiro?: number;
  /** Constante de tiempo del seguimiento suave en segundos (0,1). */
  readonly retardoSeguimiento?: number;
  /** Inclinación mínima en radianes (−0,175). */
  readonly pitchMin?: number;
  /** Inclinación máxima en radianes (1,396). */
  readonly pitchMax?: number;
}

/**
 * Sacudida temporal de la cámara (p. ej. aviso de terremoto).
 *
 * - `amplitud`: desplazamiento máximo de la posición, en metros.
 * - `frecuencia`: velocidad angular de la oscilación, en rad/s.
 * - `giro`: balanceo máximo (roll) alrededor del eje de mira, en rad.
 *
 * La cámara suma el desplazamiento después de colocarse en su posición
 * esférica y de mirar al foco; conserva la mirada y añade el balanceo.
 */
export interface SacudidaCamara {
  readonly amplitud: number;
  readonly frecuencia: number;
  readonly giro: number;
}

export class CamaraTerceraPersona {
  /** Cámara de la escena que se dirige. */
  private readonly camara: THREE.PerspectiveCamera;
  /** Personaje al que se sigue (raíz en la escena). */
  private readonly objetivo: THREE.Object3D;
  /** Entrada de la que lee los ejes de cámara y las flechas. */
  private readonly entrada: Entrada;
  /** Radio de la órbita alrededor del foco, en metros. */
  private readonly radio: number;
  /** Altura del punto mirado sobre la base del personaje, en metros. */
  private readonly puntoMira: number;
  /** Velocidad de giro/inclinación con el eje a tope, en rad/s. */
  private readonly sensibilidadGiro: number;
  /** Constante de tiempo del seguimiento suave, en segundos. */
  private readonly retardoSeguimiento: number;
  /** Inclinación mínima en radianes. */
  private readonly pitchMin: number;
  /** Inclinación máxima en radianes. */
  private readonly pitchMax: number;
  /** Punto mirado SUAVIZADO (el que va con retardo). */
  private readonly foco = new THREE.Vector3();
  /** Vector reutilizado como punto de mira (evita basura por fotograma). */
  private readonly mira = new THREE.Vector3();
  /** Yaw propio de la cámara en radianes (0 = mirando a +Z). */
  private yawCamara: number;
  /** Inclinación en radianes: positiva = cámara por encima del foco. */
  private readonly pitchInicial: number;
  private pitch: number;
  /** Sacudida activa o null si la cámara está estable. */
  private sacudida: SacudidaCamara | null = null;
  /** Tiempo acumulado de la sacudida activa, en segundos. */
  private tiempoSacudida = 0;

  constructor(
    camara: THREE.PerspectiveCamera,
    objetivo: THREE.Object3D,
    entrada: Entrada,
    opciones: OpcionesCamara = {},
  ) {
    this.camara = camara;
    this.objetivo = objetivo;
    this.entrada = entrada;
    const distancia = opciones.distancia ?? CONFIG.camara.distancia;
    const altura = opciones.altura ?? CONFIG.camara.altura;
    this.puntoMira = opciones.puntoMira ?? CONFIG.camara.puntoMira;
    this.radio = Math.hypot(distancia, altura - this.puntoMira);
    this.sensibilidadGiro = opciones.sensibilidadGiro ?? CONFIG.camara.sensibilidadGiro;
    this.retardoSeguimiento = opciones.retardoSeguimiento ?? CONFIG.camara.retardoSeguimiento;
    this.pitchMin = opciones.pitchMin ?? CONFIG.camara.pitchMin;
    this.pitchMax = opciones.pitchMax ?? CONFIG.camara.pitchMax;
    // Estado inicial: detrás del personaje con el encuadre histórico
    // (4,5 m horizontales y 2,2 m de altura, ver cabecera).
    this.yawCamara = objetivo.rotation.y;
    this.pitchInicial = Math.atan2(altura - this.puntoMira, distancia);
    this.pitch = this.pitchInicial;
    this.foco.set(
      objetivo.position.x,
      objetivo.position.y + this.puntoMira,
      objetivo.position.z,
    );
    // Ya queda colocada antes de la primera imagen, por si el bucle
    // tardara en ejecutar su primera fase de dibujo.
    this.actualizar(0);
  }

  /** Yaw actual de la cámara en radianes (lo consume el movimiento). */
  get orientacion(): number {
    return this.yawCamara;
  }

  /** Inclinación actual en radianes (positiva = cámara por encima). */
  get inclinacion(): number {
    return this.pitch;
  }

  /** true mientras hay una sacudida activa. */
  get sacudidaActiva(): boolean {
    return this.sacudida !== null;
  }

  /**
   * Fija o retira la sacudida de cámara. Pasar `null` la detiene y
   * devuelve la cámara a su posición estable en el siguiente paso.
   *
   * Cambiar la intensidad mientras ya está activa NO reinicia su fase
   * (la oscilación continúa sin saltos); solo se reinicia al pasar de
   * estable a sacudida o al detenerla.
   *
   * @throws Si algún componente no es finito o es negativo, o la
   *         frecuencia no es > 0.
   */
  fijarSacudida(sacudida: SacudidaCamara | null): void {
    if (sacudida === null) {
      this.sacudida = null;
      this.tiempoSacudida = 0;
      return;
    }
    if (
      !Number.isFinite(sacudida.amplitud) ||
      sacudida.amplitud < 0 ||
      !Number.isFinite(sacudida.giro) ||
      sacudida.giro < 0 ||
      !Number.isFinite(sacudida.frecuencia) ||
      sacudida.frecuencia <= 0
    ) {
      throw new Error('Sacudida de cámara no válida.');
    }
    if (sacudida.amplitud === 0 && sacudida.giro === 0) {
      this.sacudida = null;
      this.tiempoSacudida = 0;
      return;
    }
    if (this.sacudida === null) {
      this.tiempoSacudida = 0;
    }
    this.sacudida = {
      amplitud: sacudida.amplitud,
      frecuencia: sacudida.frecuencia,
      giro: sacudida.giro,
    };
  }

  /**
   * Devuelve la cámara a su encuadre inicial para una partida nueva:
   * yaw y pitch iniciales, foco centrado en el objetivo actual y sin
   * sacudida. Debe llamarse después de recolocar al personaje seguido.
   */
  reiniciar(): void {
    this.yawCamara = this.objetivo.rotation.y;
    this.pitch = this.pitchInicial;
    this.foco.set(
      this.objetivo.position.x,
      this.objetivo.position.y + this.puntoMira,
      this.objetivo.position.z,
    );
    this.sacudida = null;
    this.tiempoSacudida = 0;
    // Recoloca la cámara de inmediato (factor de seguimiento 0 con paso 0).
    this.actualizar(0);
  }

  /**
   * Gira, inclina y sigue al personaje con retardo.
   * Llamar una vez por PASO DE LÓGICA, DESPUÉS de
   * `entrada.actualizar(paso)` y antes de `movimiento.actualizar`.
   *
   * @param paso Segundos transcurridos (1/60 en el bucle del juego).
   */
  actualizar(paso: number): void {
    // --- 1. Giro: ratón/stick derecho + flechas (bloque con el personaje) ---
    // Signo: eje +1 (derecha) reduce el yaw, igual que en el personaje.
    this.yawCamara -= this.entrada.giroCamara * this.sensibilidadGiro * paso;
    // Las flechas (eje `girar`) mueven la cámara con la MISMA fórmula
    // y tasa que al personaje (movimiento.ts): así quedan en bloque y
    // sin ratón yawCamara ≡ orientación del personaje.
    this.yawCamara -= this.entrada.girar * CONFIG.movimiento.velocidadGiro * paso;

    // --- 2. Inclinación: solo ratón/stick derecho ---
    // +1 = ratón/stick hacia abajo → la cámara sube y mira hacia abajo.
    this.pitch += this.entrada.inclinacionCamara * this.sensibilidadGiro * paso;
    this.pitch = Math.min(Math.max(this.pitch, this.pitchMin), this.pitchMax);

    // --- 3. Seguimiento suave: el foco va con retardo exponencial ---
    let factor = 0;
    if (paso > 0) {
      factor = this.retardoSeguimiento > 0
        ? 1 - Math.exp(-paso / this.retardoSeguimiento)
        : 1;
    }
    this.foco.x += (this.objetivo.position.x - this.foco.x) * factor;
    this.foco.y += (this.objetivo.position.y + this.puntoMira - this.foco.y) * factor;
    this.foco.z += (this.objetivo.position.z - this.foco.z) * factor;

    // --- 4. Posición esférica alrededor del foco + mira ---
    const horizontal = Math.cos(this.pitch) * this.radio;
    const vertical = Math.sin(this.pitch) * this.radio;
    this.camara.position.set(
      this.foco.x - Math.sin(this.yawCamara) * horizontal,
      this.foco.y + vertical,
      this.foco.z - Math.cos(this.yawCamara) * horizontal,
    );
    this.camara.lookAt(this.mira.copy(this.foco));

    // --- 5. Sacudida temporal (terremoto): offset + roll tras mirar ---
    // La posición base se recalcula cada paso en el bloque 4, así que el
    // offset no se acumula. Se conserva la mirada al foco y se añade
    // balanceo alrededor del eje de mira.
    if (this.sacudida !== null) {
      this.tiempoSacudida += paso;
      const fase = this.tiempoSacudida * this.sacudida.frecuencia;
      const amplitud = this.sacudida.amplitud;
      this.camara.position.x += Math.sin(fase) * amplitud;
      this.camara.position.y += Math.cos(fase * 1.31) * amplitud * 0.65;
      this.camara.position.z += Math.sin(fase * 0.73) * amplitud * 0.6;
      this.camara.lookAt(this.mira);
      this.camara.rotateZ(Math.sin(fase * 0.91) * this.sacudida.giro);
    }
  }
}
