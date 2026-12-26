import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';
import { integrarVelocidadVertical, resolverEstadoVertical } from './vertical';
import type { EstadoVertical, ResultadoEstadoVertical } from './vertical';

export type { EstadoVertical } from './vertical';

/*
 * Controlador físico del personaje (Rapier).
 *
 * Qué es este módulo: la FÍSICA PURA de un personaje. Por cada
 * personaje (jugador humano o bot) se crea una cápsula independiente
 * (cuerpo `kinematicPositionBased` + colisionador `capsule`) y un
 * `KinematicCharacterController` de Rapier que resuelve contra el
 * escenario cada desplazamiento que se le pide.
 *
 * Por qué cinemático y no dinámico:
 *
 * - El movimiento horizontal del personaje (marcha, sprint,
 *   aceleración, freno, giro) lo decide src/nucleo/movimiento.ts con su
 *   propia lógica de velocidad. Ese módulo no empuja un cuerpo: pide un
 *   desplazamiento y este controlador lo RESUELVE contra el mundo
 *   (escalones, pendientes, paredes) devolviendo la posición final.
 * - La gravedad y la velocidad vertical SÍ las integra este módulo,
 *   igual para jugador y bots: en cada paso suma `gravedad × paso` a la
 *   velocidad vertical (con tope en `velocidadMaximaCaida`), pide al
 *   controlador que mueva la cápsula ese desplazamiento vertical y
 *   actualiza el estado (`apoyado`, `en_aire`, `cayendo`, `aterrizando`).
 *   Al ser cinemático, Rapier no mueve la cápsula por su cuenta: solo
 *   obedece el desplazamiento ya resuelto, lo que mantiene el control
 *   determinista y compatible con el movimiento horizontal actual.
 *
 * Qué resuelve el `KinematicCharacterController` (todo medido contra
 * el escenario real con los trimesh de src/fisica/mundo.ts):
 *
 * - Autostep de 0,35 m: sube escalones de un solo movimiento. Las
 *   rampas de acceso del puente ya no necesitan escalón (pendientes
 *   suaves); el autostep queda para los escalones sueltos del terreno.
 * - Snap-to-ground de `snapSuelo` (0,4 m): mantiene la cápsula pegada
 *   al suelo al bajar pendientes suaves y escalones pequeños, pero solo
 *   cuando el paso parte del suelo y sin superar esa distancia. En el
 *   aire se desactiva: una caída desde altura no se convierte en un
 *   teletransporte vertical al suelo cercano.
 * - Ángulos de pendiente: sube hasta `pendienteSubida` grados (la
 *   orilla del río, 33°, es transitable) y por encima de
 *   `pendienteResbalo` resbala.
 * - Offset de 0,01 m: deja una película entre la cápsula y los
 *   obstáculos para que el controlador no se clave dentro de ellos.
 *
 * --- Gravedad y estados verticales ---
 *
 * Al empezar un paso:
 *
 * - Si el paso anterior terminó apoyado, la velocidad vertical se
 *   mantiene en 0 (el suelo sostiene al personaje) y el snap-to-ground
 *   sigue activo para acompañar el terreno. Si aun así no hay suelo
 *   bajo la cápsula, el personaje queda `en_aire` en ese paso.
 * - Si el paso anterior terminó en el aire, se integra la gravedad
 *   (acotada por la velocidad máxima de caída) y el snap queda
 *   desactivado. El estado pasa a `cayendo` (o sigue `en_aire` si aún
 *   no desciende).
 * - Al tocar suelo viniendo del aire con una velocidad de impacto
 *   suficiente, el estado es `aterrizando` durante ese paso; en el
 *   siguiente, si sigue apoyado, pasa a `apoyado`.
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
 * 3. Por cada paso fijo: `desplazar(delta, paso)` (mide y decide la
 *    nueva posición, sin tocar el cuerpo) y DESPUÉS `mundo.step()`
 *    (aplica la posición pedida y refresca el índice para el paso
 *    siguiente).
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
  /** Estado vertical observable tras el último `desplazar`. */
  readonly estadoVertical: EstadoVertical;
  /** Velocidad vertical actual en m/s (negativa al caer). */
  readonly velocidadVertical: number;
  /**
   * Velocidad de impacto (m/s, positiva) del último aterrizaje; 0 si
   * el último paso no fue un aterrizaje. Es solo información física:
   * todavía no se aplica daño por caída.
   */
  readonly velocidadImpacto: number;
  /**
   * Resuelve un desplazamiento horizontal deseado contra el escenario,
   * integra la gravedad/velocidad vertical del paso y avanza la
   * posición de los pies al resultado (nunca choca: el movimiento se
   * recorta o se convierte en subida/bajada según el terreno).
   *
   * Llamar una vez por paso fijo, ANTES de `mundo.step()`.
   *
   * @param delta Desplazamiento deseado en metros (x/z horizontales;
   *   `y` es un desplazamiento vertical extra y normalmente vale 0,
   *   porque la gravedad ya la integra este controlador).
   * @param paso Segundos del paso fijo (por defecto `CONFIG.bucle.paso`).
   */
  desplazar(delta: Coordenadas, paso?: number): void;
  /**
   * Reubica la cápsula en un punto del mundo (p. ej. al reaparecer tras
   * `Death01`) y reinicia su estado vertical como en la aparición
   * inicial. La posición indicada son los PIES del personaje.
   *
   * @param posicion Nuevas coordenadas de los pies en el mundo.
   */
  reubicar(posicion: Coordenadas): void;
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
  /** Aceleración de la gravedad en m/s² (CONFIG.fisica.gravedad). */
  readonly gravedad?: number;
  /** Velocidad máxima de caída en m/s (CONFIG.fisica.velocidadMaximaCaida). */
  readonly velocidadMaximaCaida?: number;
  /** Impacto mínimo para marcar `aterrizando` (CONFIG.jugador.velocidadAterrizajeMinima). */
  readonly velocidadAterrizajeMinima?: number;
  /**
   * Predicado de zona jugable para la barrera invisible (p. ej.
   * `crearConsultaZonaJugable` con la profundidad máxima del mar). Si el
   * desplazamiento horizontal intentaría salir de la zona, se recorta en
   * el borde; el movimiento vertical y la gravedad siguen igual.
   */
  readonly esZonaJugable?: (x: number, z: number) => boolean;
}

