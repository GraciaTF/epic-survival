import { CONFIG } from '../config';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import type { GeneradorAleatorio } from '../nucleo/aleatorio';

export { crearGeneradorAleatorio };
export type { GeneradorAleatorio };

/*
 * Cerebro de un bot de Epic Survival (sesión 4, paso 5): LÓGICA PURA.
 *
 * Decide una intención de movimiento compatible con la entrada humana
 * (`IntencionMovimiento`: avanzar, girar y sprintActivo) sin conocer
 * Three.js, Rapier ni el DOM. El adaptador (`src/bots/bot.ts`) le
 * entrega en cada paso la posición y orientación reales del personaje y
 * el sensor de transitabilidad (`esTransitable`), y él solo calcula los
 * ejes; el desplazamiento y las colisiones siguen siendo del
 * `ControladorMovimiento` y del controlador físico.
 *
 * Comportamiento:
 *
 * - Exploración aleatoria: elige un rumbo inicial y, cada
 *   `intervaloCambioRumbo` segundos, aplica un desvío aleatorio. El
 *   generador se inyecta (`aleatorio`), de modo que las pruebas y las
 *   partidas pueden ser deterministas. No hay círculo ni radio máximo:
 *   el bot puede recorrer toda la superficie transitable de la isla.
 * - Sensor de transitabilidad: antes de moverse comprueba, con el
 *   sensor inyectado `esTransitable`, varios puntos repartidos hacia
 *   delante en la dirección a la que mira (`distanciaSonda`,
 *   `muestrasSonda`). Solo pide avanzar si TODAS esas sondas son tierra
 *   pisable. Si el rumbo objetivo apunta a agua o al borde del terreno,
 *   busca el rumbo transitable más cercano girando alrededor del
 *   bloqueado (`muestrasRumbo` direcciones candidatas).
 * - Seguimiento del rumbo: gira con el eje `girar` hacia el rumbo
 *   objetivo (signo coherente con `ControladorMovimiento`: +1 reduce el
 *   yaw). Mientras el desfase sea grande o la dirección actual no sea
 *   transitable, gira en el sitio (`avanzar = 0`) para no desplazarse
 *   hacia el agua; después avanza.
 * - Bloqueo: si pide avanzar pero el desplazamiento real por paso se
 *   queda por debajo de `velocidadMinima` durante `tiempoReaccion`,
 *   reacciona eligiendo un rumbo contrario con un pequeño desvío
 *   aleatorio; si ese rumbo tampoco es transitable, elige el más cercano
 *   que sí lo sea.
 * - Cofres: si recibe cofres disponibles en `actualizar` y hay alguno a
 *   menos de `distanciaDeteccionCofre` (5 m), persigue el más cercano.
 *   Se acerca hasta entrar en el radio de contacto del cofre (primer
 *   contacto: lo abre), se retira más allá del radio con un margen y
 *   vuelve a entrar (segundo contacto: recoge el contenido). Si el cofre
 *   desaparece de la lista (recogido por alguien), vuelve a explorar. Si
 *   se bloquea camino del cofre, hace un breve desvío lateral.
 * - No persigue ni ataca a otros participantes ni usa el esprint
 *   (`sprintActivo` es siempre false).
 */

/**
 * Sensor de transitabilidad que consume el cerebro: true si (x, z) es
 * tierra pisable. En el juego lo implementa la consulta geométrica de
 * `src/mundo/transitable.ts`; en pruebas se inyecta uno controlado.
 */
export type SensorTransitable = (x: number, z: number) => boolean;

