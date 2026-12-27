import type * as RAPIER from '@dimforge/rapier3d-compat';
import type { Object3D } from 'three';
import type { ConfiguracionPersonaje } from '../personajes/configuraciones';
import { Personaje } from '../personajes/personaje';
import { crearControladorPersonaje } from '../jugador/control';
import type { ControlPersonaje, Coordenadas, EstadoVertical } from '../jugador/control';
import { ControladorMovimiento } from '../nucleo/movimiento';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import { Esprint } from '../nucleo/esprint';
import { CicloVida } from '../personajes/cicloVida';
import type { EstadoCicloVida } from '../personajes/cicloVida';
import { CerebroBot, crearGeneradorAleatorio } from './cerebro';
import type { CofreObjetivo, SensorTransitable } from './cerebro';

/*
 * Adaptador entre el cerebro, el personaje y el controlador físico de un
 * bot (sesión 4, paso 5).
 *
 * Este módulo es la única parte de los bots que conoce Three.js y
 * Rapier; el cerebro (`src/bots/cerebro.ts`) sigue siendo lógica pura.
 * Cada instancia compone:
 *
 * - un `Personaje` propio (esqueleto, materiales y animaciones clonados),
 * - una cápsula y un `ControlPersonaje` propios en el mundo físico,
 * - un `CerebroBot` que implementa `IntencionMovimiento` y consulta el
 *   sensor de transitabilidad inyectado (terreno real frente al agua),
 * - un `ControladorMovimiento`, el MISMO que usa el jugador humano.
 *
 * El controlador de movimiento recibe como orientación de avance su
 * propia orientación (`movimiento.orientacion`) en lugar de la cámara:
 * así el eje `girar` del cerebro orienta al personaje y el eje
 * `avanzar` lo desplaza hacia donde mira, con la misma aceleración,
 * frenado, animaciones, colisiones, gravedad y caídas que el jugador:
 * ambos usan el mismo `ControladorMovimiento` y el mismo tipo de
 * controlador físico (`crearControladorPersonaje`, con el mismo
 * `CONFIG.fisica.gravedad` y los mismos estados verticales). El estado
 * físico lo integra `main.ts` con el `mundo.step()` compartido después
 * de mover a todos los personajes.
 *
 * Orden por paso fijo: `bot.actualizar(paso)` antes de
 * `fisica.mundo.step()`. La animación se actualiza una vez por
 * fotograma con `bot.actualizarAnimacion(dt)`.
 */

/** Datos necesarios para crear un bot completo. */
export interface OpcionesBot {
  /** Identificador del participante CPU al que representa. */
  readonly id: string;
  /** Configuración visual y de género del personaje. */
  readonly configuracion: ConfiguracionPersonaje;
  /** Mundo físico compartido donde se crea su cápsula. */
  readonly mundo: RAPIER.World;
  /** Punto de aparición de los pies, ya a la altura del terreno. */
  readonly aparicion: Coordenadas;
  /** Semilla de su generador aleatorio determinista. */
  readonly semilla: number;
  /** Sensor de transitabilidad del escenario (terreno vs. agua). */
  readonly esTransitable: SensorTransitable;
  /**
   * Predicado de zona jugable para la barrera invisible del mar (misma
   * consulta que el jugador). Si falta, la cápsula solo colisiona con el
   * escenario.
   */
  readonly esZonaJugable?: (x: number, z: number) => boolean;
}

export class Bot {
  /** Identificador del participante CPU. */
  readonly id: string;
  /** Personaje propio del bot (el llamador añade `objeto` a la escena). */
  readonly personaje: Personaje;
  private readonly control: ControlPersonaje;
  private readonly cerebro: CerebroBot;
  private readonly movimiento: ControladorMovimiento;
  /** Temporizador de esprint propio, con la misma lógica que el jugador. */
  private readonly esprint: Esprint;
  /** Aparición segura del bot, a la que reaparece tras Death01. */
  private readonly aparicion: Coordenadas;
  /** Mismo ciclo de daño, muerte y reaparición que el jugador. */
  private readonly cicloVida: CicloVida;