/** Paso máximo de muestreo de la barrera invisible, en m. */
const PASO_MUESTREO_BARRERA = 0.05;

/**
 * Fracción [0, 1] del desplazamiento horizontal que puede recorrerse sin
 * salir de la zona jugable. Si el punto de partida ya está fuera (p. ej.
 * tras una reubicación forzada), se permite el movimiento completo para
 * poder volver; si el destino es alcanzable, devuelve 1 sin recortar.
 */
function fraccionPermitida(
  esZonaJugable: (x: number, z: number) => boolean,
  x: number,
  z: number,
  dx: number,
  dz: number,
): number {
  if (!esZonaJugable(x, z)) {
    return 1;
  }
  const distancia = Math.hypot(dx, dz);
  if (distancia <= 1e-12) {
    return 1;
  }
  const pasos = Math.max(1, Math.ceil(distancia / PASO_MUESTREO_BARRERA));
  let anterior = 0;
  for (let i = 1; i <= pasos; i++) {
    const fraccion = i / pasos;
    if (!esZonaJugable(x + dx * fraccion, z + dz * fraccion)) {
      // Refina el punto exacto de la barrera entre el último punto
      // válido y el primero inválido (el predicado es local al borde).
      let valido = anterior;
      let invalido = fraccion;
      for (let k = 0; k < 12; k++) {
        const medio = (valido + invalido) / 2;
        if (esZonaJugable(x + dx * medio, z + dz * medio)) {
          valido = medio;
        } else {
          invalido = medio;
        }
      }
      return valido;
    }
    anterior = fraccion;
  }
  return 1;
}

