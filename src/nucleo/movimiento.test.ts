import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { Coordenadas, ControlPersonaje, EstadoVertical } from '../jugador/control';
import type { Personaje } from '../personajes/personaje';
import { ControladorMovimiento } from './movimiento';
import type { IntencionMovimiento } from './movimiento';

/*
 * Pruebas unitarias del controlador de movimiento con un control físico
 * y un personaje falsos (sin Rapier ni Three.js reales salvo el
 * Object3D de posición). Comprueban que la incorporación de gravedad no
 * altera el movimiento horizontal:
 *
 * - aceleración, frenado y velocidad de sprint actuales;
 * - desplazamiento según la orientación de la cámara y giro;
 * - entrega del desplazamiento horizontal (y = 0) y del paso fijo al
 *   controlador físico;
 * - sincronización del modelo con la posición física, incluida la Y de
 *   una caída, y exposición del estado vertical.
 */

const PASO = CONFIG.bucle.paso;

class ControlFalso implements ControlPersonaje {
  posicion: Coordenadas = { x: 0, y: 0, z: 0 };
  enSuelo = true;
  estadoVertical: EstadoVertical = 'apoyado';
  velocidadVertical = 0;
  velocidadImpacto = 0;
  /** Caída vertical simulada por paso, para probar la sincronización. */
  caidaPorPaso = 0;
  readonly llamadas: Array<{ delta: Coordenadas; paso: number | undefined }> = [];
  readonly reubicaciones: Coordenadas[] = [];

  desplazar(delta: Coordenadas, paso?: number): void {
    this.llamadas.push({ delta, paso });
    this.posicion = {
      x: this.posicion.x + delta.x,
      y: this.posicion.y + delta.y - this.caidaPorPaso,
      z: this.posicion.z + delta.z,
    };
  }

  reubicar(posicion: Coordenadas): void {
    this.reubicaciones.push({ x: posicion.x, y: posicion.y, z: posicion.z });
    this.posicion = { x: posicion.x, y: posicion.y, z: posicion.z };
    this.enSuelo = false;
    this.estadoVertical = 'en_aire';
    this.velocidadVertical = 0;
    this.velocidadImpacto = 0;
  }
}

function crearPersonajeFalso(): { personaje: Personaje; clips: string[] } {
  const clips: string[] = [];
  const personaje = {
    objeto: new THREE.Object3D(),
    reproducir(clip: string): void {
      clips.push(clip);
    },
  } as unknown as Personaje;
  return { personaje, clips };
}

interface IntencionMutable {
  avanzar: number;
  girar: number;
  sprintActivo: boolean;
}

function crearIntencion(parcial: Partial<IntencionMutable> = {}): IntencionMutable {
  return { avanzar: 0, girar: 0, sprintActivo: false, ...parcial };
}

