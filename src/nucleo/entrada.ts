/*
 * Sistema de entrada de Epic Survival (sesión 3): unifica teclado,
 * ratón y mando en una sola estructura, `Entrada`, para que el resto
 * del juego no sepa con qué dispositivo se juega.
 *
 * Por qué los controles son EJES y no eventos:
 *
 * - El juego lee en cada paso `avanzar` y `girar` (ambos en [-1, 1]) y
 *   no distingue de dónde viene el valor: las entradas de los tres
 *   dispositivos se suman y se limitan al rango, de modo que se puede
 *   jugar con cualquiera de ellos e incluso mezclarlos (p. ej. flechas
 *   + stick). El signo es común: +1 = adelante / derecha,
 *   -1 = atrás / izquierda.
 *
 * - El esprint NO es un eje sino una pulsación con vida propia
 *   (docs/diseno.md §4): una sola pulsación lo activa durante 1,5 s y
 *   después hay que esperar 5 s para volver a disponer de él, sin
 *   mantener ningún botón. Cada activación se notifica UNA sola vez
 *   mediante `alPulsar`, por lo que se detectan bordes (libre →
 *   pulsada) y se ignora el auto-repetido del teclado. El esprint
 *   funciona aunque no haya dirección pulsada: en ese caso `avanzar`
 *   devuelve +1, de modo que el personaje avanza en la dirección en la
 *   que mira (la dirección concreta la aplica el sistema de movimiento
 *   a partir del giro).
 *
 * - El ratón no tiene estado "mantenido" para girar: se acumulan los
 *   píxeles horizontales entre actualizaciones y se convierten en un
 *   eje según la velocidad (px/s). Así el ángulo girado depende de los
 *   píxeles recorridos y no del número de FPS.
 *
 * Controles:
 *   Teclado: flechas (arriba = avanzar, abajo = retroceder,
 *            izquierda/derecha = girar), Shift = esprint.
 *   Ratón:   botón izquierdo mantenido = avanzar, movimiento
 *            horizontal = girar, botón derecho = esprint.
 *   Mando:   stick izquierdo = avanzar/retroceder/girar, RB = esprint.
 *
 * El salto queda fuera por ahora (docs/diseno.md: pendiente de definir).
 *
 * Requiere llamadas a `actualizar(delta)` (una por paso de lógica, ver
 * src/nucleo/bule.ts) para contar los tiempos del esprint, convertir el
 * giro del ratón y leer el mando.
 */

/** Acciones que se notifican una sola vez por activación. */
export type Pulsacion = 'sprint';

/** Ajustes opcionales de `Entrada`. */
export interface OpcionesEntrada {
  /** Duración del esprint en segundos (diseno.md §4: 1,5). */
  readonly duracionSprint?: number;
  /** Espera desde la activación antes de poder volver a esprintar (5). */
  readonly esperaSprint?: number;
  /** Velocidad del ratón (px/s) que produce el giro máximo (eje a 1). */
  readonly velocidadRatonMaxima?: number;
  /** Zona muerta del stick del mando, entre 0 y 1. */
  readonly zonaMuertaMando?: number;
  /** Notificación de pulsaciones: una sola vez por activación. */
  readonly alPulsar?: (pulsacion: Pulsacion) => void;
}

/** Duración del esprint por defecto, en segundos (diseno.md §4). */
const DURACION_SPRINT = 1.5;

/** Espera por defecto tras activar el esprint, en segundos. */
const ESPERA_SPRINT = 5;

/** Velocidad del ratón (px/s) que produce el giro máximo. */
const VELOCIDAD_RATON_MAXIMA = 1200;

/** Zona muerta por defecto del stick del mando. */
const ZONA_MUERTA_MANDO = 0.15;

/** Códigos de tecla (independientes del idioma del teclado). */
const TECLA_ADELANTE = 'ArrowUp';
const TECLA_ATRAS = 'ArrowDown';
const TECLA_IZQUIERDA = 'ArrowLeft';
const TECLA_DERECHA = 'ArrowRight';

