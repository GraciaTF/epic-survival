import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';

/*
 * Controlador físico del personaje (paso 2 de la incorporación de
 * Rapier).
 *
 * Qué es este módulo: la FÍSICA PURA de un personaje. Por cada
 * personaje se crea una cápsula independiente (cuerpo
 * `kinematicPositionBased` + colisionador `capsule`) y un
 * `KinematicCharacterController` de Rapier que resuelve contra el
 * escenario cada desplazamiento que se le pide.
 *
 * Por qué cinemático y no dinámico:
 *
 * - El movimiento del personaje (marcha, sprint, aceleración, freno,
 *   giro) lo decide src/nucleo/movimiento.ts con su propia lógica de
 *   velocidad. Ese módulo no empuja un cuerpo: pide un
 *   desplazamiento y este controlador lo RESUELVE contra el mundo
 *   (escalones, pendientes, paredes) devolviendo la posición final.
 * - Al ser cinemático, la física nunca mueve a la cápsula por su
 *   cuenta (no hay gravedad ni empujones sobre ella): solo obedece.
 *   Es exactamente el contrato "sin salto, sin embestida, sin
 *   muelles ni empujones" de este paso.
 *
 * Qué resuelve el `KinematicCharacterController` (todo medido contra
 * el escenario real con la geometría del trimesh de src/fisica/mundo.ts):
 *
 * - Autostep de 0,35 m: sube escalones de un solo movimiento (los
 *   escalones de orilla del puente miden 0,36/0,46; el acceso medido
 *   desde la orilla oeste sube 0,335 m).
 * - Snap-to-ground: mantiene la cápsula pegada al suelo al bajar
 *   pendientes y bordes (requisito: solo MANTIENE, no adquiere: si
 *   arranca en el aire, no busca suelo).
 * - Ángulos de pendiente: sube hasta `pendienteSubida` grados (la
 *   orilla del río, 33°, es transitable) y por encima de
 *   `pendienteResbalo` resbala.
 * - Offset de 0,01 m: deja una película entre la cápsula y los
 *   obstáculos para que el controlador no se clave dentro de ellos.
 *
 * --- Grupos de colisión (por qué no se empujan ni se atraviesan) ---
 *
 * InteractionGroups de Rapier son 32 bits: 16 de membresía (altos) y
 * 16 de máscara (bajos). Dos entidades interactúan si se cumplen las
 * DOS condiciones: ((a >> 16) & b) != 0 && ((b >> 16) & a) != 0.
 *
 * - Cápsula: membresía `personaje`, máscara `escenario`. Entre dos
 *   cápsulas la primera condición da 0 ⇒ NO hay contacto físico: dos
 *   personajes no se empujan (además, ambos son cinemáticos y el
 *   solucionador no los movería). Con el escenario (máscara por
 *   defecto 0xffff) sí interactúa.
 * - Filtro del controlador (`filterGroups` al llamar a
 *   `computeColliderMovement`): `escenario|personaje` en ambos
 *   lados. Así cada cápsula usa como obstáculo tanto el escenario
 *   como las demás cápsulas: no se atraviesan. Con un solo lado no
 *   basta (medido: la otra cápsula quedaría invisible y se
 *   atravesaría).
 *
 * --- Orden de uso (lo ensambla main.ts) ---
 *
 * 1. `crearMundoFisico` (una vez) y `crearControladorPersonaje`
 *    (una vez por personaje).
 * 2. Un primer `mundo.step()` tras crear la cápsula: Rapier solo
 *    refresca su índice de consultas al dar un paso, y sin él el
 *    primer `desplazar` no vería el escenario.
 * 3. Por cada paso fijo: `desplazar(delta)` (mide y decide la nueva
 *    posición, sin tocar el cuerpo) y DESPUÉS `mundo.step()` (aplica
 *    la posición pedida y refresca el índice para el paso siguiente).
 *
 * Este módulo no conoce la entrada, la cámara ni la animación: eso
 * es responsabilidad de src/nucleo/movimiento.ts. Tampoco consulta el
 * terreno con rayos: para eso ya está el trimesh del mundo físico.
 */

