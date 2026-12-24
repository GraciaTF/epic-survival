import type { Personaje } from '../personajes/personaje';
import type { ControlPersonaje } from '../jugador/control';
import { CONFIG } from '../config';

/*
 * Controlador de movimiento de Epic Survival (sesión 4, ampliado en
 * el paso 5): conecta una `IntencionMovimiento` (entrada humana o
 * cerebro de un bot) con `Personaje` traduciendo los ejes en
 * transformación del objeto (cinemática) y en animación (presentación).
 *
 * Por qué el modelo es de "avanzar/retroceder + girar" (modelo C):
 *
 * - Los controles (docs/diseno.md §4) producen dos ejes: avanzar y
 *   girar. No hay desplazamiento lateral. La DIRECCIÓN de
 *   desplazamiento la marca la CÁMARA (`getOrientacionCamara`): al
 *   avanzar, el personaje se desplaza según su orientación y se
 *   alinea con ella progresivamente (por el camino corto); en reposo
 *   conserva su orientación. Mover la cámara no gira al personaje.
 * - Las flechas (y el stick izquierdo) giran al personaje con la
 *   misma tasa que a la cámara, así quedan en bloque (ver
 *   src/nucleo/camara.ts): sin ratón, la cámara sigue detrás y todo
 *   se comporta como en la sesión 4.
 * - La velocidad es un ESCALAR con aceleración e inercia, no un eje:
 *   el eje del jugador pide una velocidad objetivo y la velocidad real
 *   se acerca a ella con una tasa. Se usa aceleración cuando la
 *   velocidad crece en la misma dirección y freno en los demás casos
 *   (detener, frenar o invertir), de modo que se nota el deslizamiento
 *   al soltar los controles. El esprint sin dirección ya lo resuelve
 *   la entrada (devuelve +1), que aquí se traduce en avanzar recto a
 *   velocidad de esprint.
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
 * Altura y colisiones: no hay salto ni gravedad por ahora
 * (docs/diseno.md: pendiente). En cada paso, la traslación
 * horizontal NO se suma directamente: se entrega como desplazamiento
 * deseado al controlador físico inyectado (`ControlPersonaje`, ver
 * src/jugador/control.ts), que la resuelve contra el escenario real
 * (autostep para escalones, snap-to-ground para pendientes, recorte
 * contra paredes y rampas) y devuelve la posición final de los pies.
 * Este módulo solo la copia al objeto del personaje, manteniendo
 * sincronizados cápsula y modelo. El controlador no conoce la
 * entrada, la cámara ni la animación: la física se queda en su
 * sitio. Requiere llamadas a `actualizar(paso)` una vez por paso
 * fijo, DESPUÉS de `entrada.actualizar(paso)` y ANTES del
 * `mundo.step()` de main.ts.
 */

/**
 * Intención mínima de movimiento que consume `ControladorMovimiento`.
 *
 * La cumplen tanto la entrada humana (`Entrada`) como los bots
 * (`CerebroBot`), de modo que ambos comparten el mismo controlador sin
 * que éste sepa qué dispositivo o IA los gobierna.
 */
export interface IntencionMovimiento {
  /** Eje de avance en [-1, 1]: +1 adelante, -1 atrás. */
  readonly avanzar: number;
  /** Eje de giro del personaje en [-1, 1]: +1 derecha, -1 izquierda. */
  readonly girar: number;
  /** true mientras se pide la velocidad de esprint. */
  readonly sprintActivo: boolean;
}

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
 * Acerca un ÁNGULO a otro por el CAMINO CORTO (sin dar la vuelta
 * completa), variando como mucho `tasa × paso` en esta llamada. Se
 * usa para alinear al personaje con la orientación de la cámara: el
 * desfase se mide con `atan2(sin, cos)`, que siempre queda en
 * [−π, π], y el signo indica hacia qué lado girar.
 */