/** Teclas que activan el esprint al pulsarlas. */
const TECLAS_ESPRINT: ReadonlySet<string> = new Set(['ShiftLeft', 'ShiftRight']);

/** Teclas cuya acción por defecto (desplazar la página) se anula. */
const TECLAS_DESPLAZAMIENTO: ReadonlySet<string> = new Set([
  TECLA_ADELANTE,
  TECLA_ATRAS,
  TECLA_IZQUIERDA,
  TECLA_DERECHA,
]);

/** Botón del mando estándar que activa el esprint (RB). */
const BOTON_RB = 5;

/** Limita un eje al rango [-1, 1]. */
function limitar(eje: number): number {
  return Math.min(1, Math.max(-1, eje));
}

/** Elimina la zona muerta de un stick y limita su magnitud a 1. */
function normalizarStick(valor: number, zonaMuerta: number): number {
  const magnitud = Math.abs(valor);
  if (magnitud <= zonaMuerta) {
    return 0;
  }
  const sinZona = (magnitud - zonaMuerta) / (1 - zonaMuerta);
  return Math.sign(valor) * Math.min(sinZona, 1);
}

export class Entrada {
  /** Duración del esprint, en segundos. */
  private readonly duracionSprint: number;
  /** Espera tras activar el esprint, en segundos. */
  private readonly esperaSprint: number;
  /** Velocidad del ratón (px/s) que produce el giro máximo. */
  private readonly velocidadRatonMaxima: number;
  /** Zona muerta del stick del mando. */
  private readonly zonaMuertaMando: number;
  /** Notificador de pulsaciones (null si no se facilitó). */
  private readonly notificar: ((pulsacion: Pulsacion) => void) | null;

  /** Teclas actualmente pulsadas (códigos). */
  private readonly teclas = new Set<string>();
  /** Botón izquierdo del ratón mantenido. */
  private ratonIzquierdo = false;
  /** Píxeles horizontales acumulados desde la última actualización. */
  private pixelesGiro = 0;
  /** Eje de giro del ratón calculado en la última actualización. */
  private giroRaton = 0;
  /** Ejes del stick izquierdo (0 si no hay mando conectado). */
  private stickAvanzar = 0;
  private stickGirar = 0;
  /** Estado anterior de RB, para detectar su borde de pulsación. */
  private mandoRB = false;
  /** Segundos restantes de esprint activo. */
  private tiempoSprint = 0;
  /** Segundos restantes de espera desde la última activación. */
  private tiempoEspera = 0;

  constructor(opciones: OpcionesEntrada = {}) {
    this.duracionSprint = opciones.duracionSprint ?? DURACION_SPRINT;
    this.esperaSprint = opciones.esperaSprint ?? ESPERA_SPRINT;
    this.velocidadRatonMaxima = opciones.velocidadRatonMaxima ?? VELOCIDAD_RATON_MAXIMA;
    this.zonaMuertaMando = Math.min(
      Math.max(opciones.zonaMuertaMando ?? ZONA_MUERTA_MANDO, 0),
      0.9,
    );
    this.notificar = opciones.alPulsar ?? null;

    // --- Detectores de dispositivos ---
    window.addEventListener('keydown', this.manejarTeclaAbajo);
    window.addEventListener('keyup', this.manejarTeclaArriba);
    window.addEventListener('mousedown', this.manejarRatonAbajo);
    window.addEventListener('mouseup', this.manejarRatonArriba);
    window.addEventListener('mousemove', this.manejarMovimiento);
    window.addEventListener('contextmenu', this.manejarContexto);
    window.addEventListener('blur', this.manejarDesenfoque);
    document.addEventListener('mouseleave', this.manejarSalidaRaton);
  }

  // ====================================================================
  // Estado (lo que lee el juego)
  // ====================================================================

