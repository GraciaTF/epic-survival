import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, Suceso } from '../reglas/partida';
import { crearVistaHud } from './hud';
import type { ParticipanteHud } from './hud';

/*
 * Pruebas unitarias de la lógica pura del HUD de vidas.
 *
 * No hace falta DOM: `crearVistaHud` transforma el estado real de las
 * reglas en la vista que pinta `crearHud`. Se comprueba que:
 * - aparecen todos los participantes (humano y CPU) en orden,
 * - cada uno muestra tres corazones coherentes con sus vidas,
 * - el jugador controlado queda marcado como tal,
 * - una pérdida de vida del estado real vacía un corazón,
 * - al quedar eliminado se refleja en la vista,
 * - los nombres configurados se usan sin inventar datos de juego.
 */

const JUGADOR = 'jugador';

function crearEstado(): EstadoPartida {
  return crearPartida({
    participantes: [{ id: JUGADOR, tipo: 'humano' }],
  });
}

function aplicarPeligro(estado: EstadoPartida, id: string): EstadoPartida {
  const suceso: Suceso = { tipo: 'peligro', participante: id, peligro: 'rio' };
  return actualizarPartida(estado, [suceso]).estado;
}

function buscar(vista: { readonly participantes: readonly ParticipanteHud[] }, id: string): ParticipanteHud {
  const encontrado = vista.participantes.find((participante) => participante.id === id);
  if (encontrado === undefined) {
    throw new Error(`No se encontró el participante "${id}" en la vista del HUD.`);
  }
  return encontrado;
}

