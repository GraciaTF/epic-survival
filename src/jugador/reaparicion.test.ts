import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { ControladorMovimiento } from '../nucleo/movimiento';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import { CicloVida } from '../personajes/cicloVida';
import type { Personaje } from '../personajes/personaje';
import type { NombreClip } from '../pruebas/carga';
import { crearControladorPersonaje } from './control';

/*
 * Pruebas de reaparición del JUGADOR con Rapier real:
 *
 * - muere lejos de su aparición y, al terminar Death01, la cápsula
 *   física, el modelo y el estado de los pies vuelven exactamente a las
 *   coordenadas iniciales;
 * - se reinician la velocidad horizontal, la velocidad vertical y el
 *   estado vertical, sin conservar inercia ni seguir cayendo desde el
 *   punto de muerte;
 * - morir en el aire no deja una velocidad de caída heredada al
 *   reaparecer.
 */

const PASO = CONFIG.bucle.paso;
const APARICION = { x: -4, y: 0, z: 2 };

class PersonajeFalso {
  readonly objeto = new THREE.Object3D();
  readonly clips: NombreClip[] = [];
  private readonly oyentes: Array<(clip: NombreClip) => void> = [];

  reproducir(clip: NombreClip): void {
    this.clips.push(clip);
  }

  alTerminarClip(oyente: (clip: NombreClip) => void): () => void {
    this.oyentes.push(oyente);
    return () => {
      const indice = this.oyentes.indexOf(oyente);
      if (indice !== -1) {
        this.oyentes.splice(indice, 1);
      }
    };
  }

  /** Simula el evento `finished` del AnimationMixer. */
  terminarClip(clip: NombreClip): void {
    for (const oyente of [...this.oyentes]) {
      oyente(clip);
    }
  }

  contar(clip: NombreClip): number {
    return this.clips.filter((nombre) => nombre === clip).length;
  }
}

function crearMundo(
  centroSuelo: { x: number; y: number; z: number },
  semiextensiones: { x: number; y: number; z: number },
): { mundo: RAPIER.World; suelo: RAPIER.RigidBody } {
  const mundo = new RAPIER.World({ x: 0, y: CONFIG.fisica.gravedad, z: 0 });
  const suelo = mundo.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(centroSuelo.x, centroSuelo.y, centroSuelo.z),
  );
  mundo.createCollider(
    RAPIER.ColliderDesc.cuboid(
      semiextensiones.x,
      semiextensiones.y,
      semiextensiones.z,
    ),
    suelo,
  );
  mundo.step();
  return { mundo, suelo };
}

function crearJugador(mundo: RAPIER.World) {
  const control = crearControladorPersonaje(mundo, APARICION);
  mundo.step();

  const personaje = new PersonajeFalso();
  const inicial = control.posicion;
  personaje.objeto.position.set(inicial.x, inicial.y, inicial.z);

  const intencion = { avanzar: 0, girar: 0, sprintActivo: false };
  const movimiento = new ControladorMovimiento(
    personaje as unknown as Personaje,
    intencion as IntencionMovimiento,
    control,
    () => 0,
  );
  const ciclo = new CicloVida({
    aparicion: APARICION,
    alIniciarMuerte: () => {
      movimiento.detener();
      personaje.reproducir('Death01');
    },
    reubicar: (posicion) => {
      movimiento.reubicar(posicion);
    },
  });
  personaje.alTerminarClip((clip) => ciclo.notificarClipTerminado(clip));

  /** Un paso fijo con el mismo orden que main.ts (antes de mundo.step). */
  const paso = (): void => {
    const finDeMuerte = ciclo.actualizar();
    if (ciclo.bloqueado) {
      movimiento.actualizarBloqueado(PASO);
    } else if (!finDeMuerte) {
      movimiento.actualizar(PASO);
    }
    mundo.timestep = PASO;
    mundo.step();
  };

  return { control, personaje, intencion, movimiento, ciclo, paso };
}