/** Cofre disponible que el cerebro puede detectar y perseguir (datos XZ). */
export interface CofreObjetivo {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

/** Fase de la persecución de un cofre, o `ninguna` si solo explora. */
export type FaseCofre = 'ninguna' | 'acercarse' | 'retirarse';

/** Ajustes opcionales de `CerebroBot`; los ausentes salen de CONFIG.bots. */
export interface OpcionesCerebroBot {
  /** Generador aleatorio inyectado (obligatorio para controlar el azar). */
  readonly aleatorio: GeneradorAleatorio;
  /** Sensor de transitabilidad inyectado (obligatorio para evitar el agua). */
  readonly esTransitable: SensorTransitable;
  /** Segundos entre cambios de rumbo (exploracion.intervaloCambioRumbo). */
  readonly intervaloCambioRumbo?: number;
  /** Desvío máximo por cambio de rumbo, en rad (giroMaximoCambio). */
  readonly giroMaximoCambio?: number;
  /** Alcance de las sondas delanteras, en m (exploracion.distanciaSonda). */
  readonly distanciaSonda?: number;
  /** Puntos repartidos en el alcance de las sondas (muestrasSonda). */
  readonly muestrasSonda?: number;
  /** Direcciones candidatas al buscar un rumbo seguro (muestrasRumbo). */
  readonly muestrasRumbo?: number;
  /** Ganancia del eje de giro por radián (direccion.gananciaGiro). */
  readonly gananciaGiro?: number;
  /** Banda muerta de rumbo, en rad (direccion.umbralRumbo). */
  readonly umbralRumbo?: number;
  /** Desfase máximo para avanzar a la vez que se gira (rad). */
  readonly anguloMaximoAvanzando?: number;
  /** Velocidad real mínima para no considerarse bloqueado, m/s. */
  readonly velocidadMinimaBloqueo?: number;
  /** Tiempo continuo bloqueado antes de reaccionar, en s. */
  readonly tiempoReaccionBloqueo?: number;
  /** Desvío máximo al reaccionar a un bloqueo, en rad. */
  readonly desvioMaximoReaccion?: number;
  /** Distancia máxima para detectar un cofre, en m (< 5). */
  readonly distanciaDeteccionCofre?: number;
  /** Radio de contacto del cofre, en m (para decidir acercarse/retirarse). */
  readonly radioContactoCofre?: number;
  /** Margen adicional al radio para dar el cofre por abandonado, en m. */
  readonly margenRetiradaCofre?: number;
  /** Duración del desvío lateral al quedar bloqueado camino del cofre, en s. */
  readonly duracionDesvioCofre?: number;
}

/** Normaliza un ángulo a (-π, π]. */
function normalizarAngulo(angulo: number): number {
  return Math.atan2(Math.sin(angulo), Math.cos(angulo));
}

/** Diferencia angular más corta desde `actual` hasta `objetivo`. */
function diferenciaAngular(objetivo: number, actual: number): number {
  return normalizarAngulo(objetivo - actual);
}

/** Limita un valor al intervalo [minimo, maximo]. */
function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(maximo, Math.max(minimo, valor));
}

export class CerebroBot implements IntencionMovimiento {
  private readonly aleatorio: GeneradorAleatorio;
  private readonly esTransitable: SensorTransitable;
  private readonly intervaloCambioRumbo: number;
  private readonly giroMaximoCambio: number;
  private readonly distanciaSonda: number;
  private readonly muestrasSonda: number;
  private readonly muestrasRumbo: number;
  private readonly gananciaGiro: number;
  private readonly umbralRumbo: number;
  private readonly anguloMaximoAvanzando: number;
  private readonly velocidadMinimaBloqueo: number;
  private readonly tiempoReaccionBloqueo: number;
  private readonly desvioMaximoReaccion: number;
  private readonly distanciaDeteccionCofre: number;
  private readonly radioContactoCofre: number;
  private readonly margenRetiradaCofre: number;
  private readonly duracionDesvioCofre: number;

  /** Rumbo objetivo en rad (misma convención que el yaw: avance = sin, cos). */
  private readonly rumboInicial: number;
  private rumbo: number;
  /** Segundos que faltan para el próximo cambio periódico de rumbo. */
  private tiempoCambioRumbo: number;

  /** Posición del paso anterior, para medir el desplazamiento real. */
  private xAnterior: number | null = null;
  private zAnterior: number | null = null;
  /** Tiempo continuo que lleva pidiendo avanzar sin moverse, en s. */
  private tiempoBloqueado = 0;

  /** Cofre perseguido actualmente (null si solo explora). */
  private cofreObjetivo: CofreObjetivo | null = null;
  private faseCofre: FaseCofre = 'ninguna';
  /** Tiempo restante de un desvío lateral por bloqueo camino del cofre, en s. */
  private tiempoDesvioCofre = 0;

  /** Ejes que lee `ControladorMovimiento`. */
  private avanzarActual = 1;
  private girarActual = 0;
  /** Si en el paso anterior se estaba pidiendo avanzar. */
  private avanzando = true;

