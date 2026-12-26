import { describe, expect, it } from 'vitest';
import type { Coordenadas } from '../jugador/control';
import { CicloVida } from './cicloVida';

/*
 * Pruebas unitarias del ciclo de daño, muerte y reaparición (lógica
 * pura, sin Three.js ni Rapier).
 *
 * Comprueban:
 * - estado inicial activo;
 * - una pérdida de vida bloquea movimiento y daños y dispara Death01
 *   una sola vez (las llamadas duplicadas se ignoran);
 * - solo el fin de Death01, procesado en el siguiente paso de lógica,
 *   provoca la reaparición en la aparición y devuelve el control;
 * - la última vida pasa a eliminado, sin reubicar ni reaparecer;
 * - no hay reapariciones ni animaciones múltiples ante eventos repetidos;
 * - tras reaparecer se puede volver a morir en un ciclo nuevo.
 */

const APARICION: Coordenadas = { x: 0, y: 1.25, z: -1.5 };

interface EventosCiclo {
  muertes: number;
  reubicaciones: Coordenadas[];
  reapariciones: number;
  eliminaciones: number;
}

function crearCiclo(aparicion: Coordenadas = APARICION): {
  ciclo: CicloVida;
  eventos: EventosCiclo;
} {
  const eventos: EventosCiclo = {
    muertes: 0,
    reubicaciones: [],
    reapariciones: 0,
    eliminaciones: 0,
  };
  const ciclo = new CicloVida({
    aparicion,
    alIniciarMuerte: () => {
      eventos.muertes++;
    },
    reubicar: (posicion) => {
      eventos.reubicaciones.push({ x: posicion.x, y: posicion.y, z: posicion.z });
    },
    alReaparecer: () => {
      eventos.reapariciones++;
    },
    alQuedarEliminado: () => {
      eventos.eliminaciones++;
    },
  });
  return { ciclo, eventos };
}

describe('CicloVida: estado y pérdida de una vida', () => {
  it('empieza activo, sin bloqueo y recibiendo daño', () => {
    const { ciclo, eventos } = crearCiclo();
    expect(ciclo.estado).toBe('activo');
    expect(ciclo.bloqueado).toBe(false);
    expect(ciclo.puedeRecibirDano).toBe(true);
    expect(eventos).toEqual({
      muertes: 0,
      reubicaciones: [],
      reapariciones: 0,
      eliminaciones: 0,
    });
  });

  it('inicia Death01 y bloquea movimiento y daños; ignora muertes duplicadas', () => {
    const { ciclo, eventos } = crearCiclo();

    expect(ciclo.iniciarMuerte(false)).toBe(true);
    expect(ciclo.estado).toBe('muriendo');
    expect(ciclo.bloqueado).toBe(true);
    expect(ciclo.puedeRecibirDano).toBe(false);
    expect(eventos.muertes).toBe(1);

    // Nuevos daños durante Death01 no inician otra muerte ni animación.
    expect(ciclo.iniciarMuerte(false)).toBe(false);
    expect(ciclo.iniciarMuerte(true)).toBe(false);
    expect(eventos.muertes).toBe(1);
    expect(ciclo.estado).toBe('muriendo');
  });

  it('reaparece en la aparición solo al terminar Death01 y tras el siguiente paso', () => {
    const { ciclo, eventos } = crearCiclo();

    ciclo.iniciarMuerte(false);

    // Un clip distinto o un fin sin paso de lógica no reubica todavía.
    ciclo.notificarClipTerminado('Idle_Loop');
    ciclo.actualizar();
    expect(ciclo.estado).toBe('muriendo');
    expect(eventos.reubicaciones).toHaveLength(0);
    expect(eventos.reapariciones).toBe(0);

    ciclo.notificarClipTerminado('Death01');
    // El fin queda pendiente hasta `actualizar` (paso de lógica).
    expect(ciclo.estado).toBe('muriendo');
    expect(eventos.reubicaciones).toHaveLength(0);

    ciclo.actualizar();
    expect(ciclo.estado).toBe('activo');
    expect(ciclo.bloqueado).toBe(false);
    expect(ciclo.puedeRecibirDano).toBe(true);
    expect(eventos.reubicaciones).toEqual([{ x: 0, y: 1.25, z: -1.5 }]);
    expect(eventos.reapariciones).toBe(1);
    expect(eventos.eliminaciones).toBe(0);

    // Repetir el aviso de fin o el paso no produce reapariciones múltiples.
    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();
    ciclo.actualizar();
    expect(eventos.reubicaciones).toHaveLength(1);
    expect(eventos.reapariciones).toBe(1);
    expect(eventos.muertes).toBe(1);
  });

  it('reproduce un ciclo nuevo al perder otra vida tras reaparecer', () => {
    const { ciclo, eventos } = crearCiclo();

    ciclo.iniciarMuerte(false);
    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();

    expect(ciclo.iniciarMuerte(false)).toBe(true);
    expect(ciclo.estado).toBe('muriendo');
    expect(ciclo.bloqueado).toBe(true);
    expect(eventos.muertes).toBe(2);

    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();
    expect(ciclo.estado).toBe('activo');
    expect(eventos.reubicaciones).toHaveLength(2);
    expect(eventos.reapariciones).toBe(2);
  });
});