  /**
   * Crea un bot con su personaje, cápsula física y cerebro.
   *
   * @param opciones Identificador, configuración, mundo, aparición y semilla.
   * @returns Bot listo para añadirse a la escena y actualizarse por paso.
   */
  static async crear(opciones: OpcionesBot): Promise<Bot> {
    const personaje = await Personaje.crear(opciones.configuracion);
    const control = crearControladorPersonaje(
      opciones.mundo,
      opciones.aparicion,
      opciones.esZonaJugable === undefined
        ? {}
        : { esZonaJugable: opciones.esZonaJugable },
    );
    const cerebro = new CerebroBot({
      aleatorio: crearGeneradorAleatorio(opciones.semilla),
      esTransitable: opciones.esTransitable,
    });

    // Sincronización inicial: pies en la cápsula y mirada en el rumbo
    // inicial del cerebro. Se hace antes de crear el controlador de
    // movimiento porque éste toma su yaw inicial del objeto.
    const objeto = personaje.objeto;
    objeto.position.set(opciones.aparicion.x, opciones.aparicion.y, opciones.aparicion.z);
    objeto.rotation.y = cerebro.rumboObjetivo;

    return new Bot(opciones.id, personaje, control, cerebro, opciones.aparicion);
  }

  private constructor(
    id: string,
    personaje: Personaje,
    control: ControlPersonaje,
    cerebro: CerebroBot,
    aparicion: Coordenadas,
  ) {
    this.id = id;
    this.personaje = personaje;
    this.control = control;
    this.cerebro = cerebro;
    this.aparicion = { x: aparicion.x, y: aparicion.y, z: aparicion.z };

    // La orientación de avance es la del propio personaje (no hay
    // cámara de bot): girar con `girar` y avanzar con `avanzar` siguen
    // exactamente la misma cinemática que el jugador. El esprint lo
    // decide el temporizador del bot (se activa al avanzar cuando está
    // disponible), de modo que las botas de velocidad también le afectan.
    const esprint = new Esprint();
    this.esprint = esprint;
    const intencion: IntencionMovimiento = {
      get avanzar() {
        return cerebro.avanzar;
      },
      get girar() {
        return cerebro.girar;
      },
      get sprintActivo() {
        return esprint.activo;
      },
    };
    let movimiento: ControladorMovimiento;
    movimiento = new ControladorMovimiento(
      personaje,
      intencion,
      control,
      () => movimiento.orientacion,
    );
    this.movimiento = movimiento;

    // Mismo ciclo que el jugador: al iniciar la muerte se frena y se
    // reproduce Death01; al terminar, o reaparece en la aparición o
    // queda eliminado.
    this.cicloVida = new CicloVida({
      aparicion: this.aparicion,
      alIniciarMuerte: () => {
        movimiento.detener();
        personaje.reproducir('Death01');
      },
      reubicar: (posicion) => {
        movimiento.reubicar(posicion);
      },
    });
    // El fin de Death01 llega desde el AnimationMixer y se procesa en
    // el siguiente paso de lógica (ver CicloVida.actualizar).
    personaje.alTerminarClip((clip) => this.cicloVida.notificarClipTerminado(clip));
  }

  /** Raíz del personaje: hay que añadirla a la escena. */
  get objeto(): Object3D {
    return this.personaje.objeto;
  }

  /** Posición de los PIES del bot en el mundo (base de su cápsula). */
  get posicion(): Coordenadas {
    return this.control.posicion;
  }

  /** Estado vertical del bot tras el último paso físico. */
  get estadoVertical(): EstadoVertical {
    return this.control.estadoVertical;
  }

  /** Cierto si el bot está apoyado tras el último paso físico. */
  get enSuelo(): boolean {
    return this.control.enSuelo;
  }

  /** Estado del ciclo de vida compartido con el jugador. */
  get estadoVida(): EstadoCicloVida {
    return this.cicloVida.estado;
  }

  /** Cierto si el bot está muriendo (Death01) o eliminado. */
  get bloqueado(): boolean {
    return this.cicloVida.bloqueado;
  }

  /** Cierto solo si el bot está activo y admite nuevos daños. */
  get puedeRecibirDano(): boolean {
    return this.cicloVida.puedeRecibirDano;
  }

