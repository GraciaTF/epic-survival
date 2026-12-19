import type { Entrada } from './entrada';
import type { Personaje } from '../personajes/personaje';
import type { ConsultaSuelo } from '../mundo/suelo';

/*
 * Controlador de movimiento de Epic Survival (sesión 4): conecta
 * `Entrada` con `Personaje` traduciendo los ejes del jugador en
 * transformación del objeto (cinemática) y en animación (presentación).
 *
 * Por qué el modelo es de "tanque" (avanzar/retroceder + girar):
 *
 * - Los controles (docs/diseno.md §4) solo producen dos ejes: avanzar y
 *   girar. No hay desplazamiento lateral, así que el personaje SIEMPRE
 *   se mueve hacia donde mira: `Entrada.avanzar` marca la velocidad
 *   objetivo (con signo) y `Entrada.girar` gira la orientación. El
 *   esprint sin dirección ya lo resuelve la entrada (devuelve +1), que
 *   aquí se traduce en avanzar recto a velocidad de esprint.
 *
 * - La velocidad es un ESCALAR con aceleración e inercia, no un eje:
 *   el eje del jugador pide una velocidad objetivo y la velocidad real
 *   se acerca a ella con una tasa. Se usa aceleración cuando la
 *   velocidad crece en la misma dirección y freno en los demás casos
 *   (detener, frenar o invertir), de modo que se nota el deslizamiento
 *   al soltar los controles.
 *
 * - La tasa se multiplica SIEMPRE por el paso de tiempo
 *   (`tasa × paso` = variación máxima en ese paso), de modo que en un
 *   segundo de juego la velocidad varía la misma cantidad tenga el
 *   bucle 30, 60 o 144 FPS. Es el mismo criterio de independencia que
 *   usa el bucle a pasos fijos (src/nucleo/bucle.ts).
 *
 * Animación: se elige según el estado real del movimiento (reposo,
 * caminar o esprintar) y se pide a `Personaje.reproducir`, que aplica
 * el fundido y ya no hace nada si el clip no cambia. `Death01` queda
 * fuera: la muerte la disparará el sistema de vidas (fuera de alcance).
 *
 * Altura: no hay salto ni gravedad por ahora (docs/diseno.md:
 * pendiente). En cada paso, después de la traslación horizontal, se
 * consulta la superficie pisable en la nueva X/Z pasando también la
 * altura actual (`ConsultaSuelo`, ver src/mundo/suelo.ts): con ella
 * la consulta decide si un tablero de puente es accesible desde
 * donde pisa el personaje (subir/bajar) o si debe seguir por el
 * terreno. Si devuelve null (no hay superficie) se conserva la
 * altura actual. El controlador solo recibe la función: no conoce
 * raycasts ni escena. Requiere llamadas a `actualizar(paso)` una vez
 * por paso fijo, DESPUÉS de `entrada.actualizar(paso)`.
 */

/** Velocidad normal de marcha, en m/s. */
const VELOCIDAD_MARCHA = 2;

/** Velocidad del esprint, en m/s (el doble que la marcha). */
const VELOCIDAD_ESPRINT = 4;

/** Variación de velocidad al acelerar, en m/s². */
const ACELERACION = 8;

/**
 * Variación de velocidad al frenar, en m/s². Menor que la
 * aceleración: al soltar los controles el personaje se desliza
 * (inercia) en lugar de detenerse de golpe.
 */
const FRENO = 6;

/** Velocidad de giro con el eje a tope (1), en rad/s (180°/s). */
const VELOCIDAD_GIRO = Math.PI;

/** Velocidad (m/s) a partir de la cual se considera que se camina. */
const UMBRAL_ANIMACION = 0.05;

/** Ajustes opcionales de `ControladorMovimiento`. */
export interface OpcionesMovimiento {
  /** Velocidad normal de marcha en m/s (2). */
  readonly velocidadMarcha?: number;
  /** Velocidad del esprint en m/s (4). */
  readonly velocidadSprint?: number;
  /** Aceleración en m/s² (8). */
  readonly aceleracion?: number;
  /** Frenado en m/s² (6). */
  readonly freno?: number;
  /** Velocidad de giro con el eje a tope, en rad/s (π). */
  readonly velocidadGiro?: number;
}

/**
 * Acerca `actual` a `objetivo` variando como mucho `tasa × paso` en
 * esta llamada: la variación por segundo es siempre `tasa`, sea cual
 * sea la frecuencia de los pasos (independiente de los FPS).
 */
function acercar(actual: number, objetivo: number, tasa: number, paso: number): number {
  const variacion = tasa * paso;
  if (actual < objetivo) {
    return Math.min(actual + variacion, objetivo);
  }
  if (actual > objetivo) {
    return Math.max(actual - variacion, objetivo);
  }
  return objetivo;
}

export class ControladorMovimiento {
  /** Personaje cuyo objeto se orienta y desplaza. */
  private readonly personaje: Personaje;
  /** Entrada de la que se leen los ejes y el estado del esprint. */
  private readonly entrada: Entrada;
  /** Consulta de la altura del terreno (se inyecta desde main.ts). */
  private readonly suelo: ConsultaSuelo;
  /** Velocidad normal de marcha, en m/s. */
  private readonly velocidadMarcha: number;
  /** Velocidad del esprint, en m/s. */
  private readonly velocidadSprint: number;
  /** Aceleración en m/s². */
  private readonly aceleracion: number;
  /** Frenado en m/s². */
  private readonly freno: number;
  /** Velocidad de giro con el eje a tope, en rad/s. */
  private readonly velocidadGiro: number;