describe('CicloVida: eliminación definitiva', () => {
  it('con la última vida pasa a eliminado sin reubicar ni reaparecer', () => {
    const { ciclo, eventos } = crearCiclo();

    expect(ciclo.iniciarMuerte(true)).toBe(true);
    expect(ciclo.estado).toBe('muriendo');
    expect(ciclo.bloqueado).toBe(true);
    expect(ciclo.puedeRecibirDano).toBe(false);
    expect(eventos.muertes).toBe(1);

    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();

    expect(ciclo.estado).toBe('eliminado');
    expect(ciclo.bloqueado).toBe(true);
    expect(ciclo.puedeRecibirDano).toBe(false);
    expect(eventos.eliminaciones).toBe(1);
    expect(eventos.reubicaciones).toHaveLength(0);
    expect(eventos.reapariciones).toBe(0);

    // Ya eliminado: no admite nuevas muertes ni reapariciones.
    expect(ciclo.iniciarMuerte(false)).toBe(false);
    expect(ciclo.iniciarMuerte(true)).toBe(false);
    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();
    ciclo.actualizar();
    expect(ciclo.estado).toBe('eliminado');
    expect(eventos.muertes).toBe(1);
    expect(eventos.eliminaciones).toBe(1);
    expect(eventos.reubicaciones).toHaveLength(0);
    expect(eventos.reapariciones).toBe(0);
  });

  it('copia la aparición recibida para no depender de mutaciones externas', () => {
    const aparicion = { x: 3, y: 2, z: 1 };
    const { ciclo, eventos } = crearCiclo(aparicion);
    aparicion.x = 99;
    aparicion.y = 99;
    aparicion.z = 99;

    ciclo.iniciarMuerte(false);
    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();

    expect(eventos.reubicaciones).toEqual([{ x: 3, y: 2, z: 1 }]);
  });
});

describe('CicloVida: llamadas duplicadas durante la muerte', () => {
  it('ignora muertes repetidas mientras se está muriendo, también las definitivas', () => {
    const { ciclo, eventos } = crearCiclo();

    expect(ciclo.iniciarMuerte(false)).toBe(true);
    expect(ciclo.iniciarMuerte(false)).toBe(false);
    expect(ciclo.iniciarMuerte(true)).toBe(false);
    expect(eventos.muertes).toBe(1);
    expect(ciclo.estado).toBe('muriendo');

    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();

    // La llamada definitiva ignorada no cambia el desenlace de la muerte.
    expect(ciclo.estado).toBe('activo');
    expect(ciclo.bloqueado).toBe(false);
    expect(ciclo.puedeRecibirDano).toBe(true);
    expect(eventos.muertes).toBe(1);
    expect(eventos.eliminaciones).toBe(0);
    expect(eventos.reubicaciones).toEqual([{ x: 0, y: 1.25, z: -1.5 }]);
    expect(eventos.reapariciones).toBe(1);
  });

  it('si la primera muerte ya es definitiva, una llamada posterior no la rebaja a reaparición', () => {
    const { ciclo, eventos } = crearCiclo();

    expect(ciclo.iniciarMuerte(true)).toBe(true);
    expect(ciclo.iniciarMuerte(false)).toBe(false);
    expect(eventos.muertes).toBe(1);

    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();

    expect(ciclo.estado).toBe('eliminado');
    expect(eventos.eliminaciones).toBe(1);
    expect(eventos.reubicaciones).toHaveLength(0);
    expect(eventos.reapariciones).toBe(0);
  });
});

describe('CicloVida: reinicio para una partida nueva', () => {
  it('vuelve a activo sin disparar callbacks y descarta un fin de Death01 pendiente', () => {
    const { ciclo, eventos } = crearCiclo();

    ciclo.iniciarMuerte(false);
    ciclo.notificarClipTerminado('Death01');

    // Reinicia con el fin de Death01 aún pendiente de procesar.
    ciclo.reiniciar();

    expect(ciclo.estado).toBe('activo');
    expect(ciclo.bloqueado).toBe(false);
    expect(ciclo.puedeRecibirDano).toBe(true);
    expect(eventos).toEqual({
      muertes: 1,
      reubicaciones: [],
      reapariciones: 0,
      eliminaciones: 0,
    });

    // El siguiente paso de lógica no procesa el fin de la partida anterior.
    expect(ciclo.actualizar()).toBe(false);
    expect(ciclo.estado).toBe('activo');
    expect(eventos.reubicaciones).toHaveLength(0);
    expect(eventos.reapariciones).toBe(0);

    // Tras el reinicio se puede iniciar una muerte nueva y completar el ciclo.
    expect(ciclo.iniciarMuerte(false)).toBe(true);
    expect(eventos.muertes).toBe(2);
    ciclo.notificarClipTerminado('Death01');
    expect(ciclo.actualizar()).toBe(true);
    expect(ciclo.estado).toBe('activo');
    expect(eventos.reubicaciones).toEqual([{ x: 0, y: 1.25, z: -1.5 }]);
    expect(eventos.reapariciones).toBe(1);
  });

  it('saca del estado eliminado y permite volver a recibir daño en la partida nueva', () => {
    const { ciclo, eventos } = crearCiclo();

    ciclo.iniciarMuerte(true);
    ciclo.notificarClipTerminado('Death01');
    ciclo.actualizar();
    expect(ciclo.estado).toBe('eliminado');

    ciclo.reiniciar();

    expect(ciclo.estado).toBe('activo');
    expect(ciclo.bloqueado).toBe(false);
    expect(ciclo.puedeRecibirDano).toBe(true);
    expect(eventos.eliminaciones).toBe(1);

    // Un aviso tardío de Death01 no cambia nada estando activo.
    ciclo.notificarClipTerminado('Death01');
    expect(ciclo.actualizar()).toBe(false);
    expect(ciclo.estado).toBe('activo');

    expect(ciclo.iniciarMuerte(false)).toBe(true);
    expect(eventos.muertes).toBe(2);
  });
});