/**
 * Crea la cápsula física y el controlador de un personaje.
 *
 * @param mundo Mundo físico ya creado con `crearMundoFisico`.
 * @param posicion Punto de aparición: los PIES del personaje.
 * @param opciones Ajustes que sobrescriben `CONFIG`.
 * @returns Contrato del controlador físico del personaje.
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
  const gravedad = opciones.gravedad ?? CONFIG.fisica.gravedad;
  const velocidadMaximaCaida =
    opciones.velocidadMaximaCaida ?? CONFIG.fisica.velocidadMaximaCaida;
  const velocidadAterrizajeMinima =
    opciones.velocidadAterrizajeMinima ?? CONFIG.jugador.velocidadAterrizajeMinima;
  const gradosASexagesimales = Math.PI / 180;
  const pendienteSubida = (opciones.pendienteSubida ?? CONFIG.jugador.pendienteSubida)
    * gradosASexagesimales;
  const pendienteResbalo = (opciones.pendienteResbalo ?? CONFIG.jugador.pendienteResbalo)
    * gradosASexagesimales;
  const esZonaJugable = opciones.esZonaJugable;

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
  // velocidades ni fuerzas por su cuenta.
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

  // --- 5. Estado: posición de los PIES y estado vertical ---
  // Se lleva aquí (y no en el cuerpo) porque es la referencia que
  // consume el modelo animado: coincide con la base del personaje.
  let x = posicion.x;
  let y = posicion.y;
  let z = posicion.z;
  let enSuelo = false;
  let estadoVertical: EstadoVertical = 'en_aire';
  let velocidadVertical = 0;
  let velocidadImpacto = 0;

  return {
    get posicion(): Coordenadas {
      return { x, y, z };
    },
    get enSuelo(): boolean {
      return enSuelo;
    },
    get estadoVertical(): EstadoVertical {
      return estadoVertical;
    },
    get velocidadVertical(): number {
      return velocidadVertical;
    },
    get velocidadImpacto(): number {
      return velocidadImpacto;
    },
    desplazar(delta: Coordenadas, paso: number = CONFIG.bucle.paso): void {
      if (paso <= 0) {
        return;
      }

      // --- 5.1. Velocidad vertical del paso (gravedad compartida) ---
      // Si el paso anterior terminó apoyado, el suelo sostiene al
      // personaje: no se acumula gravedad. Si está en el aire, se
      // integra la gravedad con tope en la velocidad máxima de caída.
      const estabaEnSuelo = enSuelo;
      let velocidadPaso = velocidadVertical;
      if (estabaEnSuelo && velocidadPaso <= 0) {
        velocidadPaso = 0;
      } else {
        velocidadPaso = integrarVelocidadVertical(
          velocidadVertical,
          gravedad,
          velocidadMaximaCaida,
          paso,
        );
      }

      // --- 5.2. Snap-to-ground seguro ---
      // Solo se pega al suelo si el paso parte del suelo y no se pide
      // subir. En el aire se desactiva: una caída nunca se convierte
      // en un salto instantáneo al suelo.
      const usarSnap = estabaEnSuelo && velocidadPaso <= 0 && delta.y <= 0;
      if (usarSnap) {
        controlador.enableSnapToGround(snapSuelo);
      } else {
        controlador.disableSnapToGround();
      }

      // --- 5.3. Resolver el desplazamiento contra el escenario ---
      // Mide el desplazamiento posible (horizontal pedido + vertical de
      // gravedad) con el filtro de grupos de la cabecera sin tocar aún
      // el cuerpo.
      controlador.computeColliderMovement(
        capsula,
        {
          x: delta.x,
          y: velocidadPaso * paso + delta.y,
          z: delta.z,
        },
        undefined,
        gruposFiltro,
      );
      const movimiento = controlador.computedMovement();
      let movimientoX = movimiento.x;
      let movimientoZ = movimiento.z;

      // --- 5.3b. Barrera invisible de la zona jugable ---
      // El mar no daña, pero no se puede salir de la zona jugable: si el
      // desplazamiento horizontal resolvería en un punto fuera de ella
      // (mar demasiado profundo o sin terreno), se recorta en el borde.
      // Si el choque es oblicuo se prueba mover solo en X o solo en Z
      // para deslizar a lo largo de la barrera sin atravesarla.
      if (esZonaJugable !== undefined && (movimientoX !== 0 || movimientoZ !== 0)) {
        const fraccion = fraccionPermitida(esZonaJugable, x, z, movimientoX, movimientoZ);
        if (fraccion < 1) {
          const fraccionX = fraccionPermitida(esZonaJugable, x, z, movimientoX, 0);
          const fraccionZ = fraccionPermitida(esZonaJugable, x, z, 0, movimientoZ);
          const avanceX = Math.abs(movimientoX * fraccionX);
          const avanceZ = Math.abs(movimientoZ * fraccionZ);
          if (avanceX === 0 && avanceZ === 0) {
            movimientoX *= fraccion;
            movimientoZ *= fraccion;
          } else if (avanceX >= avanceZ) {
            movimientoX *= fraccionX;
            movimientoZ = 0;
          } else {
            movimientoX = 0;
            movimientoZ *= fraccionZ;
          }
        }
      }

      x += movimientoX;
      y += movimiento.y;
      z += movimientoZ;
      enSuelo = controlador.computedGrounded();

      // --- 5.4. Estado vertical observable ---
      const resultado: ResultadoEstadoVertical = resolverEstadoVertical(
        estadoVertical,
        enSuelo,
        velocidadPaso,
        velocidadAterrizajeMinima,
      );
      estadoVertical = resultado.estado;
      velocidadVertical = resultado.velocidadVertical;
      velocidadImpacto = resultado.velocidadImpacto;

      // Pide al cuerpo la posición del CENTRO de la cápsula: la aplica
      // `mundo.step()`, que main.ts llama después del movimiento de este
      // paso.
      cuerpo.setNextKinematicTranslation({ x, y: y + ascensoCentro, z });
    },
    reubicar(posicion: Coordenadas): void {
      // Reinicio equivalente a la aparición inicial: pies en el punto
      // indicado, sin velocidad vertical ni estado de suelo heredado.
      x = posicion.x;
      y = posicion.y;
      z = posicion.z;
      enSuelo = false;
      estadoVertical = 'en_aire';
      velocidadVertical = 0;
      velocidadImpacto = 0;
      const centro = { x, y: y + ascensoCentro, z };
      // Aplica el teletransporte ya y deja la posición siguiente en el
      // mismo punto para el próximo `mundo.step()`.
      cuerpo.setTranslation(centro, true);
      cuerpo.setNextKinematicTranslation(centro);
    },
  };
}