  constructor(opciones: OpcionesCerebroBot) {
    this.aleatorio = opciones.aleatorio;
    this.esTransitable = opciones.esTransitable;
    this.intervaloCambioRumbo =
      opciones.intervaloCambioRumbo ?? CONFIG.bots.exploracion.intervaloCambioRumbo;
    this.giroMaximoCambio =
      opciones.giroMaximoCambio ?? CONFIG.bots.exploracion.giroMaximoCambio;
    this.distanciaSonda =
      opciones.distanciaSonda ?? CONFIG.bots.exploracion.distanciaSonda;
    this.muestrasSonda = Math.max(
      1,
      Math.floor(opciones.muestrasSonda ?? CONFIG.bots.exploracion.muestrasSonda),
    );
    this.muestrasRumbo = Math.max(
      2,
      Math.floor(opciones.muestrasRumbo ?? CONFIG.bots.exploracion.muestrasRumbo),
    );
    this.gananciaGiro = opciones.gananciaGiro ?? CONFIG.bots.direccion.gananciaGiro;
    this.umbralRumbo = opciones.umbralRumbo ?? CONFIG.bots.direccion.umbralRumbo;
    this.anguloMaximoAvanzando =
      opciones.anguloMaximoAvanzando ?? CONFIG.bots.direccion.anguloMaximoAvanzando;
    this.velocidadMinimaBloqueo =
      opciones.velocidadMinimaBloqueo ?? CONFIG.bots.bloqueo.velocidadMinima;
    this.tiempoReaccionBloqueo =
      opciones.tiempoReaccionBloqueo ?? CONFIG.bots.bloqueo.tiempoReaccion;
    this.desvioMaximoReaccion =
      opciones.desvioMaximoReaccion ?? CONFIG.bots.bloqueo.desvioMaximoReaccion;
    this.distanciaDeteccionCofre =
      opciones.distanciaDeteccionCofre ?? CONFIG.bots.cofres.distanciaDeteccion;
    this.radioContactoCofre =
      opciones.radioContactoCofre ?? CONFIG.cofres.radioContacto;
    this.margenRetiradaCofre =
      opciones.margenRetiradaCofre ?? CONFIG.bots.cofres.margenRetirada;
    this.duracionDesvioCofre =
      opciones.duracionDesvioCofre ?? CONFIG.bots.cofres.duracionDesvio;

    // Rumbo inicial aleatorio y primer cambio periódico tras el intervalo.
    this.rumboInicial = normalizarAngulo(this.aleatorio() * Math.PI * 2);
    this.rumbo = this.rumboInicial;
    this.tiempoCambioRumbo = this.intervaloCambioRumbo;
  }

  /**
   * Devuelve el cerebro al estado inicial de una partida nueva: mismo
   * rumbo inicial, temporizador de cambio de rumbo completo y sin
   * bloqueo ni posiciones previas heredadas. No consume el generador
   * aleatorio; los siguientes cambios de rumbo siguen su secuencia.
   */
  reiniciar(): void {
    this.rumbo = this.rumboInicial;
    this.tiempoCambioRumbo = this.intervaloCambioRumbo;
    this.xAnterior = null;
    this.zAnterior = null;
    this.tiempoBloqueado = 0;
    this.olvidarObjetivoCofre();
    this.avanzarActual = 1;
    this.girarActual = 0;
    this.avanzando = true;
  }

  /**
   * Olvida el cofre perseguido y vuelve a la exploración. Útil al
   * reaparecer tras una muerte: el objetivo anterior puede quedar lejos
   * y solo debe retomarse si sigue dentro de la distancia de detección.
   */
  olvidarObjetivoCofre(): void {
    this.cofreObjetivo = null;
    this.faseCofre = 'ninguna';
    this.tiempoDesvioCofre = 0;
  }

  /** Eje de avance: +1 adelante, 0 mientras gira en el sitio. */
  get avanzar(): number {
    return this.avanzarActual;
  }

  /** Eje de giro en [-1, 1] (signo coherente con movimiento.ts). */
  get girar(): number {
    return this.girarActual;
  }

  /** Los bots todavía no usan el esprint. */
  get sprintActivo(): boolean {
    return false;
  }

  /** Rumbo objetivo actual, en rad (útil para depuración y pruebas). */
  get rumboObjetivo(): number {
    return this.rumbo;
  }

  /** Cofre perseguido actualmente, o null si está explorando. */
  get objetivoCofre(): CofreObjetivo | null {
    return this.cofreObjetivo === null ? null : { ...this.cofreObjetivo };
  }

  /** Fase actual de la persecución de cofres. */
  get faseCofreActual(): FaseCofre {
    return this.faseCofre;
  }