function cuerposNoSuelo(mundo: RAPIER.World, suelo: RAPIER.RigidBody): RAPIER.RigidBody[] {
  const cuerpos: RAPIER.RigidBody[] = [];
  mundo.forEachRigidBody((cuerpo) => {
    if (cuerpo.handle !== suelo.handle) {
      cuerpos.push(cuerpo);
    }
  });
  return cuerpos;
}

beforeAll(async () => {
  await RAPIER.init();
});

describe('Reaparición del jugador con Rapier real', () => {
  it('muere lejos de su aparición y vuelve exactamente a las coordenadas iniciales', () => {
    const { mundo, suelo } = crearMundo({ x: 0, y: -0.5, z: 0 }, { x: 100, y: 0.5, z: 100 });
    const j = crearJugador(mundo);

    // Camina lejos de su aparición (el eje +Z es el avance con yaw 0).
    j.intencion.avanzar = 1;
    for (let i = 0; i < 120; i++) {
      j.paso();
    }
    const posicionMuerte = { ...j.control.posicion };
    expect(Math.hypot(posicionMuerte.x - APARICION.x, posicionMuerte.z - APARICION.z)).toBeGreaterThan(2);
    expect(j.movimiento.velocidadActual).toBeGreaterThan(1.9);

    // Pierde una vida: Death01 y movimiento bloqueado, sin inercia.
    expect(j.ciclo.iniciarMuerte(false)).toBe(true);
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.personaje.contar('Death01')).toBe(1);
    expect(j.movimiento.velocidadActual).toBe(0);

    // Aunque la intención siga en avanzar, durante Death01 no se mueve.
    for (let i = 0; i < 30; i++) {
      j.paso();
    }
    expect(j.control.posicion.x).toBeCloseTo(posicionMuerte.x, 8);
    expect(j.control.posicion.z).toBeCloseTo(posicionMuerte.z, 8);
    expect(j.ciclo.estado).toBe('muriendo');

    // Fin de Death01: el siguiente paso aplica la reaparición exacta.
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.control.posicion).toEqual(APARICION);
    expect(j.movimiento.velocidadActual).toBe(0);
    expect(j.control.enSuelo).toBe(false);
    expect(j.control.estadoVertical).toBe('en_aire');
    expect(j.control.velocidadVertical).toBe(0);
    expect(j.control.velocidadImpacto).toBe(0);
    expect(j.personaje.objeto.position.x).toBe(APARICION.x);
    expect(j.personaje.objeto.position.y).toBe(APARICION.y);
    expect(j.personaje.objeto.position.z).toBe(APARICION.z);

    // La cápsula física está en el centro correspondiente a los pies en
    // la aparición, sincronizada con el modelo.
    const cuerpos = cuerposNoSuelo(mundo, suelo);
    expect(cuerpos).toHaveLength(1);
    const centro = cuerpos[0]?.translation();
    expect(centro?.x).toBeCloseTo(APARICION.x, 6);
    expect(centro?.y).toBeCloseTo(APARICION.y + CONFIG.jugador.alto / 2, 6);
    expect(centro?.z).toBeCloseTo(APARICION.z, 6);

    // Sin inercia horizontal: al soltar el avance no se desplaza; la
    // física lo asienta sobre el terreno (offset del controlador) y
    // queda apoyado, sin seguir cayendo ni derivar por inercia.
    j.intencion.avanzar = 0;
    for (let i = 0; i < 10; i++) {
      j.paso();
    }
    expect(Math.abs(j.control.posicion.x - APARICION.x)).toBeLessThan(0.01);
    expect(Math.abs(j.control.posicion.y - APARICION.y)).toBeLessThan(0.02);
    expect(Math.abs(j.control.posicion.z - APARICION.z)).toBeLessThan(0.01);
    expect(j.control.enSuelo).toBe(true);
    expect(j.control.estadoVertical).toBe('apoyado');
    expect(j.control.velocidadVertical).toBe(0);
    expect(j.personaje.objeto.position.x).toBeCloseTo(j.control.posicion.x, 10);
    expect(j.personaje.objeto.position.y).toBeCloseTo(j.control.posicion.y, 10);
    expect(j.personaje.objeto.position.z).toBeCloseTo(j.control.posicion.z, 10);
    expect(j.personaje.contar('Death01')).toBe(1);
  });

  it('al morir en el aire reinicia la caída y reaparece en la aparición', () => {
    // Plataforma solo alrededor de la aparición: al caminar hacia +Z se
    // sale del borde y el personaje empieza a caer antes de morir.
    const { mundo, suelo } = crearMundo(
      { x: APARICION.x, y: -0.5, z: APARICION.z },
      { x: 2, y: 0.5, z: 4 },
    );
    const j = crearJugador(mundo);

    j.intencion.avanzar = 1;
    for (let i = 0; i < 150; i++) {
      j.paso();
    }
    const posicionMuerte = { ...j.control.posicion };
    expect(Math.hypot(posicionMuerte.x - APARICION.x, posicionMuerte.z - APARICION.z)).toBeGreaterThan(4);
    expect(j.control.estadoVertical).toBe('cayendo');
    expect(j.control.velocidadVertical).toBeLessThan(-1);
    expect(j.control.posicion.y).toBeLessThan(-0.1);

    // Muere mientras cae; durante Death01 la física vertical sigue su
    // curso (no se cambia la animación ni el ciclo de muerte).
    expect(j.ciclo.iniciarMuerte(false)).toBe(true);
    for (let i = 0; i < 15; i++) {
      j.paso();
    }
    expect(j.control.posicion.x).toBeCloseTo(posicionMuerte.x, 8);
    expect(j.control.posicion.z).toBeCloseTo(posicionMuerte.z, 8);
    expect(j.control.posicion.y).toBeLessThan(posicionMuerte.y);

    // Fin de Death01: reaparece en la aparición con el estado vertical
    // reiniciado, sin heredar la velocidad de caída.
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.control.posicion).toEqual(APARICION);
    expect(j.movimiento.velocidadActual).toBe(0);
    expect(j.control.enSuelo).toBe(false);
    expect(j.control.estadoVertical).toBe('en_aire');
    expect(j.control.velocidadVertical).toBe(0);
    expect(j.control.velocidadImpacto).toBe(0);
    expect(j.personaje.objeto.position.x).toBe(APARICION.x);
    expect(j.personaje.objeto.position.y).toBe(APARICION.y);
    expect(j.personaje.objeto.position.z).toBe(APARICION.z);

    const cuerpos = cuerposNoSuelo(mundo, suelo);
    expect(cuerpos).toHaveLength(1);
    const centro = cuerpos[0]?.translation();
    expect(centro?.x).toBeCloseTo(APARICION.x, 6);
    expect(centro?.y).toBeCloseTo(APARICION.y + CONFIG.jugador.alto / 2, 6);
    expect(centro?.z).toBeCloseTo(APARICION.z, 6);

    // Vuelve a apoyarse en la plataforma de la aparición, sin seguir
    // cayendo con la velocidad que llevaba al morir.
    j.intencion.avanzar = 0;
    for (let i = 0; i < 30; i++) {
      j.paso();
    }
    expect(Math.abs(j.control.posicion.x - APARICION.x)).toBeLessThan(0.01);
    expect(Math.abs(j.control.posicion.y - APARICION.y)).toBeLessThan(0.02);
    expect(Math.abs(j.control.posicion.z - APARICION.z)).toBeLessThan(0.01);
    expect(j.control.enSuelo).toBe(true);
    expect(j.control.estadoVertical).toBe('apoyado');
    expect(j.control.velocidadVertical).toBe(0);
  });
});
