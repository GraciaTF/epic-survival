import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { integrarVelocidadVertical, resolverEstadoVertical } from './vertical';

/*
 * Pruebas unitarias de la lógica pura de gravedad y estados verticales
 * (sin Rapier ni Three.js): integración de la velocidad con tope de
 * caída y transiciones entre apoyado, en el aire, cayendo y
 * aterrizando.
 */

const PASO = CONFIG.bucle.paso;
const GRAVEDAD = CONFIG.fisica.gravedad;
const CAIDA_MAXIMA = CONFIG.fisica.velocidadMaximaCaida;
const IMPACTO_MINIMO = CONFIG.jugador.velocidadAterrizajeMinima;

describe('Integración de la velocidad vertical', () => {
  it('acumula gravedad × paso partiendo del reposo', () => {
    const v1 = integrarVelocidadVertical(0, GRAVEDAD, CAIDA_MAXIMA, PASO);
    expect(v1).toBeCloseTo(GRAVEDAD * PASO, 10);
    expect(v1).toBeLessThan(0);

    const v2 = integrarVelocidadVertical(v1, GRAVEDAD, CAIDA_MAXIMA, PASO);
    expect(v2).toBeCloseTo(2 * GRAVEDAD * PASO, 10);
  });

  it('equivale a g·t en caída libre mientras no llega al tope', () => {
    let velocidad = 0;
    const pasos = 60; // 1 segundo
    for (let i = 0; i < pasos; i++) {
      velocidad = integrarVelocidadVertical(velocidad, GRAVEDAD, CAIDA_MAXIMA, PASO);
    }
    expect(velocidad).toBeCloseTo(GRAVEDAD, 8);
    expect(velocidad).toBeCloseTo(-9.81, 8);
  });

  it('limita la velocidad a la caída máxima configurada', () => {
    let velocidad = 0;
    for (let i = 0; i < 1000; i++) {
      velocidad = integrarVelocidadVertical(velocidad, GRAVEDAD, CAIDA_MAXIMA, PASO);
    }
    expect(velocidad).toBe(-Math.abs(CAIDA_MAXIMA));
  });

  it('no modifica la velocidad con un paso no positivo', () => {
    expect(integrarVelocidadVertical(-3, GRAVEDAD, CAIDA_MAXIMA, 0)).toBe(-3);
    expect(integrarVelocidadVertical(-3, GRAVEDAD, CAIDA_MAXIMA, -1)).toBe(-3);
  });
});

describe('Transiciones de estado vertical', () => {
  it('apoyado en el suelo sin caída previa sigue apoyado', () => {
    const resultado = resolverEstadoVertical('apoyado', true, 0, IMPACTO_MINIMO);
    expect(resultado).toEqual({
      estado: 'apoyado',
      velocidadVertical: 0,
      velocidadImpacto: 0,
    });
  });

  it('sin suelo y sin velocidad de descenso queda en el aire', () => {
    const resultado = resolverEstadoVertical('apoyado', false, 0, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('en_aire');
    expect(resultado.velocidadVertical).toBe(0);
    expect(resultado.velocidadImpacto).toBe(0);
  });

  it('sin suelo y con velocidad negativa queda cayendo', () => {
    const resultado = resolverEstadoVertical('en_aire', false, -0.16, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('cayendo');
    expect(resultado.velocidadVertical).toBe(-0.16);
    expect(resultado.velocidadImpacto).toBe(0);
  });

  it('en el aire con velocidad ascendente sigue en el aire (salto futuro)', () => {
    const resultado = resolverEstadoVertical('cayendo', false, 2, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('en_aire');
    expect(resultado.velocidadVertical).toBe(2);
  });

  it('aterriza al tocar suelo cayendo con impacto suficiente', () => {
    const resultado = resolverEstadoVertical('cayendo', true, -6.2, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('aterrizando');
    expect(resultado.velocidadVertical).toBe(0);
    expect(resultado.velocidadImpacto).toBeCloseTo(6.2, 10);
  });

  it('también aterriza desde el estado en el aire si el golpe es suficiente', () => {
    const resultado = resolverEstadoVertical('en_aire', true, -1.0, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('aterrizando');
    expect(resultado.velocidadImpacto).toBeCloseTo(1.0, 10);
  });

  it('un contacto con impacto pequeño no se marca como aterrizaje', () => {
    const resultado = resolverEstadoVertical('en_aire', true, -0.16, IMPACTO_MINIMO);
    expect(resultado.estado).toBe('apoyado');
    expect(resultado.velocidadVertical).toBe(0);
    expect(resultado.velocidadImpacto).toBe(0);
  });

  it('el aterrizaje dura un paso y luego pasa a apoyado', () => {
    const aterrizaje = resolverEstadoVertical('cayendo', true, -6.2, IMPACTO_MINIMO);
    expect(aterrizaje.estado).toBe('aterrizando');

    const siguiente = resolverEstadoVertical(
      aterrizaje.estado,
      true,
      0,
      IMPACTO_MINIMO,
    );
    expect(siguiente.estado).toBe('apoyado');
    expect(siguiente.velocidadImpacto).toBe(0);
  });
});
