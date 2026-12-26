import { describe, expect, it } from 'vitest';
import {
  damnificadosTsunami,
  diferenciaAngular,
  estaEnZonaTsunami,
  fraccionAngularSector,
  sortearZonaTsunami,
} from './tsunami';
import type { ZonaTsunami } from './tsunami';
import type { IslaPeligro, ParticipantePeligro } from './tipos';

/*
 * Pruebas de la lógica pura del tsunami (docs/diseno.md §3.5):
 *
 * - la zona afectada es un sector circular alrededor del centro de la
 *   isla con radio de tierra + margen exterior y apertura π/2 (un cuarto
 *   de la isla);
 * - la dirección del sector se sortea uniformemente en [0, 2π);
 * - un participante cae dentro si su posición horizontal está en el
 *   radio y dentro de la apertura angular (con los bordes incluidos),
 *   sin importar su altura;
 * - las opciones geométricas inválidas se rechazan.
 */

const ISLA: IslaPeligro = { centro: { x: 2, z: 3 }, radio: 50 };

function crearZona(parcial: Partial<ZonaTsunami> = {}): ZonaTsunami {
  return {
    centro: { x: 0, z: 0 },
    radio: 10,
    anguloCentro: 0,
    apertura: Math.PI / 2,
    ...parcial,
  };
}

function participante(
  id: string,
  x: number,
  z: number,
  y = 0,
): ParticipantePeligro {
  return { id, x, y, z };
}

