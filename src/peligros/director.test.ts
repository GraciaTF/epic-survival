import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { indiceAleatorio, normalizarAleatorio } from './aleatorio';
import {
  DirectorPeligros,
  duracionAvisoPeligro,
  elegirTipoPeligro,
  horquillaIntervaloPeligro,
  sortearIntervaloPeligro,
} from './director';
import type { EventoDirector } from './director';
import type { TipoPeligro } from './tipos';

/*
 * Pruebas de la lógica pura del director de peligros (docs/diseno.md §3.5):
 *
 * - los tres tipos del mínimo jugable (terremoto, tsunami y serpiente) se
 *   eligen con la misma probabilidad (franjas iguales de [0, 1)) y se
 *   permite que un mismo peligro se repita;
 * - el aviso previo de la primera aparición dura 4 s y decrece 0,5 s por
 *   aparición hasta el mínimo de 0,5 s;
 * - las esperas van de 14–18 s a 12–16, 10–14, 8–12… y hasta el suelo 2–5 s;
 * - el director emite `aviso` al empezar el aviso e `impacto` al terminar,
 *   con el índice de aparición correcto, y `reiniciar()` lo devuelve al
 *   comienzo de una partida nueva;
 * - las opciones inválidas y los pasos inválidos se rechazan.
 */

interface Guion {
  readonly aleatorio: () => number;
  readonly consumidos: () => number;
}

/** Generador determinista que entrega los valores dados en orden. */
function crearGuion(valores: readonly number[]): Guion {
  let siguiente = 0;
  return {
    aleatorio: (): number => {
      if (siguiente >= valores.length) {
        throw new Error('El guion aleatorio se ha quedado sin valores.');
      }
      const valor = valores[siguiente];
      siguiente++;
      return valor ?? 0;
    },
    consumidos: () => siguiente,
  };
}

/** Avanza hasta el siguiente evento pasando primero por la mitad de la espera. */
function esperarEvento(director: DirectorPeligros): readonly EventoDirector[] {
  const restante = director.restante;
  expect(restante).toBeGreaterThan(0);
  const mitad = restante / 2;
  expect(director.actualizar(mitad)).toEqual([]);
  return director.actualizar(director.restante);
}

describe('utilidades de azar', () => {
  it('normaliza a [0, 1] y rechaza valores no finitos', () => {
    expect(normalizarAleatorio(() => -3)).toBe(0);
    expect(normalizarAleatorio(() => 0.42)).toBe(0.42);
    expect(normalizarAleatorio(() => 5)).toBe(1);
    expect(() => normalizarAleatorio(() => Number.NaN)).toThrow(/no finito/);
    expect(() => normalizarAleatorio(() => Number.POSITIVE_INFINITY)).toThrow(/no finito/);
  });

  it('elige un índice entero uniforme en [0, longitud)', () => {
    expect(indiceAleatorio(() => 0, 3)).toBe(0);
    expect(indiceAleatorio(() => 0.34, 3)).toBe(1);
    expect(indiceAleatorio(() => 0.66, 3)).toBe(1);
    expect(indiceAleatorio(() => 0.67, 3)).toBe(2);
    // Un generador que devuelva 1 no se sale del rango.
    expect(indiceAleatorio(() => 1, 3)).toBe(2);
    expect(indiceAleatorio(() => 0.999, 1)).toBe(0);

    expect(() => indiceAleatorio(() => 0.5, 0)).toThrow(/entero positivo/);
    expect(() => indiceAleatorio(() => 0.5, 2.5)).toThrow(/entero positivo/);
    expect(() => indiceAleatorio(() => Number.NaN, 3)).toThrow(/no finito/);
  });
});