describe('crearVistaHud', () => {
  it('muestra a todos los participantes con tres corazones iniciales', () => {
    const estado = crearEstado();
    const vista = crearVistaHud(estado, { idJugador: JUGADOR });

    expect(vista.participantes.map((participante) => participante.id)).toEqual(
      estado.participantes.map((participante) => participante.id),
    );
    expect(vista.participantes).toHaveLength(estado.participantes.length);
    expect(vista.participantes).toHaveLength(3);

    for (const participante of vista.participantes) {
      expect(participante.vidas).toBe(CONFIG.reglas.vidasIniciales);
      expect(participante.totalVidas).toBe(CONFIG.reglas.vidasIniciales);
      expect(participante.corazones).toEqual([true, true, true]);
      expect(participante.eliminado).toBe(false);
    }

    const jugador = buscar(vista, JUGADOR);
    expect(jugador.esJugador).toBe(true);
    expect(jugador.tipo).toBe('humano');
    expect(jugador.rol).toBe('TÚ');

    const cpus = vista.participantes.filter((participante) => participante.tipo === 'cpu');
    expect(cpus).toHaveLength(2);
    for (const cpu of cpus) {
      expect(cpu.esJugador).toBe(false);
      expect(cpu.rol).toBe('CPU');
      expect(cpu.nombre).toMatch(/^CPU \d+$/);
    }
  });

  it('muestra los nombres reales facilitados y el jugador sigue siendo el único destacado', () => {
    const estado = crearEstado();
    const nombres = estado.participantes.map((participante) => participante.id);
    expect(nombres).toEqual([JUGADOR, 'participante-1', 'participante-2']);

    const vista = crearVistaHud(estado, {
      idJugador: JUGADOR,
      nombres: {
        [JUGADOR]: 'Leñador',
        'participante-1': 'Boy Scout',
        'participante-2': 'Safari',
      },
    });

    expect(buscar(vista, JUGADOR).nombre).toBe('Leñador');
    expect(buscar(vista, 'participante-1').nombre).toBe('Boy Scout');
    expect(buscar(vista, 'participante-2').nombre).toBe('Safari');
    expect(vista.participantes.filter((participante) => participante.esJugador)).toHaveLength(1);
    expect(buscar(vista, JUGADOR).descripcion).toBe('Leñador (TÚ): 3 de 3 vidas');
    expect(buscar(vista, 'participante-1').descripcion).toBe('Boy Scout (CPU): 3 de 3 vidas');
  });

  it('vacía un corazón cuando el estado real pierde una vida, sin afectar a los demás', () => {
    const estadoInicial = crearEstado();
    const vistaInicial = crearVistaHud(estadoInicial, { idJugador: JUGADOR });
    expect(buscar(vistaInicial, JUGADOR).corazones).toEqual([true, true, true]);

    const trasPerder = aplicarPeligro(estadoInicial, JUGADOR);
    const vista = crearVistaHud(trasPerder, { idJugador: JUGADOR });
    const jugador = buscar(vista, JUGADOR);

    expect(jugador.vidas).toBe(2);
    expect(jugador.corazones).toEqual([true, true, false]);
    expect(jugador.eliminado).toBe(false);
    expect(jugador.descripcion).toBe('Jugador (TÚ): 2 de 3 vidas');

    // El estado anterior no se muta y los demás conservan sus tres vidas.
    expect(buscar(vistaInicial, JUGADOR).vidas).toBe(3);
    for (const id of ['participante-1', 'participante-2']) {
      expect(buscar(vista, id).vidas).toBe(3);
      expect(buscar(vista, id).corazones).toEqual([true, true, true]);
    }
  });

  it('refleja visualmente al participante eliminado con todos sus corazones vacíos', () => {
    let estado = crearEstado();
    for (let perdida = 0; perdida < CONFIG.reglas.vidasIniciales; perdida++) {
      estado = aplicarPeligro(estado, JUGADOR);
    }

    const vista = crearVistaHud(estado, { idJugador: JUGADOR });
    const jugador = buscar(vista, JUGADOR);

    expect(jugador.vidas).toBe(0);
    expect(jugador.eliminado).toBe(true);
    expect(jugador.corazones).toEqual([false, false, false]);
    expect(jugador.descripcion).toBe('Jugador (TÚ): eliminado');

    // Sigue apareciendo en el marcador y el resto permanece con sus vidas.
    expect(vista.participantes).toHaveLength(3);
    expect(buscar(vista, 'participante-1').eliminado).toBe(false);
    expect(buscar(vista, 'participante-1').corazones).toEqual([true, true, true]);
  });

  it('sigue el número de corazones del estado y no oculta vidas si hay más de las iniciales', () => {
    const estado = crearPartida({
      participantes: [{ id: JUGADOR, tipo: 'humano' }],
      vidasIniciales: 4,
    });
    const vista = crearVistaHud(estado, { idJugador: JUGADOR });
    const jugador = buscar(vista, JUGADOR);

    expect(jugador.vidas).toBe(4);
    expect(jugador.totalVidas).toBe(4);
    expect(jugador.corazones).toEqual([true, true, true, true]);
  });

  it('la vista pública no expone inventario ni protectores aunque el estado los tenga', () => {
    const sinObjetos = crearEstado();
    const conObjetos = actualizarPartida(sinObjetos, [
      { tipo: 'adquirido', participante: JUGADOR, objeto: 'botas' },
      { tipo: 'adquirido', participante: JUGADOR, objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: JUGADOR, objeto: 'casco' },
      { tipo: 'adquirido', participante: 'participante-1', objeto: 'casco' },
    ]).estado;

    const vistaSinObjetos = crearVistaHud(sinObjetos, { idJugador: JUGADOR });
    const vistaConObjetos = crearVistaHud(conObjetos, { idJugador: JUGADOR });

    // Solo vidas y roles: el inventario no forma parte del modelo público.
    expect(Object.keys(vistaConObjetos)).toEqual(['participantes']);
    for (const participante of vistaConObjetos.participantes) {
      expect(participante).not.toHaveProperty('inventario');
      expect(participante).not.toHaveProperty('tieneSalvavidas');
      expect(participante).not.toHaveProperty('tieneCasco');
      expect(participante).not.toHaveProperty('tieneBotas');
      expect(JSON.stringify(participante)).not.toMatch(/salvavidas|casco|botas|inventario/i);
    }
    expect(vistaConObjetos).not.toHaveProperty('portadorSalvavidas');
    expect(vistaConObjetos).not.toHaveProperty('portadorCasco');
    expect(vistaConObjetos).not.toHaveProperty('portadorBotas');

    // Adquirir protectores no altera nada de lo que ve el marcador público.
    expect(vistaConObjetos).toEqual(vistaSinObjetos);
  });

  it('mantiene las vidas públicas aunque el estado tenga protectores', () => {
    const estado = actualizarPartida(crearEstado(), [
      { tipo: 'adquirido', participante: JUGADOR, objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'participante-1', objeto: 'casco' },
    ]).estado;
    const vista = crearVistaHud(estado, { idJugador: JUGADOR });

    expect(buscar(vista, JUGADOR).vidas).toBe(CONFIG.reglas.vidasIniciales);
    expect(buscar(vista, JUGADOR).corazones).toEqual([true, true, true]);
    expect(buscar(vista, JUGADOR).descripcion).toBe('Jugador (TÚ): 3 de 3 vidas');
    expect(buscar(vista, 'participante-1').descripcion).toBe('CPU 1 (CPU): 3 de 3 vidas');
  });
});