  /**
   * Comprueba si TODAS las sondas delanteras a lo largo de `rumbo` caen
   * en tierra transitable. Las sondas se reparten uniformemente entre el
   * primer punto y `distanciaSonda`.
   */
  private esRumboTransitable(x: number, z: number, rumbo: number): boolean {
    const dx = Math.sin(rumbo);
    const dz = Math.cos(rumbo);
    for (let i = 1; i <= this.muestrasSonda; i++) {
      const distancia = (this.distanciaSonda * i) / this.muestrasSonda;
      if (!this.esTransitable(x + dx * distancia, z + dz * distancia)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Devuelve `preferido` si es transitable; si no, busca el rumbo
   * transitable más cercano en ángulo, alternando a ambos lados del
   * preferido en pasos de `2π / muestrasRumbo`. Si no existe ninguno
   * (p. ej. un punto aislado sin salida), devuelve `preferido` y el bot
   * se quedará girando en el sitio sin avanzar.
   */
  private elegirRumboTransitable(x: number, z: number, preferido: number): number {
    if (this.esRumboTransitable(x, z, preferido)) {
      return preferido;
    }
    const paso = (Math.PI * 2) / this.muestrasRumbo;
    for (let i = 1; i < this.muestrasRumbo; i++) {
      const saltos = Math.ceil(i / 2);
      const signo = i % 2 === 1 ? 1 : -1;
      const candidato = normalizarAngulo(preferido + signo * saltos * paso);
      if (this.esRumboTransitable(x, z, candidato)) {
        return candidato;
      }
    }
    return preferido;
  }

  /**
   * Conserva el cofre perseguido si sigue disponible o detecta el más
   * cercano a menos de `distanciaDeteccionCofre` (5 m por defecto).
   */
  private actualizarObjetivoCofre(
    x: number,
    z: number,
    cofres: readonly CofreObjetivo[],
  ): void {
    const actual = this.cofreObjetivo;
    if (actual !== null) {
      const vigente = cofres.find((cofre) => cofre.id === actual.id);
      if (vigente !== undefined) {
        this.cofreObjetivo = { id: vigente.id, x: vigente.x, z: vigente.z };
        return;
      }
      this.olvidarObjetivoCofre();
    }

    let mejor: CofreObjetivo | null = null;
    let mejorDistancia = this.distanciaDeteccionCofre;
    for (const cofre of cofres) {
      const distancia = Math.hypot(cofre.x - x, cofre.z - z);
      if (distancia < mejorDistancia) {
        mejorDistancia = distancia;
        mejor = cofre;
      }
    }
    if (mejor !== null) {
      this.cofreObjetivo = { id: mejor.id, x: mejor.x, z: mejor.z };
      this.faseCofre = 'acercarse';
      this.tiempoDesvioCofre = 0;
    }
  }

  /**
   * Dirige el rumbo hacia el cofre (fase `acercarse`) o en sentido
   * contrario (fase `retirarse`, tras el primer contacto) respetando
   * siempre la transitabilidad. Si se bloquea, hace un desvío lateral
   * temporal antes de volver a apuntar al cofre.
   */
  private perseguirCofre(
    paso: number,
    x: number,
    z: number,
    bloqueado: boolean,
  ): void {
    const objetivo = this.cofreObjetivo;
    if (objetivo === null) {
      return;
    }
    const dx = objetivo.x - x;
    const dz = objetivo.z - z;
    const distancia = Math.hypot(dx, dz);
    const radio = this.radioContactoCofre;
    if (this.faseCofre === 'acercarse' && distancia <= radio) {
      // Primer contacto: el cofre se ha abierto; hay que salir y volver.
      this.faseCofre = 'retirarse';
      this.tiempoDesvioCofre = 0;
      this.tiempoBloqueado = 0;
    } else if (
      this.faseCofre === 'retirarse' &&
      distancia >= radio + this.margenRetiradaCofre
    ) {
      // Ya se ha salido del radio: se puede volver a entrar para recoger.
      this.faseCofre = 'acercarse';
      this.tiempoDesvioCofre = 0;
      this.tiempoBloqueado = 0;
    }

    const rumboDeseado =
      this.faseCofre === 'retirarse'
        ? normalizarAngulo(Math.atan2(-dx, -dz))
        : normalizarAngulo(Math.atan2(dx, dz));

    if (bloqueado) {
      const signo = this.aleatorio() < 0.5 ? 1 : -1;
      const desvio = normalizarAngulo(rumboDeseado + (signo * Math.PI) / 2);
      this.rumbo = this.elegirRumboTransitable(x, z, desvio);
      this.tiempoDesvioCofre = this.duracionDesvioCofre;
      return;
    }
    if (this.tiempoDesvioCofre > 0) {
      this.tiempoDesvioCofre = Math.max(0, this.tiempoDesvioCofre - paso);
      if (!this.esRumboTransitable(x, z, this.rumbo)) {
        this.rumbo = this.elegirRumboTransitable(x, z, this.rumbo);
      }
      return;
    }
    this.rumbo = this.elegirRumboTransitable(x, z, rumboDeseado);
  }

  /**
   * Avanza un paso de lógica del cerebro y actualiza la intención.
   *
   * @param paso Segundos transcurridos (1/60 en el bucle).
   * @param x Posición X real del personaje (pies).
   * @param z Posición Z real del personaje (pies).
   * @param orientacion Orientación actual del personaje (yaw en rad).
   * @param cofres Cofres disponibles en la partida (los recogidos no se incluyen).
   */
  actualizar(
    paso: number,
    x: number,
    z: number,
    orientacion: number,
    cofres: readonly CofreObjetivo[] = [],
  ): void {
    if (!(paso > 0)) {
      return;
    }

    // --- 1. Bloqueo: desplazamiento real del paso anterior ---
    let bloqueado = false;
    if (this.xAnterior !== null && this.zAnterior !== null) {
      const desplazamiento = Math.hypot(x - this.xAnterior, z - this.zAnterior);
      const velocidadReal = desplazamiento / paso;
      if (this.avanzando && velocidadReal < this.velocidadMinimaBloqueo) {
        this.tiempoBloqueado += paso;
        if (this.tiempoBloqueado >= this.tiempoReaccionBloqueo) {
          bloqueado = true;
          this.tiempoBloqueado = 0;
        }
      } else {
        this.tiempoBloqueado = 0;
      }
    }
    this.xAnterior = x;
    this.zAnterior = z;

    // --- 2-4. Cofre perseguido o exploración aleatoria ---
    this.actualizarObjetivoCofre(x, z, cofres);
    if (this.cofreObjetivo !== null) {
      // Persecución de cofre: el rumbo se recalcula hacia el objetivo
      // (o en sentido contrario al retirarse) y se detiene el ciclo de
      // cambios aleatorios de exploración mientras dure.
      this.perseguirCofre(paso, x, z, bloqueado);
    } else {
      // Cambio periódico de rumbo (exploración aleatoria)
      this.tiempoCambioRumbo -= paso;
      if (this.tiempoCambioRumbo <= 0) {
        const desvio = (this.aleatorio() * 2 - 1) * this.giroMaximoCambio;
        const candidato = normalizarAngulo(this.rumbo + desvio);
        this.rumbo = this.elegirRumboTransitable(x, z, candidato);
        this.tiempoCambioRumbo += this.intervaloCambioRumbo;
      }

      // Reacción a bloqueo: rumbo contrario (o el seguro más cercano)
      if (bloqueado) {
        const desvio = (this.aleatorio() * 2 - 1) * this.desvioMaximoReaccion;
        const preferido = normalizarAngulo(orientacion + Math.PI + desvio);
        this.rumbo = this.elegirRumboTransitable(x, z, preferido);
        // El próximo cambio periódico vuelve a esperar el intervalo completo.
        this.tiempoCambioRumbo = this.intervaloCambioRumbo;
      }

      // Borde del terreno / agua: rodear hacia un rumbo transitable
      if (!this.esRumboTransitable(x, z, this.rumbo)) {
        this.rumbo = this.elegirRumboTransitable(x, z, this.rumbo);
        this.tiempoCambioRumbo = this.intervaloCambioRumbo;
      }
    }

    // --- 5. Traducir rumbo a intención (avanzar / girar) ---
    const diferencia = diferenciaAngular(this.rumbo, orientacion);
    // Solo se avanza si la dirección a la que se mira ahora mismo tiene
    // todas las sondas en tierra y el desfase con el rumbo es pequeño.
    const direccionActualTransitable = this.esRumboTransitable(x, z, orientacion);
    // La banda muerta de rumbo no debe dejar de girar si aún se está
    // mirando a una zona no transitable: en ese caso se sigue corrigiendo
    // hacia el rumbo objetivo (que sí es transitable) aunque el desfase
    // sea pequeño.
    const alineado = Math.abs(diferencia) <= this.umbralRumbo;
    this.girarActual =
      alineado && direccionActualTransitable
        ? 0
        : limitar(-diferencia * this.gananciaGiro, -1, 1);
    this.avanzarActual =
      direccionActualTransitable && Math.abs(diferencia) <= this.anguloMaximoAvanzando ? 1 : 0;
    this.avanzando = this.avanzarActual > 0;
  }
}
