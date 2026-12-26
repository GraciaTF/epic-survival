import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Efecto, EstadoPartida, Participante, Suceso } from '../reglas/partida';
import { DetectorRio } from './deteccionRio';
import type { ConsultaAlturaRio } from './rio';

/*
 * Pruebas unitarias y de integración del detector de entrada en el río.
 *
 * - Unitarias: el detector puro solo devuelve true en la transición
 *   fuera -> dentro, aplica histéresis y mantiene estado independiente
 *   por participante.
 * - Integración: los sucesos que produce el detector se entregan a las
 *   reglas puras de la partida: una entrada resta una sola vida, salir y
 *   volver a entrar genera otro suceso, y la eliminación solo ocurre a
 *   0 vidas. También se comprueba que el salvavidas existente en las
 *   reglas protege de 'rio' sin implementar su recogida.
 */

/** Superficie sintética: río de Y = 0,4 dentro de [-2, 2] × [-10, 10]. */
const alturaRioSintetica: ConsultaAlturaRio = (x, z) =>
  x >= -2 && x <= 2 && z >= -10 && z <= 10 ? 0.4 : null;

function participante(estado: EstadoPartida, id: string): Participante {
  const encontrado = estado.participantes.find((p) => p.id === id);
  if (encontrado === undefined) {
    throw new Error(`Participante no encontrado: "${id}".`);
  }
  return encontrado;
}

/**
 * Simula un paso del bucle de main.ts: comprueba el río para los
 * participantes no eliminados, emite los sucesos y aplica las reglas.
 * Solo el jugador se mueve con `pies`; el resto permanece en tierra.
 */
function pasoConReglas(
  detector: DetectorRio,
  estado: EstadoPartida,
  piesJugador: { readonly x: number; readonly y: number; readonly z: number },
): { readonly estado: EstadoPartida; readonly efectos: readonly Efecto[] } {
  const sucesos: Suceso[] = [];
  for (const p of estado.participantes) {
    if (p.eliminado) {
      continue;
    }
    const pies = p.id === 'jugador' ? piesJugador : { x: 100, y: 10, z: 0 };
    if (detector.actualizar(p.id, pies)) {
      sucesos.push({ tipo: 'peligro', participante: p.id, peligro: 'rio' });
    }
  }
  return actualizarPartida(estado, sucesos);
}