  /**
   * Eje de avance en [-1, 1]: +1 adelante, -1 atrás. Combina flechas,
   * botón izquierdo del ratón y stick izquierdo. Con el esprint activo
   * y sin dirección, devuelve +1 para avanzar en la dirección en la que
   * mira el personaje (una dirección elegida por el jugador prevalece).
   */
  get avanzar(): number {
    let eje = this.stickAvanzar;
    if (this.teclas.has(TECLA_ADELANTE)) {
      eje += 1;
    }
    if (this.teclas.has(TECLA_ATRAS)) {
      eje -= 1;
    }
    if (this.ratonIzquierdo) {
      eje += 1;
    }
    eje = limitar(eje);
    return eje === 0 && this.sprintActivo ? 1 : eje;
  }

  /**
   * Eje de giro en [-1, 1]: +1 derecha, -1 izquierda. Combina flechas,
   * movimiento horizontal del ratón y stick izquierdo.
   */
  get girar(): number {
    let eje = this.stickGirar + this.giroRaton;
    if (this.teclas.has(TECLA_IZQUIERDA)) {
      eje -= 1;
    }
    if (this.teclas.has(TECLA_DERECHA)) {
      eje += 1;
    }
    return limitar(eje);
  }

  /** true mientras el esprint está en curso (1,5 s por defecto). */
  get sprintActivo(): boolean {
    return this.tiempoSprint > 0;
  }

  /** Segundos que quedan de esprint activo. */
  get sprintRestante(): number {
    return this.tiempoSprint;
  }

  /** true si el esprint se puede activar ahora mismo. */
  get sprintDisponible(): boolean {
    return this.tiempoEspera <= 0 && !this.sprintActivo;
  }

  /** Segundos que faltan para que el esprint vuelva a estar disponible. */
  get esperaRestante(): number {
    return this.tiempoEspera;
  }

  // ====================================================================
  // Ciclo
  // ====================================================================

  /**
   * Avanza los tiempos del esprint, convierte el movimiento del ratón
   * en eje de giro y lee el mando. Llamar una vez por paso de lógica
   * antes de leer `avanzar` y `girar`.
   *
   * @param delta Segundos transcurridos desde la última llamada.
   */
  actualizar(delta: number): void {
    if (delta > 0) {
      // --- 1. Temporizadores del esprint ---
      this.tiempoSprint = Math.max(0, this.tiempoSprint - delta);
      this.tiempoEspera = Math.max(0, this.tiempoEspera - delta);

      // --- 2. Giro del ratón: px/s medios desde la última llamada ---
      // El giro total depende de los píxeles recorridos, no de los FPS.
      this.giroRaton = limitar(this.pixelesGiro / delta / this.velocidadRatonMaxima);
      this.pixelesGiro = 0;
    } else {
      // Sin tiempo transcurrido no hay velocidad que calcular; los
      // píxeles se conservan para la siguiente llamada.
      this.giroRaton = 0;
    }

    // --- 3. Mando: se consulta en cada actualización ---
    this.leerMando();
  }

  /**
   * Retira los detectores y limpia el estado. Llamar cuando la entrada
   * deje de usarse; después la instancia no vuelve a recibir eventos.
   */
  destruir(): void {
    window.removeEventListener('keydown', this.manejarTeclaAbajo);
    window.removeEventListener('keyup', this.manejarTeclaArriba);
    window.removeEventListener('mousedown', this.manejarRatonAbajo);
    window.removeEventListener('mouseup', this.manejarRatonArriba);
    window.removeEventListener('mousemove', this.manejarMovimiento);
    window.removeEventListener('contextmenu', this.manejarContexto);
    window.removeEventListener('blur', this.manejarDesenfoque);
    document.removeEventListener('mouseleave', this.manejarSalidaRaton);

    this.teclas.clear();
    this.ratonIzquierdo = false;
    this.pixelesGiro = 0;
    this.giroRaton = 0;
    this.stickAvanzar = 0;
    this.stickGirar = 0;
    this.mandoRB = false;
    this.tiempoSprint = 0;
    this.tiempoEspera = 0;
  }

  // ====================================================================
  // Teclado
  // ====================================================================

  private readonly manejarTeclaAbajo = (evento: KeyboardEvent): void => {
    this.manejarTecla(evento, true);
  };

