import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, Protector } from '../reglas/partida';
import {
  ETIQUETAS_PROTECTOR,
  crearVistaInventarioPrivado,
} from './inventarioPrivado';

/*
 * Pruebas de la lógica pura del marcador privado de inventario:
 * - muestra exclusivamente los protectores del jugador local;
 * - nunca incluye datos de otros participantes ni de bots;
 * - respeta el orden de adquisición y las etiquetas visibles;
 * - el salvavidas no se consume y el casco desaparece al consumirse;
 * - el estado vacío y los nombres de respaldo son coherentes.
 */

const JUGADOR = 'jugador';
const NOMBRES = {
  [JUGADOR]: 'Leñador',
  'cpu-1': 'Boy Scout',
  'cpu-2': 'Safari',
};

function partidaDeTres(): EstadoPartida {
  return crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
  });
}

function adquirir(
  estado: EstadoPartida,
  adquisiciones: readonly (readonly [string, Protector])[],
): EstadoPartida {
  return actualizarPartida(
    estado,
    adquisiciones.map(([participante, objeto]) => ({
      tipo: 'adquirido' as const,
      participante,
      objeto,
    })),
  ).estado;
}

describe('crearVistaInventarioPrivado', () => {
  it('expone las etiquetas visibles de los tres protectores', () => {
    expect(ETIQUETAS_PROTECTOR).toEqual({
      botas: 'Botas',
      salvavidas: 'Salvavidas',
      casco: 'Casco',
    });
  });

  it('inicialmente está vacío y describe al jugador local sin objetos', () => {
    const estado = partidaDeTres();
    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });

    expect(vista).toEqual({
      idJugador: JUGADOR,
      nombre: 'Leñador',
      objetos: [],
      etiquetas: [],
      vacio: true,
      descripcion: 'Inventario de Leñador: sin objetos.',
    });
  });

  it('muestra solo los objetos del jugador local, nunca los de bots ni otros jugadores', () => {
    let estado = partidaDeTres();
    estado = adquirir(estado, [
      [JUGADOR, 'botas'],
      ['cpu-1', 'salvavidas'],
      ['cpu-2', 'casco'],
      [JUGADOR, 'salvavidas'],
    ]);

    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });

    expect(vista.idJugador).toBe(JUGADOR);
    expect(vista.nombre).toBe('Leñador');
    expect(vista.objetos).toEqual(['botas', 'salvavidas']);
    expect(vista.etiquetas).toEqual(['Botas', 'Salvavidas']);
    expect(vista.vacio).toBe(false);
    expect(vista.descripcion).toBe('Inventario de Leñador: Botas, Salvavidas.');

    // Ni los identificadores, ni los nombres, ni los objetos ajenos aparecen.
    const serializado = JSON.stringify(vista);
    for (const ajeno of ['cpu-1', 'cpu-2', 'Boy Scout', 'Safari', 'Casco']) {
      expect(serializado).not.toContain(ajeno);
    }
  });

  it('el jugador local sigue vacío aunque todos los demás lleven protectores', () => {
    let estado = partidaDeTres();
    estado = adquirir(estado, [
      ['cpu-1', 'salvavidas'],
      ['cpu-1', 'botas'],
      ['cpu-2', 'casco'],
      ['cpu-2', 'salvavidas'],
    ]);

    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });

    expect(vista.objetos).toEqual([]);
    expect(vista.etiquetas).toEqual([]);
    expect(vista.vacio).toBe(true);
    expect(vista.descripcion).toBe('Inventario de Leñador: sin objetos.');
  });

  it('deriva el inventario de cada participante cuando se le identifica como local', () => {
    let estado = partidaDeTres();
    estado = adquirir(estado, [
      [JUGADOR, 'botas'],
      ['cpu-1', 'salvavidas'],
      ['cpu-2', 'casco'],
    ]);

    const vistaCpu1 = crearVistaInventarioPrivado(estado, {
      idJugador: 'cpu-1',
      nombres: NOMBRES,
    });
    expect(vistaCpu1.idJugador).toBe('cpu-1');
    expect(vistaCpu1.nombre).toBe('Boy Scout');
    expect(vistaCpu1.objetos).toEqual(['salvavidas']);
    expect(vistaCpu1.etiquetas).toEqual(['Salvavidas']);
    expect(vistaCpu1.descripcion).toBe('Inventario de Boy Scout: Salvavidas.');

    const vistaCpu2 = crearVistaInventarioPrivado(estado, {
      idJugador: 'cpu-2',
      nombres: NOMBRES,
    });
    expect(vistaCpu2.objetos).toEqual(['casco']);
    expect(vistaCpu2.etiquetas).toEqual(['Casco']);
  });

  it('acumula los tres protectores en orden de adquisición y el salvavidas no se consume', () => {
    let estado = adquirir(partidaDeTres(), [
      [JUGADOR, 'botas'],
      [JUGADOR, 'salvavidas'],
      [JUGADOR, 'casco'],
    ]);

    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    expect(vista.objetos).toEqual(['botas', 'salvavidas', 'casco']);
    expect(vista.etiquetas).toEqual(['Botas', 'Salvavidas', 'Casco']);
    expect(vista.vacio).toBe(false);
    expect(vista.descripcion).toBe(
      'Inventario de Leñador: Botas, Salvavidas, Casco.',
    );

    estado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: JUGADOR, peligro: 'rio' },
      { tipo: 'peligro', participante: JUGADOR, peligro: 'tsunami' },
    ]).estado;

    const vistaProtegida = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    expect(vistaProtegida.objetos).toEqual(['botas', 'salvavidas', 'casco']);
    expect(vistaProtegida.etiquetas).toEqual(['Botas', 'Salvavidas', 'Casco']);
    expect(
      estado.participantes.find((participante) => participante.id === JUGADOR)
        ?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales);
  });

  it('el casco consumido por una caída de árbol desaparece del inventario privado', () => {
    let estado = adquirir(partidaDeTres(), [
      [JUGADOR, 'salvavidas'],
      [JUGADOR, 'casco'],
    ]);
    estado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: JUGADOR, peligro: 'arbol' },
    ]).estado;

    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    expect(vista.objetos).toEqual(['salvavidas']);
    expect(vista.etiquetas).toEqual(['Salvavidas']);
    expect(vista.vacio).toBe(false);
    expect(vista.descripcion).toBe('Inventario de Leñador: Salvavidas.');
    expect(
      estado.participantes.find((participante) => participante.id === JUGADOR)
        ?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales);
  });

  it('al consumirse el único objeto el inventario privado queda vacío de nuevo', () => {
    let estado = adquirir(partidaDeTres(), [[JUGADOR, 'casco']]);
    estado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: JUGADOR, peligro: 'arbol' },
    ]).estado;

    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    expect(vista.objetos).toEqual([]);
    expect(vista.etiquetas).toEqual([]);
    expect(vista.vacio).toBe(true);
    expect(vista.descripcion).toBe('Inventario de Leñador: sin objetos.');
  });

  it('usa nombres de respaldo (humano o CPU) y recorta los configurados', () => {
    const estado = partidaDeTres();

    expect(
      crearVistaInventarioPrivado(estado, { idJugador: JUGADOR }).nombre,
    ).toBe('Jugador');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1' }).nombre,
    ).toBe('CPU');
    expect(
      crearVistaInventarioPrivado(estado, {
        idJugador: JUGADOR,
        nombres: { [JUGADOR]: '  Leñador  ' },
      }).nombre,
    ).toBe('Leñador');
    expect(
      crearVistaInventarioPrivado(estado, {
        idJugador: 'cpu-1',
        nombres: { 'cpu-1': '   ' },
      }).nombre,
    ).toBe('CPU');
  });

  it('devuelve una copia del inventario y no muta el estado de las reglas', () => {
    const estado = adquirir(partidaDeTres(), [[JUGADOR, 'botas']]);
    const vista = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    const jugador = estado.participantes.find(
      (participante) => participante.id === JUGADOR,
    );

    expect(jugador?.protectores).toEqual(['botas']);
    expect(vista.objetos).not.toBe(jugador?.protectores);
  });

  it('lanza un error si el jugador local no existe en la partida', () => {
    const estado = partidaDeTres();
    expect(() =>
      crearVistaInventarioPrivado(estado, { idJugador: 'desconocido' }),
    ).toThrow(/No se encontró al jugador local "desconocido"/);
  });
});