describe('DetectorRio: lógica pura', () => {
  it('emite un único suceso al entrar y otro tras salir y volver a entrar', () => {
    const detector = new DetectorRio(alturaRioSintetica);
    const fuera = { x: 0, y: 1, z: 0 };
    const dentro = { x: 0, y: 0.3, z: 0 };

    expect(detector.actualizar('a', fuera)).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);

    // Primera entrada: dispara una vez.
    expect(detector.actualizar('a', dentro)).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);

    // Permanecer dentro no repite el suceso.
    expect(detector.actualizar('a', dentro)).toBe(false);
    expect(detector.actualizar('a', { x: 1, y: 0.1, z: 5 })).toBe(false);

    // Salir (pies por encima del margen de salida) no dispara nada...
    expect(detector.actualizar('a', { x: 0, y: 0.8, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);

    // ...y volver a entrar sí genera un suceso nuevo.
    expect(detector.actualizar('a', dentro)).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);
  });

  it('aplica histéresis entre el margen de entrada y el de salida', () => {
    const altura = 0.4;
    const entrada = CONFIG.rio.margenEntrada;
    const salida = CONFIG.rio.margenSalida;
    const detector = new DetectorRio((x, z) => (z === 0 && x === 0 ? altura : null));

    // Por encima del margen de entrada todavía no ha entrado.
    expect(detector.actualizar('a', { x: 0, y: altura + entrada + 0.01, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);

    // Entra justo en el límite de entrada.
    expect(detector.actualizar('a', { x: 0, y: altura + entrada, z: 0 })).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);

    // Sube por encima del margen de entrada pero sin superar el de salida:
    // sigue dentro y no se genera otro suceso al volver a bajar.
    expect(detector.actualizar('a', { x: 0, y: altura + entrada + 0.05, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(true);
    expect(detector.actualizar('a', { x: 0, y: altura, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(true);

    // Superar el margen de salida lo saca del río.
    expect(detector.actualizar('a', { x: 0, y: altura + salida + 0.01, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);

    // Y una nueva entrada vuelve a disparar.
    expect(detector.actualizar('a', { x: 0, y: altura, z: 0 })).toBe(true);
  });

  it('sale al abandonar la malla del río aunque los pies sigan bajos', () => {
    const detector = new DetectorRio(alturaRioSintetica);

    expect(detector.actualizar('a', { x: 0, y: 0.3, z: 0 })).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);

    // Fuera de la malla del río (null) no hay cauce: queda fuera.
    expect(detector.actualizar('a', { x: 10, y: -5, z: 0 })).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);

    expect(detector.actualizar('a', { x: 0, y: 0.3, z: 0 })).toBe(true);
  });

  it('mantiene estado independiente por participante', () => {
    const detector = new DetectorRio(alturaRioSintetica);
    const dentro = { x: 0, y: 0.3, z: 0 };
    const fuera = { x: 0, y: 1, z: 0 };

    expect(detector.actualizar('a', dentro)).toBe(true);
    expect(detector.actualizar('b', dentro)).toBe(true);

    // Que 'b' salga no afecta a 'a'.
    expect(detector.actualizar('b', fuera)).toBe(false);
    expect(detector.estaDentro('b')).toBe(false);
    expect(detector.estaDentro('a')).toBe(true);
    expect(detector.actualizar('a', dentro)).toBe(false);

    // Reentrada de 'b' independiente de 'a'.
    expect(detector.actualizar('b', dentro)).toBe(true);
    expect(detector.actualizar('a', dentro)).toBe(false);
  });

  it('rechaza márgenes de histéresis inválidos', () => {
    expect(() => new DetectorRio(alturaRioSintetica, { margenEntrada: -0.1 })).toThrow();
    expect(
      () => new DetectorRio(alturaRioSintetica, { margenEntrada: 0.2, margenSalida: 0.1 }),
    ).toThrow();
  });
});

describe('Integración detector de río + reglas de partida', () => {
  it('cada entrada al río resta una sola vida y elimina solo al llegar a 0', () => {
    let estado = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const detector = new DetectorRio(alturaRioSintetica);
    const dentro = { x: 0, y: 0.3, z: 0 };
    const fuera = { x: 100, y: 10, z: 0 };

    expect(participante(estado, 'jugador').vidas).toBe(CONFIG.reglas.vidasIniciales);

    // Primera entrada: 3 -> 2 vidas, sin eliminar.
    let resultado = pasoConReglas(detector, estado, dentro);
    estado = resultado.estado;
    expect(participante(estado, 'jugador').vidas).toBe(2);
    expect(participante(estado, 'jugador').eliminado).toBe(false);
    expect(resultado.efectos).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: 2,
    });
    expect(resultado.efectos.some((efecto) => efecto.tipo === 'eliminar')).toBe(false);

    // Permanecer dentro varios pasos no resta más vidas.
    for (let i = 0; i < 5; i++) {
      resultado = pasoConReglas(detector, estado, dentro);
      estado = resultado.estado;
      expect(resultado.efectos).toEqual([]);
    }
    expect(participante(estado, 'jugador').vidas).toBe(2);

    // Salir y volver a entrar: 2 -> 1.
    resultado = pasoConReglas(detector, estado, fuera);
    estado = resultado.estado;
    expect(resultado.efectos).toEqual([]);
    resultado = pasoConReglas(detector, estado, dentro);
    estado = resultado.estado;
    expect(participante(estado, 'jugador').vidas).toBe(1);
    expect(participante(estado, 'jugador').eliminado).toBe(false);

    // Salir y entrar por tercera vez: 1 -> 0 y eliminación SOLO ahora.
    resultado = pasoConReglas(detector, estado, fuera);
    estado = resultado.estado;
    resultado = pasoConReglas(detector, estado, dentro);
    estado = resultado.estado;
    const jugador = participante(estado, 'jugador');
    expect(jugador.vidas).toBe(0);
    expect(jugador.eliminado).toBe(true);
    expect(resultado.efectos).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: 0,
    });
    expect(resultado.efectos).toContainEqual({ tipo: 'eliminar', participante: 'jugador' });
    // Quedan otros dos participantes con vida: la partida no ha terminado.
    expect(estado.fase).toBe('jugando');
    expect(estado.ganador).toBeNull();

    // Un participante eliminado ya no genera más sucesos de peligro.
    const pasoSiguiente = pasoConReglas(detector, estado, fuera);
    estado = pasoSiguiente.estado;
    const resultadoEliminado = pasoConReglas(detector, estado, dentro);
    expect(resultadoEliminado.efectos).toEqual([]);
    expect(participante(resultadoEliminado.estado, 'jugador').vidas).toBe(0);
  });

  it('el salvavidas ya existente en las reglas protege del peligro de río', () => {
    let estado = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
    ]).estado;
    const detector = new DetectorRio(alturaRioSintetica);
    const dentro = { x: 0, y: 0.3, z: 0 };
    const fuera = { x: 100, y: 10, z: 0 };

    // Entrar con salvavidas: efecto protegido, sin perder vida.
    let resultado = pasoConReglas(detector, estado, dentro);
    estado = resultado.estado;
    expect(resultado.efectos).toContainEqual({
      tipo: 'protegido',
      participante: 'jugador',
      por: 'salvavidas',
      peligro: 'rio',
    });
    expect(resultado.efectos.some((efecto) => efecto.tipo === 'perderVida')).toBe(false);
    expect(participante(estado, 'jugador').vidas).toBe(CONFIG.reglas.vidasIniciales);

    // El salvavidas no se consume: una nueva entrada sigue protegiendo.
    resultado = pasoConReglas(detector, estado, fuera);
    estado = resultado.estado;
    resultado = pasoConReglas(detector, estado, dentro);
    expect(participante(resultado.estado, 'jugador').vidas).toBe(
      CONFIG.reglas.vidasIniciales,
    );
    expect(resultado.efectos).toContainEqual({
      tipo: 'protegido',
      participante: 'jugador',
      por: 'salvavidas',
      peligro: 'rio',
    });
  });
});

describe('DetectorRio: reinicio para una partida nueva', () => {
  it('olvida el estado dentro/fuera y vuelve a emitir en la primera entrada', () => {
    const detector = new DetectorRio(alturaRioSintetica);
    const dentro = { x: 0, y: 0.3, z: 0 };
    const fuera = { x: 0, y: 0.8, z: 0 };

    expect(detector.actualizar('a', dentro)).toBe(true);
    expect(detector.actualizar('b', dentro)).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);
    expect(detector.estaDentro('b')).toBe(true);

    detector.reiniciar();

    expect(detector.estaDentro('a')).toBe(false);
    expect(detector.estaDentro('b')).toBe(false);
    // Como si estuviera fuera por primera vez: entrar vuelve a generar suceso.
    expect(detector.actualizar('a', dentro)).toBe(true);
    expect(detector.estaDentro('a')).toBe(true);
    // Salir en el estado reiniciado no dispara nada.
    detector.reiniciar();
    expect(detector.actualizar('a', fuera)).toBe(false);
    expect(detector.estaDentro('a')).toBe(false);
  });
});