  private readonly manejarTeclaArriba = (evento: KeyboardEvent): void => {
    this.manejarTecla(evento, false);
  };

  private manejarTecla(evento: KeyboardEvent, pulsada: boolean): void {
    const codigo = evento.code;
    if (!pulsada) {
      this.teclas.delete(codigo);
      return;
    }
    if (TECLAS_DESPLAZAMIENTO.has(codigo)) {
      // Evita que las flechas desplacen la página mientras se juega.
      evento.preventDefault();
    }
    const yaPulsada = this.teclas.has(codigo);
    this.teclas.add(codigo);
    // Borde libre → pulsada: el auto-repetido del sistema operativo
    // vuelve a enviar keydown y no debe reactivar el esprint.
    if (!yaPulsada && TECLAS_ESPRINT.has(codigo)) {
      this.activarSprint();
    }
  }

  // ====================================================================
  // Ratón
  // ====================================================================

  private readonly manejarRatonAbajo = (evento: MouseEvent): void => {
    if (evento.button === 0) {
      this.ratonIzquierdo = true;
    } else if (evento.button === 1) {
      // Botón central: evita el auto-desplazamiento del navegador.
      evento.preventDefault();
    } else if (evento.button === 2) {
      // El mousedown no se repite: cada pulsación es un borde.
      this.activarSprint();
    }
  };

  private readonly manejarRatonArriba = (evento: MouseEvent): void => {
    if (evento.button === 0) {
      this.ratonIzquierdo = false;
    }
  };

  private readonly manejarMovimiento = (evento: MouseEvent): void => {
    this.pixelesGiro += evento.movementX;
  };

  /** Impide el menú contextual: el botón derecho es del juego. */
  private readonly manejarContexto = (evento: Event): void => {
    evento.preventDefault();
  };

  /** El puntero ha salido de la página con un botón mantenido. */
  private readonly manejarSalidaRaton = (): void => {
    this.ratonIzquierdo = false;
  };

  /**
   * Se pierde el foco de la ventana: las teclas liberadas mientras no
   * había foco no llegan, así que se sueltan todas para que no se
   * queden "pegadas".
   */
  private readonly manejarDesenfoque = (): void => {
    this.teclas.clear();
    this.ratonIzquierdo = false;
    this.pixelesGiro = 0;
  };

  // ====================================================================
  // Mando
  // ====================================================================

  /** Lee el stick izquierdo y RB del primer mando conectado. */
  private leerMando(): void {
    let mando: Gamepad | null = null;
    if (typeof navigator.getGamepads === 'function') {
      for (const candidato of navigator.getGamepads()) {
        if (candidato !== null) {
          mando = candidato;
          break;
        }
      }
    }
    if (mando === null) {
      this.stickAvanzar = 0;
      this.stickGirar = 0;
      this.mandoRB = false;
      return;
    }

    // Stick izquierdo: arriba (eje Y negativo) = adelante,
    // derecha (eje X positivo) = girar a la derecha.
    this.stickGirar = normalizarStick(mando.axes[0] ?? 0, this.zonaMuertaMando);
    this.stickAvanzar = -normalizarStick(mando.axes[1] ?? 0, this.zonaMuertaMando);

    // RB: borde de pulsación (libre → pulsada).
    const rbPulsado = mando.buttons[BOTON_RB]?.pressed ?? false;
    if (rbPulsado && !this.mandoRB) {
      this.activarSprint();
    }
    this.mandoRB = rbPulsado;
  }

  // ====================================================================
  // Esprint
  // ====================================================================

  /**
   * Activa el esprint si no está en curso ni en espera, y notifica la
   * pulsación exactamente una vez. Una pulsación durante la espera no
   * es una activación: se descarta sin notificar.
   */
  private activarSprint(): void {
    if (this.tiempoEspera > 0 || this.tiempoSprint > 0) {
      return;
    }
    this.tiempoSprint = this.duracionSprint;
    // La espera cuenta desde la activación (diseno.md §4).
    this.tiempoEspera = this.esperaSprint;
    this.notificar?.('sprint');
  }
}