describe('elegirTipoPeligro', () => {
  it('reparte [0, 1) en tres franjas iguales para los tres peligros', () => {
    expect(elegirTipoPeligro(() => 0)).toBe('terremoto');
    expect(elegirTipoPeligro(() => 0.332)).toBe('terremoto');
    expect(elegirTipoPeligro(() => 1 / 3)).toBe('tsunami');
    expect(elegirTipoPeligro(() => 0.665)).toBe('tsunami');
    expect(elegirTipoPeligro(() => 2 / 3)).toBe('serpiente');
    expect(elegirTipoPeligro(() => 0.999)).toBe('serpiente');
    // 1 se normaliza al último índice, no queda fuera de rango.
    expect(elegirTipoPeligro(() => 1)).toBe('serpiente');
  });

  it('es equiprobable en un barrido uniforme de [0, 1)', () => {
    const recuento: Record<TipoPeligro, number> = {
      terremoto: 0,
      tsunami: 0,
      serpiente: 0,
    };
    const muestras = 300;
    for (let i = 0; i < muestras; i++) {
      const r = (i + 0.5) / muestras;
      recuento[elegirTipoPeligro(() => r)]++;
    }
    expect(recuento).toEqual({ terremoto: 100, tsunami: 100, serpiente: 100 });
  });

  it('respeta una lista de tipos personalizada y rechaza listas vacías', () => {
    const tipos: readonly TipoPeligro[] = ['serpiente', 'terremoto'];
    expect(elegirTipoPeligro(() => 0.25, tipos)).toBe('serpiente');
    expect(elegirTipoPeligro(() => 0.75, tipos)).toBe('terremoto');
    expect(() => elegirTipoPeligro(() => 0.5, [])).toThrow(/al menos un tipo/);
  });
});

describe('duración del aviso y horquillas de espera', () => {
  it('el aviso empieza en 4 s, baja 0,5 s por aparición y tiene suelo 0,5 s', () => {
    expect(duracionAvisoPeligro(0)).toBe(CONFIG.peligros.avisoInicial);
    expect(duracionAvisoPeligro(0)).toBeCloseTo(4, 10);
    expect(duracionAvisoPeligro(1)).toBeCloseTo(3.5, 10);
    expect(duracionAvisoPeligro(2)).toBeCloseTo(3, 10);
    expect(duracionAvisoPeligro(3)).toBeCloseTo(2.5, 10);
    expect(duracionAvisoPeligro(4)).toBeCloseTo(2, 10);
    expect(duracionAvisoPeligro(5)).toBeCloseTo(1.5, 10);
    expect(duracionAvisoPeligro(6)).toBeCloseTo(1, 10);
    expect(duracionAvisoPeligro(7)).toBeCloseTo(CONFIG.peligros.avisoMinimo, 10);
    expect(duracionAvisoPeligro(7)).toBeCloseTo(0.5, 10);
    expect(duracionAvisoPeligro(50)).toBe(0.5);
    // Índices negativos o fraccionarios se tratan como la primera aparición.
    expect(duracionAvisoPeligro(-3)).toBe(4);
    expect(duracionAvisoPeligro(2.9)).toBeCloseTo(3, 10);
  });

  it('las esperas van de 14–18 a 12–16, 10–14, 8–12 y hasta el suelo 2–5', () => {
    expect(horquillaIntervaloPeligro(0)).toEqual({ min: 14, max: 18 });
    expect(horquillaIntervaloPeligro(1)).toEqual({ min: 12, max: 16 });
    expect(horquillaIntervaloPeligro(2)).toEqual({ min: 10, max: 14 });
    expect(horquillaIntervaloPeligro(3)).toEqual({ min: 8, max: 12 });
    expect(horquillaIntervaloPeligro(4)).toEqual({ min: 6, max: 10 });
    expect(horquillaIntervaloPeligro(5)).toEqual({ min: 4, max: 8 });
    expect(horquillaIntervaloPeligro(6)).toEqual({ min: 2, max: 6 });
    expect(horquillaIntervaloPeligro(7)).toEqual({ min: 2, max: 5 });
    expect(horquillaIntervaloPeligro(100)).toEqual({ min: 2, max: 5 });
    expect(horquillaIntervaloPeligro(-1)).toEqual({ min: 14, max: 18 });
  });

  it('acepta ajustes personalizados coherentes', () => {
    const opciones = {
      avisoInicial: 1,
      avisoMinimo: 0.25,
      reduccionAviso: 0.25,
      intervaloInicial: { min: 1, max: 2 },
      reduccionIntervalo: 0.25,
      intervaloMinimo: { min: 0.25, max: 0.5 },
    };
    expect(duracionAvisoPeligro(0, opciones)).toBe(1);
    expect(duracionAvisoPeligro(1, opciones)).toBe(0.75);
    expect(duracionAvisoPeligro(2, opciones)).toBe(0.5);
    expect(duracionAvisoPeligro(3, opciones)).toBe(0.25);
    expect(duracionAvisoPeligro(9, opciones)).toBe(0.25);

    expect(horquillaIntervaloPeligro(0, opciones)).toEqual({ min: 1, max: 2 });
    expect(horquillaIntervaloPeligro(1, opciones)).toEqual({ min: 0.75, max: 1.75 });
    expect(horquillaIntervaloPeligro(2, opciones)).toEqual({ min: 0.5, max: 1.5 });
    expect(horquillaIntervaloPeligro(3, opciones)).toEqual({ min: 0.25, max: 1.25 });
    expect(horquillaIntervaloPeligro(4, opciones)).toEqual({ min: 0.25, max: 1 });
    expect(horquillaIntervaloPeligro(6, opciones)).toEqual({ min: 0.25, max: 0.5 });
    expect(horquillaIntervaloPeligro(20, opciones)).toEqual({ min: 0.25, max: 0.5 });
  });

  it('sortea una espera uniforme dentro de la horquilla', () => {
    expect(sortearIntervaloPeligro({ min: 2, max: 4 }, () => 0)).toBe(2);
    expect(sortearIntervaloPeligro({ min: 2, max: 4 }, () => 0.25)).toBeCloseTo(2.5, 10);
    expect(sortearIntervaloPeligro({ min: 2, max: 4 }, () => 1)).toBe(4);
    // Los valores fuera de [0, 1] se normalizan.
    expect(sortearIntervaloPeligro({ min: 2, max: 4 }, () => -5)).toBe(2);
    expect(sortearIntervaloPeligro({ min: 2, max: 4 }, () => 9)).toBe(4);
    // Una horquilla fija siempre devuelve su único valor.
    expect(sortearIntervaloPeligro({ min: 3, max: 3 }, () => 0.7)).toBe(3);
    expect(() => sortearIntervaloPeligro({ min: 2, max: 4 }, () => Number.NaN)).toThrow(
      /no finito/,
    );
  });
});