/** Coordenadas de un punto o de un desplazamiento, en el mundo. */
export interface Coordenadas {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Contrato mínimo que consume el controlador de movimiento. */
export interface ControlPersonaje {
  /**
   * Posición de los PIES del personaje (la base del modelo animado),
   * en coordenadas del mundo. Es la referencia que hay que copiar al
   * objeto del personaje para mantener cápsula y modelo sincronizados.
   */
  readonly posicion: Coordenadas;
  /** Cierto si, en el último `desplazar`, la cápsula pisa suelo. */
  readonly enSuelo: boolean;
  /**
   * Resuelve un desplazamiento deseado contra el escenario y avanza
   * la posición de los pies al resultado (nunca choca: el movimiento
   * se recorta o se convierte en subida/bajada según el terreno).
   *
   * Llamar una vez por paso fijo, ANTES de `mundo.step()`.
   *
   * @param delta Desplazamiento deseado en metros (x/y/z).
   */
  desplazar(delta: Coordenadas): void;
}

/** Ajustes opcionales de `crearControladorPersonaje`. */
export interface OpcionesControlPersonaje {
  /** Alto total de la cápsula, en m (CONFIG.jugador.alto). */
  readonly alto?: number;
  /** Radio de la cápsula, en m (CONFIG.jugador.radio). */
  readonly radio?: number;
  /** Separación de los obstáculos, en m (CONFIG.jugador.offset). */
  readonly offset?: number;
  /** Escalón subible, en m (CONFIG.jugador.autostep). */
  readonly autostep?: number;
  /** Ancho mínimo de escalón, en m (CONFIG.jugador.autostepAncho). */
  readonly autostepAncho?: number;
  /** Distancia de pegado al suelo, en m (CONFIG.jugador.snapSuelo). */
  readonly snapSuelo?: number;
  /** Pendiente máxima subible, en grados (CONFIG.jugador.pendienteSubida). */
  readonly pendienteSubida?: number;
  /** Pendiente de resbalo, en grados (CONFIG.jugador.pendienteResbalo). */
  readonly pendienteResbalo?: number;
}

/**
 * Crea la cápsula física y el controlador de un personaje.
 *
 * @param mundo Mundo físico ya creado con `crearMundoFisico`.
 * @param posicion Punto de aparición: los PIES del personaje.
 * @param opciones Ajustes que sobrescriben `CONFIG.jugador`.
 * @returns Contrato mínimo (`posicion`, `enSuelo`, `desplazar`).
 */
export function crearControladorPersonaje(
  mundo: RAPIER.World,
  posicion: Coordenadas,
  opciones: OpcionesControlPersonaje = {},
): ControlPersonaje {
  // --- 1. Geometría de la cápsula ---
  // El modelo del personaje mide 1,820 m; la cápsula lo representa con
  // dos hemisferios de `radio` y un cilindro central: la media altura
  // es la parte cilíndrica, (alto − 2·radio) / 2.
  const alto = opciones.alto ?? CONFIG.jugador.alto;
  const radio = opciones.radio ?? CONFIG.jugador.radio;
  const mediaAltura = (alto - 2 * radio) / 2;
  // Altura del CENTRO de la cápsula sobre los pies (media altura +
  // radio): es el puente entre "pies del modelo" y "cuerpo de Rapier".
  const ascensoCentro = mediaAltura + radio;

  const offset = opciones.offset ?? CONFIG.jugador.offset;
  const autostep = opciones.autostep ?? CONFIG.jugador.autostep;
  const autostepAncho = opciones.autostepAncho ?? CONFIG.jugador.autostepAncho;
  const snapSuelo = opciones.snapSuelo ?? CONFIG.jugador.snapSuelo;
  const gradosASexagesimales = Math.PI / 180;
  const pendienteSubida = (opciones.pendienteSubida ?? CONFIG.jugador.pendienteSubida)
    * gradosASexagesimales;
  const pendienteResbalo = (opciones.pendienteResbalo ?? CONFIG.jugador.pendienteResbalo)
    * gradosASexagesimales;

  // --- 2. Grupos de interacción (ver cabecera) ---
  const { escenario, personaje } = CONFIG.jugador.grupos;
  // Cápsula: membresía personaje, máscara solo escenario ⇒ nunca
  // contacto físico entre cápsulas.
  const gruposCapsula = (personaje << 16) | escenario;
  // Filtro del controlador: ambos grupos por ambos lados ⇒ el
  // escenario y las demás cápsulas cuentan como obstáculo.
  const gruposFiltro = (escenario | personaje) | ((escenario | personaje) << 16);

  // --- 3. Cuerpo cinemático + colisionador ---
  // Cinemático basado en posición: la física solo aplica la posición
  // que se le pide (setNextKinematicTranslation), sin integrar
  // velocidades ni fuerzas.
  const cuerpo = mundo.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      posicion.x,
      posicion.y + ascensoCentro,
      posicion.z,
    ),
  );
  const capsula = mundo.createCollider(
    RAPIER.ColliderDesc.capsule(mediaAltura, radio).setCollisionGroups(gruposCapsula),
    cuerpo,
  );

  // --- 4. Controlador de personaje ---
  const controlador = mundo.createCharacterController(offset);
  // Arriba = +Y (la subida se mide contra la vertical del mundo).
  controlador.setUp({ x: 0, y: 1, z: 0 });
  // Deslizar por las pendientes en vez de bloquearse en ellas.
  controlador.setSlideEnabled(true);
  controlador.enableAutostep(autostep, autostepAncho, false);
  controlador.enableSnapToGround(snapSuelo);
  controlador.setMaxSlopeClimbAngle(pendienteSubida);
  controlador.setMinSlopeSlideAngle(pendienteResbalo);
  // Sin empujes a cuerpos dinámicos (requisito: ni embestida ni
  // empujones): el controlador solo desplaza a su propia cápsula.

  // --- 5. Estado: posición de los PIES ---
  // Se lleva aquí (y no en el cuerpo) porque es la referencia que
  // consume el modelo animado: coincide con la base del personaje.
  let x = posicion.x;
  let y = posicion.y;
  let z = posicion.z;
  let enSuelo = false;

  return {
    get posicion(): Coordenadas {
      return { x, y, z };
    },
    get enSuelo(): boolean {
      return enSuelo;
    },
    desplazar(delta: Coordenadas): void {
      // Mide el desplazamiento posible contra el escenario (con el
      // filtro de grupos de la cabecera) sin tocar aún el cuerpo.
      controlador.computeColliderMovement(capsula, delta, undefined, gruposFiltro);
      const movimiento = controlador.computedMovement();
      x += movimiento.x;
      y += movimiento.y;
      z += movimiento.z;
      enSuelo = controlador.computedGrounded();
      // Pide al cuerpo la posición del CENTRO de la cápsula: la
      // aplica `mundo.step()`, que main.ts llama después del
      // movimiento de este paso.
      cuerpo.setNextKinematicTranslation({ x, y: y + ascensoCentro, z });
    },
  };
}