describe('ControladorMovimiento: movimiento horizontal actual', () => {
  it('acelera a 8 m/s² hasta la marcha (2 m/s) y frena a 6 m/s²', () => {
    const control = new ControlFalso();
    const { personaje } = crearPersonajeFalso();
    const intencion = crearIntencion({ avanzar: 1 });
    const movimiento = new ControladorMovimiento(
      personaje,
      intencion as IntencionMovimiento,
      control,
      () => 0,
    );

    // Primer paso: 8 m/s² × 1/60 s = 0,1333 m/s; avance en +Z.
    movimiento.actualizar(PASO);
    expect(movimiento.velocidadActual).toBeCloseTo(8 * PASO, 10);
    expect(control.llamadas[0]?.delta.x).toBeCloseTo(0, 10);
    expect(control.llamadas[0]?.delta.y).toBe(0);
    expect(control.llamadas[0]?.delta.z).toBeCloseTo(8 * PASO * PASO, 10);
    expect(control.llamadas[0]?.paso).toBe(PASO);

    // 0,25 s (15 pasos): alcanza la velocidad de marcha y no la supera.
    for (let i = 1; i < 15; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeCloseTo(2, 10);
    for (let i = 0; i < 10; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeCloseTo(2, 10);

    // Al soltar, frena a 6 m/s²: 2 / 6 = 1/3 s (20 pasos) hasta parar.
    intencion.avanzar = 0;
    movimiento.actualizar(PASO);
    expect(movimiento.velocidadActual).toBeCloseTo(2 - 6 * PASO, 10);
    for (let i = 1; i < 20; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeCloseTo(0, 10);
  });

  it('alcanza la velocidad de sprint (4 m/s) y anima en Sprint_Loop', () => {
    const control = new ControlFalso();
    const { personaje, clips } = crearPersonajeFalso();
    const movimiento = new ControladorMovimiento(
      personaje,
      crearIntencion({ avanzar: 1, sprintActivo: true }) as IntencionMovimiento,
      control,
      () => 0,
    );

    // 4 m/s / 8 m/s² = 0,5 s = 30 pasos.
    for (let i = 0; i < 30; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeCloseTo(4, 10);
    expect(clips.at(-1)).toBe('Sprint_Loop');
  });

  it('desplaza según la orientación de la cámara y gira con la tasa actual', () => {
    const control = new ControlFalso();
    const { personaje } = crearPersonajeFalso();
    const camara = Math.PI / 2;
    const movimiento = new ControladorMovimiento(
      personaje,
      crearIntencion({ avanzar: 1 }) as IntencionMovimiento,
      control,
      () => camara,
    );

    movimiento.actualizar(PASO);
    const delta = control.llamadas[0]?.delta;
    expect(delta?.x ?? 0).toBeGreaterThan(0);
    expect(delta?.z ?? 0).toBeCloseTo(0, 10);
    // El personaje se alinea progresivamente con la cámara a π rad/s.
    expect(movimiento.orientacion).toBeCloseTo(Math.PI * PASO, 10);
    expect(personaje.objeto.rotation.y).toBeCloseTo(Math.PI * PASO, 10);
  });

  it('gira con flechas/stick a π rad/s sin alinearse con la cámara en reposo', () => {
    const control = new ControlFalso();
    const { personaje } = crearPersonajeFalso();
    const intencion = crearIntencion({ girar: 1 });
    const movimiento = new ControladorMovimiento(
      personaje,
      intencion as IntencionMovimiento,
      control,
      () => 0.8,
    );

    movimiento.actualizar(PASO);
    expect(movimiento.orientacion).toBeCloseTo(-Math.PI * PASO, 10);
    for (let i = 1; i < 10; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.orientacion).toBeCloseTo(-10 * Math.PI * PASO, 10);
  });
});

describe('ControladorMovimiento: sincronización con la física vertical', () => {
  it('pasa el paso al control y copia la posición física al modelo al caer', () => {
    const control = new ControlFalso();
    control.posicion = { x: 1.5, y: 4, z: -2 };
    control.enSuelo = false;
    control.estadoVertical = 'cayendo';
    control.velocidadVertical = -3.5;
    control.caidaPorPaso = 0.05;
    const { personaje } = crearPersonajeFalso();
    const movimiento = new ControladorMovimiento(
      personaje,
      crearIntencion() as IntencionMovimiento,
      control,
      () => 0,
    );

    movimiento.actualizar(PASO);

    const llamada = control.llamadas[0];
    expect(llamada?.delta).toEqual({ x: 0, y: 0, z: 0 });
    expect(llamada?.paso).toBe(PASO);

    // El modelo acompaña a la cápsula también en vertical.
    expect(personaje.objeto.position.x).toBeCloseTo(1.5, 10);
    expect(personaje.objeto.position.y).toBeCloseTo(3.95, 10);
    expect(personaje.objeto.position.z).toBeCloseTo(-2, 10);

    // El estado vertical del control queda accesible desde el movimiento.
    expect(movimiento.estadoVertical).toBe('cayendo');
    expect(movimiento.enSuelo).toBe(false);
    expect(movimiento.velocidadVertical).toBe(-3.5);
  });
});

describe('ControladorMovimiento: bloqueo por muerte y reubicación', () => {
  it('detener pone la velocidad a 0 y actualizarBloqueado ignora la entrada sin animar', () => {
    const control = new ControlFalso();
    control.posicion = { x: 2, y: 0, z: -3 };
    const { personaje, clips } = crearPersonajeFalso();
    const intencion = crearIntencion({ avanzar: 1, girar: 1, sprintActivo: true });
    const movimiento = new ControladorMovimiento(
      personaje,
      intencion as IntencionMovimiento,
      control,
      () => 0.9,
    );

    // Con control activo acelera y gira.
    for (let i = 0; i < 10; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeGreaterThan(0);
    const yawAntes = movimiento.orientacion;
    const clipsAntes = clips.length;

    movimiento.detener();
    expect(movimiento.velocidadActual).toBe(0);

    const posicionAntes = { ...control.posicion };
    control.llamadas.length = 0;

    // Bloqueado: sin entrada, sin giro, sin desplazamiento horizontal y
    // sin tocar la animación (se conserva Death01).
    movimiento.actualizarBloqueado(PASO);

    expect(movimiento.velocidadActual).toBe(0);
    expect(movimiento.orientacion).toBe(yawAntes);
    expect(control.llamadas).toHaveLength(1);
    expect(control.llamadas[0]?.delta).toEqual({ x: 0, y: 0, z: 0 });
    expect(control.llamadas[0]?.paso).toBe(PASO);
    expect(control.posicion).toEqual(posicionAntes);
    expect(personaje.objeto.position.x).toBeCloseTo(posicionAntes.x, 10);
    expect(personaje.objeto.position.y).toBeCloseTo(posicionAntes.y, 10);
    expect(personaje.objeto.position.z).toBeCloseTo(posicionAntes.z, 10);
    expect(clips).toHaveLength(clipsAntes);
  });

  it('reubicar lleva cápsula y modelo al punto dado, reinicia la velocidad y no anima', () => {
    const control = new ControlFalso();
    const { personaje, clips } = crearPersonajeFalso();
    const intencion = crearIntencion({ avanzar: 1 });
    const movimiento = new ControladorMovimiento(
      personaje,
      intencion as IntencionMovimiento,
      control,
      () => 0,
    );

    for (let i = 0; i < 5; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeGreaterThan(0);
    const clipsAntes = clips.length;

    movimiento.reubicar({ x: 4, y: 1.2, z: -5 });

    expect(movimiento.velocidadActual).toBe(0);
    expect(control.reubicaciones).toEqual([{ x: 4, y: 1.2, z: -5 }]);
    expect(control.posicion).toEqual({ x: 4, y: 1.2, z: -5 });
    expect(control.enSuelo).toBe(false);
    expect(control.estadoVertical).toBe('en_aire');
    expect(control.velocidadVertical).toBe(0);
    expect(control.velocidadImpacto).toBe(0);
    expect(personaje.objeto.position.x).toBeCloseTo(4, 10);
    expect(personaje.objeto.position.y).toBeCloseTo(1.2, 10);
    expect(personaje.objeto.position.z).toBeCloseTo(-5, 10);
    // Reubicar no decide la animación: la elige el siguiente paso activo.
    expect(clips).toHaveLength(clipsAntes);

    // El siguiente paso activo ya parte de la nueva posición.
    movimiento.actualizar(PASO);
    const ultimoDelta = control.llamadas.at(-1)?.delta;
    expect(ultimoDelta?.z ?? 0).toBeGreaterThan(0);
    expect(control.posicion.z).toBeGreaterThan(-5);
  });
});

describe('ControladorMovimiento: reinicio para una partida nueva', () => {
  it('detiene la velocidad, fija la orientación inicial y recoloca pies y modelo sin animar', () => {
    const control = new ControlFalso();
    const { personaje, clips } = crearPersonajeFalso();
    const intencion = crearIntencion({ avanzar: 1 });
    let orientacionCamara = 0.9;
    const movimiento = new ControladorMovimiento(
      personaje,
      intencion as IntencionMovimiento,
      control,
      () => orientacionCamara,
    );

    // Juega: acelera y se alinea con la cámara.
    for (let i = 0; i < 30; i++) {
      movimiento.actualizar(PASO);
    }
    expect(movimiento.velocidadActual).toBeGreaterThan(0);
    expect(movimiento.orientacion).toBeCloseTo(0.9, 6);
    const clipsAntes = clips.length;

    const aparicion = { x: -3, y: 0.5, z: 2 };
    movimiento.reiniciar(aparicion, 0.7);

    expect(movimiento.velocidadActual).toBe(0);
    expect(movimiento.orientacion).toBeCloseTo(0.7, 12);
    expect(personaje.objeto.rotation.y).toBeCloseTo(0.7, 12);
    expect(control.posicion).toEqual(aparicion);
    expect(control.reubicaciones.at(-1)).toEqual(aparicion);
    expect(personaje.objeto.position.x).toBeCloseTo(aparicion.x, 10);
    expect(personaje.objeto.position.y).toBeCloseTo(aparicion.y, 10);
    expect(personaje.objeto.position.z).toBeCloseTo(aparicion.z, 10);
    expect(control.enSuelo).toBe(false);
    expect(control.estadoVertical).toBe('en_aire');
    expect(control.velocidadVertical).toBe(0);
    expect(control.velocidadImpacto).toBe(0);
    // El reinicio no elige animación: la decide el siguiente paso activo.
    expect(clips).toHaveLength(clipsAntes);

    // Sin orientación explícita vuelve a 0 y, con la cámara en 0, el
    // siguiente paso acelera hacia +Z desde la nueva posición.
    orientacionCamara = 0;
    movimiento.reiniciar(aparicion);
    expect(movimiento.orientacion).toBe(0);
    expect(personaje.objeto.rotation.y).toBe(0);
    const llamadasAntes = control.llamadas.length;
    movimiento.actualizar(PASO);
    const delta = control.llamadas[llamadasAntes]?.delta;
    expect(delta?.x).toBeCloseTo(0, 10);
    expect(delta?.z ?? 0).toBeGreaterThan(0);
    expect(control.posicion.z).toBeGreaterThan(aparicion.z);
  });
});
