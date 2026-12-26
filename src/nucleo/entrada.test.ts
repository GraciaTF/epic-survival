import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { sincronizarEsprintParticipantes } from '../objetos/botas';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida } from '../reglas/partida';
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

function soltarTecla(codigo: string): void {
  const evento = { code: codigo, preventDefault: (): void => {} } as KeyboardEvent;
  for (const oyente of oyentesVentana.get('keyup') ?? []) {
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

  it('aplica la espera de las botas al sincronizar con el estado de reglas y la restablece al perderlas o en nueva partida', () => {
    const entrada = crearEntrada();
    let estado: EstadoPartida = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });
    const sincronizar = (actual: EstadoPartida): number => {
      let esperaAplicada = 0;
      sincronizarEsprintParticipantes(actual, (participante, segundos) => {
        if (participante === 'jugador') {
          entrada.fijarEsperaSprint(segundos);
          esperaAplicada = segundos;
        }
      });
      return esperaAplicada;
    };

    // Sin botas: espera de 5 s.
    expect(sincronizar(estado)).toBe(CONFIG.entrada.esperaSprint);
    pulsarTecla('ShiftLeft');
    expect(entrada.sprintRestante).toBeCloseTo(1.5);
    expect(entrada.esperaRestante).toBeCloseTo(5);
    soltarTecla('ShiftLeft');

    // Termina el esprint y la espera hasta quedar disponible.
    entrada.actualizar(5);
    expect(entrada.sprintDisponible).toBe(true);

    // Adquiere las botas: espera de 3 s, duración de esprint 1,5 s.
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
    ]).estado;
    expect(sincronizar(estado)).toBe(CONFIG.reglas.esperaSprintConBotas);
    pulsarTecla('ShiftLeft');
    expect(entrada.sprintActivo).toBe(true);
    expect(entrada.sprintRestante).toBeCloseTo(1.5);
    expect(entrada.esperaRestante).toBeCloseTo(3);
    soltarTecla('ShiftLeft');
    entrada.actualizar(1.5);
    expect(entrada.sprintDisponible).toBe(false);
    entrada.actualizar(1.5);
    expect(entrada.sprintDisponible).toBe(true);

    // Nueva partida sin botas: vuelve a 5 s.
    const nuevaPartida = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });
    expect(sincronizar(nuevaPartida)).toBe(CONFIG.entrada.esperaSprint);
    pulsarTecla('ShiftLeft');
    expect(entrada.esperaRestante).toBeCloseTo(5);
    soltarTecla('ShiftLeft');
  });
});

function dispararRaton(
  tipo: string,
  evento: { readonly button?: number; readonly movementX?: number; readonly movementY?: number },
): void {
  for (const oyente of oyentesVentana.get(tipo) ?? []) {
    (oyente as (evento: unknown) => void)({ preventDefault: () => {}, ...evento });
  }
}

describe('Entrada: reinicio para una partida nueva', () => {
  it('limpia teclas, ratón y esprint sin retirar los detectores ni perder la espera configurada', () => {
    const entrada = crearEntrada();
    entrada.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);

    pulsarTecla('ArrowUp');
    pulsarTecla('ArrowLeft');
    pulsarTecla('ShiftLeft');
    dispararRaton('mousedown', { button: 0 });
    dispararRaton('mousemove', { movementX: 120, movementY: 60 });
    entrada.actualizar(0.1);

    expect(entrada.avanzar).toBe(1);
    expect(entrada.girar).toBe(-1);
    expect(entrada.sprintActivo).toBe(true);
    expect(entrada.giroCamara).toBeGreaterThan(0);
    expect(entrada.inclinacionCamara).toBeGreaterThan(0);

    entrada.reiniciar();

    expect(entrada.avanzar).toBe(0);
    expect(entrada.girar).toBe(0);
    expect(entrada.sprintActivo).toBe(false);
    expect(entrada.sprintDisponible).toBe(true);
    expect(entrada.esperaRestante).toBe(0);
    expect(entrada.giroCamara).toBe(0);
    expect(entrada.inclinacionCamara).toBe(0);

    // Los detectores siguen activos para la partida nueva: las teclas
    // responden otra vez y el esprint se reactiva con la espera ya fijada.
    pulsarTecla('ArrowUp');
    expect(entrada.avanzar).toBe(1);
    soltarTecla('ArrowUp');
    expect(entrada.avanzar).toBe(0);
    pulsarTecla('ShiftLeft');
    expect(entrada.sprintActivo).toBe(true);
    expect(entrada.sprintRestante).toBeCloseTo(CONFIG.entrada.duracionSprint);
    expect(entrada.esperaRestante).toBeCloseTo(CONFIG.reglas.esperaSprintConBotas);
  });
});
