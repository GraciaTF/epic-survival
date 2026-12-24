import type * as RAPIER from '@dimforge/rapier3d-compat';
import type { Object3D } from 'three';
import type { ConfiguracionPersonaje } from '../personajes/configuraciones';
import { Personaje } from '../personajes/personaje';
import { crearControladorPersonaje } from '../jugador/control';
import type { ControlPersonaje, Coordenadas } from '../jugador/control';
import { ControladorMovimiento } from '../nucleo/movimiento';
import { CerebroBot, crearGeneradorAleatorio } from './cerebro';
import type { SensorTransitable } from './cerebro';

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
 * frenado, animaciones y colisiones que el jugador. El estado físico lo
 * integra `main.ts` con el `mundo.step()` compartido después de mover a
 * todos los personajes.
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
}

export class Bot {
  /** Identificador del participante CPU. */
  readonly id: string;
  /** Personaje propio del bot (el llamador añade `objeto` a la escena). */
  readonly personaje: Personaje;
  private readonly control: ControlPersonaje;
  private readonly cerebro: CerebroBot;
  private readonly movimiento: ControladorMovimiento;

  /**
   * Crea un bot con su personaje, cápsula física y cerebro.
   *
   * @param opciones Identificador, configuración, mundo, aparición y semilla.
   * @returns Bot listo para añadirse a la escena y actualizarse por paso.
   */
  static async crear(opciones: OpcionesBot): Promise<Bot> {
    const personaje = await Personaje.crear(opciones.configuracion);
    const control = crearControladorPersonaje(opciones.mundo, opciones.aparicion);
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

    return new Bot(opciones.id, personaje, control, cerebro);
  }

  private constructor(
    id: string,
    personaje: Personaje,
    control: ControlPersonaje,
    cerebro: CerebroBot,
  ) {
    this.id = id;
    this.personaje = personaje;
    this.control = control;
    this.cerebro = cerebro;

    // La orientación de avance es la del propio personaje (no hay
    // cámara de bot): girar con `girar` y avanzar con `avanzar` siguen
    // exactamente la misma cinemática que el jugador.
    let movimiento: ControladorMovimiento;
    movimiento = new ControladorMovimiento(
      personaje,
      cerebro,
      control,
      () => movimiento.orientacion,
    );
    this.movimiento = movimiento;
  }

  /** Raíz del personaje: hay que añadirla a la escena. */
  get objeto(): Object3D {
    return this.personaje.objeto;
  }

  /** Posición de los PIES del bot en el mundo (base de su cápsula). */
  get posicion(): Coordenadas {
    return this.control.posicion;
  }

  /**
   * Avanza un paso fijo de lógica: actualiza el cerebro con la posición
   * y orientación reales y después aplica la intención al movimiento y
   * a la cápsula. Debe llamarse antes de `fisica.mundo.step()`.
   *
   * @param paso Segundos del paso fijo (1/60 en el bucle).
   */
  actualizar(paso: number): void {
    const posicion = this.control.posicion;
    this.cerebro.actualizar(paso, posicion.x, posicion.z, this.movimiento.orientacion);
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