function acercarAngulo(actual: number, objetivo: number, tasa: number, paso: number): number {
  const diferencia = Math.atan2(
    Math.sin(objetivo - actual),
    Math.cos(objetivo - actual),
  );
  return acercar(actual, actual + diferencia, tasa, paso);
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
  /** Intención de movimiento (humana o de un bot). */
  private readonly entrada: IntencionMovimiento;
  /** Control físico del personaje (se inyecta desde main.ts). */
  private readonly control: ControlPersonaje;
  /** Orientación de la cámara (se inyecta desde main.ts). */
  private readonly getOrientacionCamara: () => number;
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
    entrada: IntencionMovimiento,
    control: ControlPersonaje,
    getOrientacionCamara: () => number,
    opciones: OpcionesMovimiento = {},
  ) {
    this.personaje = personaje;
    this.entrada = entrada;
    this.control = control;
    this.getOrientacionCamara = getOrientacionCamara;
    this.velocidadMarcha = opciones.velocidadMarcha ?? CONFIG.movimiento.velocidadMarcha;
    this.velocidadSprint = opciones.velocidadSprint ?? CONFIG.movimiento.velocidadSprint;
    this.aceleracion = opciones.aceleracion ?? CONFIG.movimiento.aceleracion;
    this.freno = opciones.freno ?? CONFIG.movimiento.freno;
    this.velocidadGiro = opciones.velocidadGiro ?? CONFIG.movimiento.velocidadGiro;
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

    // --- 1. Giro: flechas/stick izquierdo + alineación con la cámara ---
    // Signo: el eje +1 (derecha) reduce el yaw, igual que en la cámara
    // (camara.ts), de modo que ambos quedan en bloque. Con la cámara
    // detrás, el avance (sin yaw, cos yaw) se desplaza entonces hacia
    // −X, que es la derecha en pantalla cuando la cámara mira hacia
    // +Z (verificado proyectando el punto de avance con la cámara).
    this.yaw -= this.entrada.girar * this.velocidadGiro * paso;
    // Alineación progresiva con la cámara MIENTRAS hay desplazamiento
    // (eje pulsado o inercia): al caminar el personaje acaba mirando
    // hacia donde se desplaza, sin girar de golpe (camino corto, la
    // misma tasa que el giro). En REPOSO no se toca la orientación:
    // mover la cámara no gira al personaje.
    if (this.entrada.avanzar !== 0 || this.velocidad !== 0) {
      this.yaw = acercarAngulo(
        this.yaw,
        this.getOrientacionCamara(),
        this.velocidadGiro,
        paso,
      );
    }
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

    // --- 3. Traslación: según la orientación de la CÁMARA ---
    // La dirección la marca `yawCamara` (paso 5), no la del personaje:
    // así al avanzar el desplazamiento es relativo a la cámara y el
    // personaje se acaba alineando con él (paso 1). La convención es
    // la misma que la de translateZ: hacia delante = (sin yaw, cos yaw).
    // Como solo hay yaw (sin inclinación), el desplazamiento deseado
    // es horizontal (y = 0: no hay salto ni gravedad).
    //
    // No se suma a la posición: se ENTREGA al controlador físico
    // (src/jugador/control.ts), que lo resuelve contra el escenario
    // (escalones, pendientes, paredes) y devuelve la posición final
    // de los pies. Así este módulo no duplica lógica de altura ni de
    // colisión: marcha, sprint, aceleración, freno y giro siguen
    // siendo suyos; el choque, de la física.
    const avance = this.velocidad * paso;
    const yawCamara = this.getOrientacionCamara();
    this.control.desplazar({
      x: Math.sin(yawCamara) * avance,
      y: 0,
      z: Math.cos(yawCamara) * avance,
    });

    // --- 4. Sincronizar el modelo con la posición física ---
    // La cápsula manda: se copian sus pies al objeto animado para
    // que modelo, cámara y física compartan el mismo punto. (La
    // altura ya la resolvió el controlador en el paso 3: autostep y
    // snap-to-ground.)
    const p = this.control.posicion;
    const posicion = this.personaje.objeto.position;
    posicion.set(p.x, p.y, p.z);

    // --- 5. Animación según el estado real del movimiento ---
    this.actualizarAnimacion();
  }

  /** Elige entre Idle_Loop, Walk_Loop y Sprint_Loop (sin repetir). */
  private actualizarAnimacion(): void {
    if (this.entrada.sprintActivo && this.velocidad > CONFIG.movimiento.umbralAnimacion) {
      this.personaje.reproducir('Sprint_Loop');
    } else if (Math.abs(this.velocidad) > CONFIG.movimiento.umbralAnimacion) {
      // No hay clip de retroceso: se camina hacia atrás con el mismo
      // ciclo de caminar (la velocidad tiene signo negativo).
      this.personaje.reproducir('Walk_Loop');
    } else {
      this.personaje.reproducir('Idle_Loop');
    }
  }
}