  /** true mientras el bot está esprintando (1,5 s por activación). */
  get sprintActivo(): boolean {
    return this.esprint.activo;
  }

  /** Segundos que quedan de esprint activo. */
  get sprintRestante(): number {
    return this.esprint.restante;
  }

  /** true si el bot puede activar el esprint ahora mismo. */
  get sprintDisponible(): boolean {
    return this.esprint.disponible;
  }

  /** Segundos que faltan para que el bot pueda volver a esprintar. */
  get esperaRestante(): number {
    return this.esprint.esperaRestante;
  }

  /** Espera configurada para las próximas activaciones del esprint, en s. */
  get esperaSprint(): number {
    return this.esprint.esperaConfigurada;
  }

  /**
   * Fija la espera del esprint para las próximas activaciones (5 s sin
   * botas, 3 s con botas). La duración del esprint (1,5 s) no cambia.
   *
   * @param segundos Nueva espera en segundos (≥ 0).
   */
  fijarEsperaSprint(segundos: number): void {
    this.esprint.fijarEsperaSprint(segundos);
  }

  /** Deja el esprint del bot como al inicio de una partida. */
  reiniciarEsprint(): void {
    this.esprint.reiniciar();
  }

  /**
   * Deja el bot como al inicio de una partida nueva: sin muerte ni
   * bloqueo en curso, esprint y cerebro reiniciados, de vuelta en su
   * aparición con la orientación inicial y en reposo. Reutiliza su
   * personaje, cápsula y oyentes; no crea entidades nuevas.
   */
  reiniciar(): void {
    this.cicloVida.reiniciar();
    this.esprint.reiniciar();
    this.cerebro.reiniciar();
    this.movimiento.reiniciar(this.aparicion, this.cerebro.rumboObjetivo);
    this.personaje.reproducir('Idle_Loop', 0);
  }

  /**
   * Inicia la pérdida de una vida (Death01). Ignora la llamada si el bot
   * ya está muriendo o eliminado.
   *
   * @param eliminado true si era su última vida.
   * @returns true si la muerte se inició.
   */
  iniciarMuerte(eliminado: boolean): boolean {
    return this.cicloVida.iniciarMuerte(eliminado);
  }

  /**
   * Avanza un paso fijo de lógica: actualiza el ciclo de vida, y si el
   * bot sigue activo actualiza el cerebro con la posición y orientación
   * reales y aplica la intención al movimiento y a la cápsula. Mientras
   * está muriendo o eliminado solo mantiene la física y la
   * sincronización, sin leer el cerebro ni cambiar la animación. Debe
   * llamarse antes de `fisica.mundo.step()`.
   *
   * @param paso Segundos del paso fijo (1/60 en el bucle).
   * @param cofres Cofres disponibles que el cerebro puede detectar y abrir/recoger.
   */
  actualizar(paso: number, cofres: readonly CofreObjetivo[] = []): void {
    this.esprint.actualizar(paso);
    const finDeMuerte = this.cicloVida.actualizar();
    if (this.cicloVida.bloqueado) {
      // Muriendo (Death01) o eliminado: física y sincronía, sin control.
      this.movimiento.actualizarBloqueado(paso);
      return;
    }
    if (finDeMuerte) {
      // Recién reaparecido: la reubicación ya dejó cápsula y modelo en
      // la aparición, sin aplicar un paso extra de física o control. Se
      // olvida el cofre que perseguía antes de morir.
      this.cerebro.olvidarObjetivoCofre();
      return;
    }
    const posicion = this.control.posicion;
    this.cerebro.actualizar(
      paso,
      posicion.x,
      posicion.z,
      this.movimiento.orientacion,
      cofres,
    );
    // El bot esprinta cuando avanza y el esprint está disponible; la
    // espera entre activaciones depende de si lleva botas (5 o 3 s).
    if (this.cerebro.avanzar > 0 && this.esprint.disponible) {
      this.esprint.activar();
    }
    this.movimiento.actualizar(paso);
  }

  /**
   * Avanza las animaciones propias del bot. Una vez por fotograma.
   *
   * @param dt Segundos transcurridos desde el fotograma anterior.
   */
  actualizarAnimacion(dt: number): void {
    this.personaje.actualizar(dt);
  }
}