describe('DirectorPeligros', () => {
  it('emite aviso a los 16 s con azar 0,5 y dura 4 s; luego impacto y espera de 14 s', () => {
    const director = new DirectorPeligros({ aleatorio: () => 0.5 });

    expect(director.estado).toBe('esperando');
    expect(director.restante).toBeCloseTo(16, 10);
    expect(director.peligroActual).toBeNull();
    expect(director.aparicionActual).toBeNull();
    expect(director.apariciones).toBe(0);

    // Antes de agotar la espera no hay evento.
    expect(director.actualizar(15.5)).toEqual([]);
    expect(director.restante).toBeCloseTo(0.5, 10);
    expect(director.estado).toBe('esperando');

    // Al agotarse la espera empieza el aviso de tsunami (franja central).
    expect(director.actualizar(0.5)).toEqual([
      { tipo: 'aviso', peligro: 'tsunami', aparicion: 0, duracion: 4 },
    ]);
    expect(director.estado).toBe('avisando');
    expect(director.peligroActual).toBe('tsunami');
    expect(director.aparicionActual).toBe(0);
    expect(director.apariciones).toBe(1);
    expect(director.restante).toBe(4);

    // El aviso dura exactamente 4 s antes del impacto.
    expect(director.actualizar(3.5)).toEqual([]);
    expect(director.actualizar(0.5)).toEqual([
      { tipo: 'impacto', peligro: 'tsunami', aparicion: 0 },
    ]);
    expect(director.estado).toBe('esperando');
    expect(director.peligroActual).toBeNull();
    expect(director.aparicionActual).toBeNull();
    expect(director.apariciones).toBe(1);
    // La segunda espera usa la horquilla 12–16: con 0,5 son 14 s.
    expect(director.restante).toBeCloseTo(14, 10);

    // La segunda aparición avisa durante 3,5 s.
    const aviso2 = esperarEvento(director);
    expect(aviso2).toHaveLength(1);
    expect(aviso2[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'tsunami',
      aparicion: 1,
    });
    expect(aviso2[0]?.tipo === 'aviso' ? aviso2[0].duracion : 0).toBeCloseTo(3.5, 10);
  });

  it('permite repetir un mismo peligro y avisa con duración decreciente hasta 0,5 s', () => {
    // Guion de azar: espera inicial (0,5 → 16 s) y, por cada aparición,
    // el tipo (siempre 0 → terremoto) seguido de la espera tras el impacto.
    const guion = crearGuion([
      0.5, // espera inicial
      ...Array.from({ length: 8 }, () => [0, 0.5]).flat(),
    ]);
    const director = new DirectorPeligros({ aleatorio: guion.aleatorio });
    expect(director.restante).toBeCloseTo(16, 10);

    const duraciones: number[] = [];
    const peligros: TipoPeligro[] = [];
    for (let aparicion = 0; aparicion < 8; aparicion++) {
      const aviso = esperarEvento(director);
      expect(aviso).toHaveLength(1);
      const evento = aviso[0];
      expect(evento?.tipo).toBe('aviso');
      if (evento?.tipo !== 'aviso') {
        throw new Error('Se esperaba un aviso.');
      }
      expect(evento.aparicion).toBe(aparicion);
      expect(evento.peligro).toBe('terremoto');
      duraciones.push(evento.duracion);
      peligros.push(evento.peligro);

      const impacto = esperarEvento(director);
      expect(impacto).toEqual([
        { tipo: 'impacto', peligro: 'terremoto', aparicion },
      ]);
    }

    // Un mismo peligro (terremoto) se repite sin restricción.
    expect(peligros).toEqual(Array.from({ length: 8 }, () => 'terremoto'));
    expect(duraciones[0]).toBeCloseTo(4, 10);
    expect(duraciones[1]).toBeCloseTo(3.5, 10);
    expect(duraciones[2]).toBeCloseTo(3, 10);
    expect(duraciones[3]).toBeCloseTo(2.5, 10);
    expect(duraciones[4]).toBeCloseTo(2, 10);
    expect(duraciones[5]).toBeCloseTo(1.5, 10);
    expect(duraciones[6]).toBeCloseTo(1, 10);
    expect(duraciones[7]).toBeCloseTo(0.5, 10);
    expect(director.apariciones).toBe(8);
  });

  it('sortea los tres peligros con sus franjas y consume un valor por espera y uno por tipo', () => {
    // Los valores impares del guion son los tipos; los pares, las esperas.
    const valores: number[] = [0.5]; // espera inicial
    const tiposEsperados: TipoPeligro[] = ['terremoto', 'tsunami', 'serpiente', 'serpiente', 'tsunami'];
    const valoresTipo = [0.1, 0.5, 0.9, 0.7, 0.4];
    for (const valor of valoresTipo) {
      // Primero se consume el tipo al empezar el aviso y después la espera
      // al resolver el impacto.
      valores.push(valor, 0.5);
    }
    const guion = crearGuion(valores);
    const director = new DirectorPeligros({ aleatorio: guion.aleatorio });

    for (const [indice, esperado] of tiposEsperados.entries()) {
      const aviso = esperarEvento(director)[0];
      expect(aviso).toMatchObject({
        tipo: 'aviso',
        peligro: esperado,
        aparicion: indice,
      });
      const impacto = esperarEvento(director)[0];
      expect(impacto).toEqual({
        tipo: 'impacto',
        peligro: esperado,
        aparicion: indice,
      });
    }
    // 1 espera inicial + 5 pares (tipo + espera tras impacto) = 11 valores.
    expect(guion.consumidos()).toBe(1 + tiposEsperados.length * 2);
  });

  it('reduce las esperas sorteadas con las apariciones hasta el suelo', () => {
    const director = new DirectorPeligros({ aleatorio: () => 0 });
    // Con azar 0 cada espera es el mínimo de su horquilla.
    expect(director.restante).toBe(14);
    for (let aparicion = 0; aparicion < 7; aparicion++) {
      const aviso = esperarEvento(director)[0];
      expect(aviso?.tipo).toBe('aviso');
      const impacto = esperarEvento(director)[0];
      expect(impacto?.tipo).toBe('impacto');
    }
    // Tras la séptima aparición la espera ya está en el suelo 2 s.
    expect(director.restante).toBe(2);

    const maxDirector = new DirectorPeligros({ aleatorio: () => 1 });
    expect(maxDirector.restante).toBe(18);
    for (let aparicion = 0; aparicion < 7; aparicion++) {
      esperarEvento(maxDirector); // aviso
      esperarEvento(maxDirector); // impacto
    }
    expect(maxDirector.restante).toBe(5);
  });

  it('reinicia estado, aparición y espera inicial para una partida nueva', () => {
    const director = new DirectorPeligros({ aleatorio: () => 0.25 });
    expect(director.restante).toBeCloseTo(15, 10);

    expect(esperarEvento(director)[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 0,
    });
    expect(esperarEvento(director)[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'terremoto',
      aparicion: 0,
    });
    expect(director.apariciones).toBe(1);

    director.reiniciar();
    expect(director.estado).toBe('esperando');
    expect(director.apariciones).toBe(0);
    expect(director.peligroActual).toBeNull();
    expect(director.aparicionActual).toBeNull();
    expect(director.restante).toBeCloseTo(15, 10);

    // La siguiente aparición vuelve a ser la primera, con aviso de 4 s.
    expect(esperarEvento(director)[0]).toEqual({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 0,
      duracion: 4,
    });
  });

  it('acepta tipos personalizados y horquillas fijas', () => {
    const opciones = {
      aleatorio: () => 0.75,
      tipos: ['terremoto', 'tsunami'] as readonly TipoPeligro[],
      intervaloInicial: { min: 3, max: 3 },
      intervaloMinimo: { min: 1, max: 1 },
      reduccionIntervalo: 1,
      avisoInicial: 1,
      avisoMinimo: 0.25,
      reduccionAviso: 0.5,
    };
    const director = new DirectorPeligros(opciones);
    expect(director.restante).toBe(3);
    expect(esperarEvento(director)[0]).toEqual({
      tipo: 'aviso',
      peligro: 'tsunami',
      aparicion: 0,
      duracion: 1,
    });
    expect(esperarEvento(director)[0]).toEqual({
      tipo: 'impacto',
      peligro: 'tsunami',
      aparicion: 0,
    });
    expect(director.restante).toBe(2);
  });

  it('con paso 0 no avanza ni emite eventos', () => {
    const director = new DirectorPeligros({ aleatorio: () => 0 });
    expect(director.actualizar(0)).toEqual([]);
    expect(director.restante).toBe(14);
  });

  it('rechaza opciones inválidas', () => {
    expect(() => new DirectorPeligros({ tipos: [] })).toThrow(/al menos un tipo/);
    expect(
      () => new DirectorPeligros({ tipos: ['terremoto', 'terremoto'] }),
    ).toThrow(/no pueden repetirse/);
    expect(() => new DirectorPeligros({ avisoInicial: -1 })).toThrow(/avisoInicial/);
    expect(() => new DirectorPeligros({ avisoMinimo: -1 })).toThrow(/avisoMinimo/);
    expect(() => new DirectorPeligros({ reduccionAviso: -1 })).toThrow(/reduccionAviso/);
    expect(
      () => new DirectorPeligros({ avisoInicial: 1, avisoMinimo: 2 }),
    ).toThrow(/no puede superar/);
    expect(
      () => new DirectorPeligros({ intervaloInicial: { min: 5, max: 4 } }),
    ).toThrow(/no puede ser menor/);
    expect(
      () => new DirectorPeligros({ intervaloMinimo: { min: -1, max: 4 } }),
    ).toThrow(/intervaloMinimo\.min/);
    expect(
      () => new DirectorPeligros({ reduccionIntervalo: -0.5 }),
    ).toThrow(/reduccionIntervalo/);
    expect(
      () =>
        new DirectorPeligros({
          aleatorio: 5 as unknown as () => number,
        }),
    ).toThrow(/aleatorio debe ser una función/);
    expect(() => new DirectorPeligros({ avisoInicial: Number.NaN })).toThrow(
      /avisoInicial/,
    );
  });

  it('rechaza pasos negativos o no finitos', () => {
    const director = new DirectorPeligros();
    expect(() => director.actualizar(-0.1)).toThrow(/finito y >= 0/);
    expect(() => director.actualizar(Number.NaN)).toThrow(/finito y >= 0/);
    expect(() => director.actualizar(Number.POSITIVE_INFINITY)).toThrow(
      /finito y >= 0/,
    );
  });
});