describe('diferenciaAngular', () => {
  it('devuelve la distancia angular mínima en [0, π]', () => {
    expect(diferenciaAngular(0, 0)).toBe(0);
    expect(diferenciaAngular(0.5, 0.5)).toBe(0);
    expect(diferenciaAngular(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 10);
    expect(diferenciaAngular(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2, 10);
    expect(diferenciaAngular(0, Math.PI)).toBeCloseTo(Math.PI, 10);
    expect(diferenciaAngular(Math.PI, 0)).toBeCloseTo(Math.PI, 10);
    expect(diferenciaAngular(0, -Math.PI)).toBeCloseTo(Math.PI, 10);
  });

  it('cruza el corte de 2π y de ±π sin superar π', () => {
    expect(diferenciaAngular(0, Math.PI * 2)).toBeCloseTo(0, 10);
    expect(diferenciaAngular(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2, 10);
    expect(diferenciaAngular(Math.PI * 2 - 0.1, 0.1)).toBeCloseTo(0.2, 10);
    expect(diferenciaAngular((Math.PI * 3) / 2, -Math.PI / 2)).toBeCloseTo(0, 10);
    expect(diferenciaAngular(-0.1, 0.1)).toBeCloseTo(0.2, 10);
    expect(diferenciaAngular(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 10);
  });
});

describe('sortearZonaTsunami', () => {
  it('usa radio de isla + margen y apertura π/2 por defecto', () => {
    const zona = sortearZonaTsunami(ISLA, { aleatorio: () => 0.25 });
    expect(zona.radio).toBe(52);
    expect(zona.apertura).toBeCloseTo(Math.PI / 2, 12);
    expect(zona.anguloCentro).toBeCloseTo(Math.PI / 2, 12);
    expect(zona.centro).toEqual({ x: 2, z: 3 });
    // El centro es una copia: no comparte referencia con la isla.
    expect(zona.centro).not.toBe(ISLA.centro);
    expect(fraccionAngularSector(zona)).toBeCloseTo(0.25, 12);
  });

  it('copia el centro de la isla y sortea la dirección uniformemente', () => {
    const centro = { x: 2, z: 3 };
    const isla = { centro, radio: 50 };
    const zona = sortearZonaTsunami(isla, { aleatorio: () => 0 });
    expect(zona.anguloCentro).toBe(0);
    centro.x = 99;
    centro.z = -99;
    expect(zona.centro).toEqual({ x: 2, z: 3 });

    expect(sortearZonaTsunami(ISLA, { aleatorio: () => 0.5 }).anguloCentro).toBeCloseTo(
      Math.PI,
      12,
    );
    expect(sortearZonaTsunami(ISLA, { aleatorio: () => 0.75 }).anguloCentro).toBeCloseTo(
      (Math.PI * 3) / 2,
      12,
    );
    // Un generador que devuelva 1 se normaliza a 2π (equivale a 0).
    expect(sortearZonaTsunami(ISLA, { aleatorio: () => 1 }).anguloCentro).toBeCloseTo(
      Math.PI * 2,
      12,
    );
  });

  it('consume exactamente un valor del generador', () => {
    let llamadas = 0;
    sortearZonaTsunami(ISLA, {
      aleatorio: () => {
        llamadas++;
        return 0.3;
      },
    });
    expect(llamadas).toBe(1);
  });

  it('acepta apertura y margen personalizados', () => {
    const zona = sortearZonaTsunami(ISLA, {
      anguloSector: Math.PI,
      margenRadio: 0,
      aleatorio: () => 0.125,
    });
    expect(zona.radio).toBe(50);
    expect(zona.apertura).toBeCloseTo(Math.PI, 12);
    expect(zona.anguloCentro).toBeCloseTo(Math.PI / 4, 12);
    expect(fraccionAngularSector(zona)).toBeCloseTo(0.5, 12);

    const ancha = sortearZonaTsunami(ISLA, {
      anguloSector: Math.PI * 2,
      margenRadio: 5.5,
      aleatorio: () => 0,
    });
    expect(ancha.radio).toBe(55.5);
    expect(ancha.apertura).toBeCloseTo(Math.PI * 2, 12);
    expect(fraccionAngularSector(ancha)).toBeCloseTo(1, 12);
  });

  it('rechaza radio, centro, apertura y margen inválidos', () => {
    expect(() =>
      sortearZonaTsunami({ centro: { x: 0, z: 0 }, radio: 0 }),
    ).toThrow(/radio de la isla/);
    expect(() =>
      sortearZonaTsunami({ centro: { x: 0, z: 0 }, radio: -5 }),
    ).toThrow(/radio de la isla/);
    expect(() =>
      sortearZonaTsunami({ centro: { x: 0, z: 0 }, radio: Number.NaN }),
    ).toThrow(/radio de la isla/);
    expect(() =>
      sortearZonaTsunami({ centro: { x: 0, z: 0 }, radio: Number.POSITIVE_INFINITY }),
    ).toThrow(/radio de la isla/);

    expect(() =>
      sortearZonaTsunami({ centro: { x: Number.NaN, z: 0 }, radio: 10 }),
    ).toThrow(/centro de la isla/);
    expect(() =>
      sortearZonaTsunami({
        centro: { x: 0, z: Number.NEGATIVE_INFINITY },
        radio: 10,
      }),
    ).toThrow(/centro de la isla/);

    expect(() =>
      sortearZonaTsunami(ISLA, { anguloSector: 0 }),
    ).toThrow(/anguloSector/);
    expect(() =>
      sortearZonaTsunami(ISLA, { anguloSector: -1 }),
    ).toThrow(/anguloSector/);
    expect(() =>
      sortearZonaTsunami(ISLA, { anguloSector: Math.PI * 2 + 0.01 }),
    ).toThrow(/anguloSector/);
    expect(() =>
      sortearZonaTsunami(ISLA, { anguloSector: Number.NaN }),
    ).toThrow(/anguloSector/);

    expect(() =>
      sortearZonaTsunami(ISLA, { margenRadio: -1 }),
    ).toThrow(/margenRadio/);
    expect(() =>
      sortearZonaTsunami(ISLA, { margenRadio: Number.NaN }),
    ).toThrow(/margenRadio/);
    expect(() =>
      sortearZonaTsunami(ISLA, { margenRadio: Number.POSITIVE_INFINITY }),
    ).toThrow(/margenRadio/);
  });
});

describe('fraccionAngularSector', () => {
  it('π/2 es un cuarto de la isla y 2π la isla completa', () => {
    expect(fraccionAngularSector(crearZona({ apertura: Math.PI / 2 }))).toBeCloseTo(
      0.25,
      12,
    );
    expect(fraccionAngularSector(crearZona({ apertura: Math.PI }))).toBeCloseTo(0.5, 12);
    expect(fraccionAngularSector(crearZona({ apertura: Math.PI * 2 }))).toBeCloseTo(
      1,
      12,
    );
  });
});

describe('estaEnZonaTsunami', () => {
  const zona = crearZona();

  it('incluye el centro y los puntos dentro del radio y del sector', () => {
    expect(estaEnZonaTsunami(0, 0, zona)).toBe(true);
    expect(estaEnZonaTsunami(5, 0, zona)).toBe(true);
    expect(estaEnZonaTsunami(0.001, 0.001, zona)).toBe(true);
    expect(estaEnZonaTsunami(-5, 0, crearZona({ anguloCentro: Math.PI }))).toBe(true);
  });

  it('incluye los bordes del sector y del radio', () => {
    const diagonal = 10 * Math.cos(Math.PI / 4);
    expect(estaEnZonaTsunami(diagonal, diagonal, zona)).toBe(true);
    expect(estaEnZonaTsunami(diagonal, -diagonal, zona)).toBe(true);
    expect(estaEnZonaTsunami(10, 0, zona)).toBe(true);
    expect(estaEnZonaTsunami(0, 10, crearZona({ anguloCentro: Math.PI / 2 }))).toBe(true);
  });

  it('excluye puntos fuera del radio o de la apertura', () => {
    expect(estaEnZonaTsunami(10.0001, 0, zona)).toBe(false);
    expect(estaEnZonaTsunami(0, -5, zona)).toBe(false);
    expect(estaEnZonaTsunami(0, 5, zona)).toBe(false);
    expect(estaEnZonaTsunami(-5, 0, zona)).toBe(false);
    expect(estaEnZonaTsunami(5, -5.1, zona)).toBe(false);
    expect(estaEnZonaTsunami(5, 5.1, zona)).toBe(false);
    // Aunque esté en el radio, fuera del sector angular no cae dentro.
    expect(estaEnZonaTsunami(-9, 0, zona)).toBe(false);
  });

  it('con apertura 2π cubre todo el círculo pero no más allá del radio', () => {
    const completa = crearZona({ apertura: Math.PI * 2 });
    expect(estaEnZonaTsunami(5, 0, completa)).toBe(true);
    expect(estaEnZonaTsunami(0, 5, completa)).toBe(true);
    expect(estaEnZonaTsunami(-5, 0, completa)).toBe(true);
    expect(estaEnZonaTsunami(0, -5, completa)).toBe(true);
    expect(estaEnZonaTsunami(0, 10, completa)).toBe(true);
    expect(estaEnZonaTsunami(0, 10.01, completa)).toBe(false);
  });

  it('funciona al cruzar el corte de 2π y el de ±π', () => {
    const zonaCorte = crearZona({
      radio: 20,
      anguloCentro: -0.1,
      apertura: Math.PI / 2,
    });
    expect(estaEnZonaTsunami(5 * Math.cos(0.1), 5 * Math.sin(0.1), zonaCorte)).toBe(
      true,
    );
    expect(estaEnZonaTsunami(5 * Math.cos(-1.2), 5 * Math.sin(-1.2), zonaCorte)).toBe(
      false,
    );

    const zonaCortePositivo = crearZona({
      radio: 20,
      anguloCentro: Math.PI * 2 - 0.1,
      apertura: Math.PI / 2,
    });
    expect(
      estaEnZonaTsunami(
        5 * Math.cos(0.1),
        5 * Math.sin(0.1),
        zonaCortePositivo,
      ),
    ).toBe(true);

    // Sector centrado en π: incluye puntos justo por encima y por debajo
    // del eje −X (cruce del corte ±π).
    const zonaPi = crearZona({ radio: 20, anguloCentro: Math.PI, apertura: 0.4 });
    expect(estaEnZonaTsunami(-5, 0.5, zonaPi)).toBe(true);
    expect(estaEnZonaTsunami(-5, -0.5, zonaPi)).toBe(true);
    expect(estaEnZonaTsunami(-5, 2, zonaPi)).toBe(false);
  });

  it('reconoce un punto dentro aunque el ángulo sea menor que la apertura', () => {
    const estrecha = crearZona({ radio: 20, anguloCentro: 0, apertura: 0.2 });
    expect(estaEnZonaTsunami(5 * Math.cos(0.05), 5 * Math.sin(0.05), estrecha)).toBe(
      true,
    );
    expect(estaEnZonaTsunami(5 * Math.cos(0.15), 5 * Math.sin(0.15), estrecha)).toBe(
      false,
    );
  });
});

describe('damnificadosTsunami', () => {
  it('devuelve los participantes dentro de la zona en su orden, ignorando la altura', () => {
    const zona = crearZona();
    const p1 = participante('p1', 0, 0, 5);
    const p2 = participante('p2', -5, 0, 0);
    const p3 = participante('p3', 5, 5, -3);
    const fueraRadio = participante('fuera-radio', 11, 0, 0);
    const participantes = [p1, p2, p3, fueraRadio];

    const damnificados = damnificadosTsunami(zona, participantes);
    expect(damnificados).toEqual([p1, p3]);
    expect(damnificados[0]).toBe(p1);
    expect(damnificados[1]).toBe(p3);
    // No se muta la lista recibida.
    expect(participantes).toHaveLength(4);
  });

  it('devuelve una lista vacía si nadie está dentro o no hay participantes', () => {
    const zona = crearZona();
    expect(damnificadosTsunami(zona, [])).toEqual([]);
    expect(
      damnificadosTsunami(zona, [participante('fuera', -5, 0)]),
    ).toEqual([]);
  });
});
