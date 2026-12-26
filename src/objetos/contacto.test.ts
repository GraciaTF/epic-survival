import { describe, expect, it } from 'vitest';
import {
  contactosNuevos,
  distanciaHorizontal,
  participantesDentroDelRadio,
} from './contacto';
import type { ParticipantePosicion, PuntoXZ } from './contacto';

/*
 * Pruebas de la detección de contactos horizontal (XZ) compartida por
 * `ObjetoUnico` y `Cofre`:
 * - la distancia ignora la altura;
 * - se incluye el borde del radio y se conserva el orden recibido;
 * - un contacto es nuevo solo si el participante no estaba dentro en el
 *   paso anterior (flancos de entrada).
 */

describe('distanciaHorizontal', () => {
  it('mide la distancia euclídea en el plano XZ', () => {
    expect(distanciaHorizontal(0, 0, 3, 4)).toBe(5);
    expect(distanciaHorizontal(2, -1, 2, -1)).toBe(0);
    expect(distanciaHorizontal(-1, 0, 0, 1)).toBeCloseTo(Math.SQRT2, 12);
  });
});

describe('participantesDentroDelRadio', () => {
  const centro: PuntoXZ = { x: 2, z: 3 };
  const participantes: readonly ParticipantePosicion[] = [
    { id: 'lejos', x: 8, z: 3 },
    { id: 'borde', x: 3, z: 3 },
    { id: 'dentro', x: 2.5, z: 3.5 },
    { id: 'justo-fuera', x: 3.001, z: 3 },
  ];

  it('incluye a quien está dentro o justo en el borde del radio', () => {
    expect(participantesDentroDelRadio(centro, participantes, 1)).toEqual([
      { id: 'borde', x: 3, z: 3 },
      { id: 'dentro', x: 2.5, z: 3.5 },
    ]);
  });

  it('conserva el orden de la lista recibida', () => {
    const desordenados: readonly ParticipantePosicion[] = [
      { id: 'tercero', x: 2, z: 3 },
      { id: 'primero', x: 2, z: 3 },
      { id: 'segundo', x: 2, z: 3 },
    ];
    expect(
      participantesDentroDelRadio(centro, desordenados, 1).map((p) => p.id),
    ).toEqual(['tercero', 'primero', 'segundo']);
  });

  it('devuelve una lista vacía si nadie está dentro o el radio es negativo', () => {
    expect(participantesDentroDelRadio(centro, participantes, 0.5)).toEqual([]);
    expect(participantesDentroDelRadio(centro, participantes, -1)).toEqual([]);
  });
});

describe('contactosNuevos', () => {
  it('trata como nuevos a los participantes que no estaban dentro antes', () => {
    const dentro: readonly ParticipantePosicion[] = [
      { id: 'jugador', x: 0, z: 0 },
      { id: 'cpu-1', x: 0, z: 0 },
      { id: 'cpu-2', x: 0, z: 0 },
    ];
    const anteriores = new Set(['jugador', 'cpu-2']);

    expect(contactosNuevos(dentro, anteriores)).toEqual([
      { id: 'cpu-1', x: 0, z: 0 },
    ]);
  });

  it('sin participantes previos todos los de dentro son nuevos', () => {
    const dentro: readonly ParticipantePosicion[] = [
      { id: 'jugador', x: 0, z: 0 },
      { id: 'cpu-1', x: 0, z: 0 },
    ];
    expect(contactosNuevos(dentro, new Set()).map((p) => p.id)).toEqual([
      'jugador',
      'cpu-1',
    ]);
  });

  it('quien permanece dentro no vuelve a generar contacto', () => {
    const dentro: readonly ParticipantePosicion[] = [
      { id: 'jugador', x: 0, z: 0 },
      { id: 'cpu-1', x: 0, z: 0 },
    ];
    expect(contactosNuevos(dentro, new Set(['jugador', 'cpu-1']))).toEqual([]);
  });
});