  /** Velocidad actual en m/s (positiva = hacia donde mira). */
  private velocidad = 0;
  /** Orientación actual en radianes (rotación sobre Y). */
  private yaw = 0;

  constructor(
    personaje: Personaje,
    entrada: Entrada,
    suelo: ConsultaSuelo,
    opciones: OpcionesMovimiento = {},
  ) {
    this.personaje = personaje;
    this.entrada = entrada;
    this.suelo = suelo;
    this.velocidadMarcha = opciones.velocidadMarcha ?? VELOCIDAD_MARCHA;
    this.velocidadSprint = opciones.velocidadSprint ?? VELOCIDAD_ESPRINT;
    this.aceleracion = opciones.aceleracion ?? ACELERACION;
    this.freno = opciones.freno ?? FRENO;
    this.velocidadGiro = opciones.velocidadGiro ?? VELOCIDAD_GIRO;
    // Parte de la orientación con la que se colocó el personaje.
    this.yaw = personaje.objeto.rotation.y;
  }

  /** Velocidad actual en m/s (positiva = hacia donde mira). */
  get velocidadActual(): number {
    return this.velocidad;
  }

  /** Orientación actual en radianes (rotación sobre Y del objeto). */
  get orientacion(): number {
    return this.yaw;
  }

  /**
   * Gira, acelera y desplaza al personaje, y elige su animación.
   * Llamar una vez por paso fijo, después de `entrada.actualizar(paso)`.
   *
   * @param paso Segundos transcurridos (1/60 en el bucle del juego).
   */
  actualizar(paso: number): void {
    if (paso <= 0) {
      return;
    }

    // --- 1. Giro: respuesta directa al eje (el ratón ya es analógico) ---
    // Signo: el eje +1 (derecha) reduce el yaw. Con la cámara detrás,
    // el avance (sin yaw, cos yaw) se desplaza entonces hacia −X, que
    // es la derecha en pantalla cuando la cámara mira hacia +Z (lo
    // contrario de lo que haría un yaw creciente: se verificó
    // proyectando el punto de avance con la cámara).
    this.yaw -= this.entrada.girar * this.velocidadGiro * paso;
    this.personaje.objeto.rotation.y = this.yaw;

    // --- 2. Velocidad: el eje marca la velocidad objetivo ---
    const avanzar = this.entrada.avanzar;
    // El esprint solo multiplica marcha hacia delante; una dirección
    // elegida por el jugador (p. ej. retroceder) manda sobre él.
    const marcha = this.entrada.sprintActivo && avanzar > 0
      ? this.velocidadSprint
      : this.velocidadMarcha;
    const objetivo = avanzar * marcha;

    // Acelerar solo cuando la velocidad crece en la misma dirección;
    // en los demás casos (frenar, detener o invertir) actúa el freno.
    const mismaDireccion = this.velocidad === 0 || Math.sign(this.velocidad) === Math.sign(objetivo);
    const creciendo = mismaDireccion && Math.abs(objetivo) > Math.abs(this.velocidad);
    const tasa = creciendo ? this.aceleracion : this.freno;
    this.velocidad = acercar(this.velocidad, objetivo, tasa, paso);

    // --- 3. Traslación horizontal: hacia donde mira ---
    // translateZ avanza en el eje Z+ local, que ya gira con el yaw.
    // Como solo hay yaw (sin inclinación), el desplazamiento es
    // horizontal: la altura la fija el paso 4.
    this.personaje.objeto.translateZ(this.velocidad * paso);

    // --- 4. Altura: pegar a la superficie consultada en la nueva X/Z ---
    // La traslación anterior es horizontal, así que `posicion.y` sigue
    // siendo la altura de la que pisa: se pasa como referencia para
    // decidir, por ejemplo, si un tablero de puente es accesible.
    const posicion = this.personaje.objeto.position;
    const altura = this.suelo(posicion.x, posicion.z, posicion.y);
    // null = no hay superficie debajo: se conserva la altura actual
    // (con gravedad futura, este es el caso de seguir cayendo).
    if (altura !== null) {
      posicion.y = altura;
    }

    // --- 5. Animación según el estado real del movimiento ---
    this.actualizarAnimacion();
  }

  /** Elige entre Idle_Loop, Walk_Loop y Sprint_Loop (sin repetir). */
  private actualizarAnimacion(): void {
    if (this.entrada.sprintActivo && this.velocidad > UMBRAL_ANIMACION) {
      this.personaje.reproducir('Sprint_Loop');
    } else if (Math.abs(this.velocidad) > UMBRAL_ANIMACION) {
      // No hay clip de retroceso: se camina hacia atrás con el mismo
      // ciclo de caminar (la velocidad tiene signo negativo).
      this.personaje.reproducir('Walk_Loop');
    } else {
      this.personaje.reproducir('Idle_Loop');
    }
  }
}
