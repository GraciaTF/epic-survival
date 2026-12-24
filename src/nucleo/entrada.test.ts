import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { Entrada } from './entrada';

/*
 * Pruebas de la integración de las botas de velocidad con la entrada
 * (diseno.md §3.4): `fijarEsperaSprint` cambia SOLO la espera entre
 * esprints (5 → 3 s) y deja intacta la duración del esprint (1,5 s) y
 * el resto de la lógica del temporizador, que sigue en Entrada.
 *
 * `Entrada` escucha en `window`/`document` y lee el mando con
 * `navigator.getGamepads`; como las pruebas corren en Node, se
 * sustituyen esos tres objetos por dobles mínimos.
 */

type OyenteTecla = (evento: KeyboardEvent) => void;

let oyentesVentana: Map<string, Set<unknown>>;
const entradasCreadas: Entrada[] = [];

beforeEach(() => {
  oyentesVentana = new Map();
  vi.stubGlobal('window', {
    addEventListener(tipo: string, oyente: unknown): void {
      const conjunto = oyentesVentana.get(tipo) ?? new Set<unknown>();
      conjunto.add(oyente);
      oyentesVentana.set(tipo, conjunto);
    },
    removeEventListener(tipo: string, oyente: unknown): void {
      oyentesVentana.get(tipo)?.delete(oyente);
    },
  });
  vi.stubGlobal('document', {
    addEventListener(): void {},
    removeEventListener(): void {},
  });
  vi.stubGlobal('navigator', { getGamepads: () => [] });
});

afterEach(() => {
  for (const entrada of entradasCreadas.splice(0)) {
    entrada.destruir();
  }
  vi.unstubAllGlobals();
});

function crearEntrada(): Entrada {
  const entrada = new Entrada();
  entradasCreadas.push(entrada);
  return entrada;
}

function pulsarTecla(codigo: string): void {
  const evento = { code: codigo, preventDefault: (): void => {} } as KeyboardEvent;
  for (const oyente of oyentesVentana.get('keydown') ?? []) {
    (oyente as OyenteTecla)(evento);
  }
}

describe('Entrada + botas de velocidad', () => {
  it('sin botas mantiene la espera de 5 s y el esprint de 1,5 s', () => {
    const entrada = crearEntrada();

    pulsarTecla('ShiftLeft');

    expect(entrada.sprintActivo).toBe(true);
    expect(entrada.sprintRestante).toBeCloseTo(1.5);
    expect(entrada.esperaRestante).toBeCloseTo(5);

    entrada.actualizar(1.5);
    expect(entrada.sprintActivo).toBe(false);
    expect(entrada.sprintDisponible).toBe(false);

    entrada.actualizar(3.5);
    expect(entrada.sprintDisponible).toBe(true);
  });

  it('con botas reduce la espera a 3 s sin alterar la duración de 1,5 s', () => {
    const entrada = crearEntrada();
    entrada.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);

    pulsarTecla('ShiftLeft');

    expect(entrada.sprintActivo).toBe(true);
    expect(entrada.sprintRestante).toBeCloseTo(1.5);
    expect(entrada.esperaRestante).toBeCloseTo(3);

    entrada.actualizar(1.5);
    expect(entrada.sprintActivo).toBe(false);
    expect(entrada.sprintDisponible).toBe(false);

    entrada.actualizar(1.5);
    expect(entrada.sprintDisponible).toBe(true);
  });

  it('rechaza una espera negativa o no finita', () => {
    const entrada = crearEntrada();

    expect(() => entrada.fijarEsperaSprint(-1)).toThrow(/no válida/);
    expect(() => entrada.fijarEsperaSprint(Number.NaN)).toThrow(/no válida/);
  });
});
