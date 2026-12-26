import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import { crearConsultaTransitable, crearConsultaZonaJugable } from './transitable';

/*
 * Pruebas de la consulta de transitabilidad con geometría sintética
 * (Three.js puro, sin cargar el GLB): terreno, mar, río y puente reales
 * en miniatura. Comprueban que el sensor distingue tierra de agua, que
 * fuera del terreno no hay paso, que el margen sobre el agua se respeta
 * y que la cubierta del puente es pisable aunque tenga huecos entre
 * tablones (gracias a las 9 sondas).
 */

function malla(vertices: readonly number[], indices: readonly number[]): THREE.Mesh {
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometria.setIndex([...indices]);
  return new THREE.Mesh(geometria, new THREE.MeshBasicMaterial());
}

/** Rectángulo horizontal en Y = `y` entre x0..x1 y z0..z1. */
function rectangulo(x0: number, x1: number, z0: number, z1: number, y: number): THREE.Mesh {
  return malla(
    [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1],
    [0, 1, 2, 0, 2, 3],
  );
}

function crearEscenario(
  partes: readonly { readonly tipo: TipoElemento; readonly malla: THREE.Mesh }[],
): Escenario {
  const modelo = new THREE.Group();
  const elementos: ElementoEscenario[] = partes.map(({ tipo, malla }) => {
    modelo.add(malla);
    return { objeto: malla, tipo, colision: false, altura: 0 };
  });
  return {
    ruta: 'prueba',
    modelo,
    elementos,
    porTipo: (tipo) => elementos.filter((elemento) => elemento.tipo === tipo),
    colisionables: [],
  };
}

describe('crearConsultaTransitable', () => {
  it('considera tierra la superficie por encima del mar y agua el río y el exterior', () => {
    const escenario = crearEscenario([
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, 1) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) }, // mar
      { tipo: 'rio', malla: rectangulo(-2, 2, -10, 10, 1.5) }, // río
    ]);
    const transitable = crearConsultaTransitable(escenario);

    // Tierra interior lejos del río: 1 m sobre el mar.
    expect(transitable(5, 5)).toBe(true);
    expect(transitable(2.5, 0)).toBe(true);
    // Cauce del río: el terreno (1) queda por debajo del agua (1,5).
    expect(transitable(0, 0)).toBe(false);
    expect(transitable(-1.5, 7)).toBe(false);
    // Fuera de la malla del terreno no hay superficie pisable.
    expect(transitable(11, 0)).toBe(false);
    expect(transitable(150, 0)).toBe(false);
  });

  it('respeta el margen vertical sobre la lámina de agua', () => {
    const margen = CONFIG.transitable.margenAgua;
    const escenario = crearEscenario([
      // Dos mesas de terreno: una justo por debajo del margen y otra por encima.
      { tipo: 'terreno', malla: rectangulo(-10, -1, -10, 10, margen * 0.5) },
      { tipo: 'terreno', malla: rectangulo(1, 10, -10, 10, margen * 1.5) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) },
    ]);
    const transitable = crearConsultaTransitable(escenario);

    expect(transitable(-5, 0)).toBe(false);
    expect(transitable(5, 0)).toBe(true);
  });

  it('considera pisable la cubierta del puente sobre el río aunque tenga huecos', () => {
    const escenario = crearEscenario([
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, 1) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) }, // mar
      { tipo: 'rio', malla: rectangulo(-2, 2, -10, 10, 1.5) }, // río
      // Cubierta en dos tableros separados por un hueco de 0,2 m en x = 0.
      { tipo: 'puente', malla: rectangulo(-3, -0.1, -3, 3, 2.2) },
      { tipo: 'puente', malla: rectangulo(0.1, 3, -3, 3, 2.2) },
    ]);
    const transitable = crearConsultaTransitable(escenario);

    // (0, 0) cae en el hueco central: las sondas laterales a ±0,25 m
    // encuentran la cubierta (2,2) por encima del río (1,5).
    expect(transitable(0, 0)).toBe(true);
    expect(transitable(1, 0)).toBe(true);
    // Fuera del puente, el mismo río sigue siendo no transitable.
    expect(transitable(0, 5)).toBe(false);
    // La orilla fuera del río sigue siendo tierra.
    expect(transitable(5, 0)).toBe(true);
  });

  it('no considera transitable el terreno hundido por debajo del mar', () => {
    const escenario = crearEscenario([
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, -0.5) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) },
    ]);
    const transitable = crearConsultaTransitable(escenario);

    expect(transitable(0, 0)).toBe(false);
  });
});

describe('crearConsultaZonaJugable', () => {
  const PROFUNDIDAD = CONFIG.limiteMar.profundidadMaxima;

  it('permite tierra y mar poco profundo hasta la profundidad máxima y bloquea el mar profundo y el exterior', () => {
    const escenario = crearEscenario([
      // Tierra emergida.
      { tipo: 'terreno', malla: rectangulo(-30, -20, -10, 10, 1) },
      // Lecho marino a media profundidad máxima: se puede vadear.
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, -PROFUNDIDAD * 0.5) },
      // Lecho marino más profundo que la máxima: fuera de la zona jugable.
      { tipo: 'terreno', malla: rectangulo(10, 20, -10, 10, -PROFUNDIDAD * 1.5) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) },
    ]);
    const zona = crearConsultaZonaJugable(escenario);

    expect(zona(-25, 0)).toBe(true);
    expect(zona(0, 0)).toBe(true);
    expect(zona(15, 0)).toBe(false);
    // Fuera de la malla del terreno no hay zona jugable aunque haya mar.
    expect(zona(25, 0)).toBe(false);
    expect(zona(100, 100)).toBe(false);
  });

  it('respeta una profundidad máxima personalizada y el borde exacto', () => {
    const escenario = crearEscenario([
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, -0.5) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) },
    ]);

    expect(crearConsultaZonaJugable(escenario, { profundidadMaxima: 0.5 })(0, 0)).toBe(true);
    expect(crearConsultaZonaJugable(escenario, { profundidadMaxima: 0.49 })(0, 0)).toBe(false);
    expect(crearConsultaZonaJugable(escenario, { profundidadMaxima: 1 })(0, 0)).toBe(true);
  });

  it('solo mide la profundidad del mar: el río no es barrera y el agua del río no se suma', () => {
    const escenario = crearEscenario([
      // Lecho del río por encima del nivel del mar, con una lámina de río alta.
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, 0.3) },
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) },
      { tipo: 'rio', malla: rectangulo(-2, 2, -10, 10, 5) },
    ]);
    const zona = crearConsultaZonaJugable(escenario);

    // Aunque el río tenga 5 m de lámina, el lecho queda por encima del
    // mar (profundidad negativa) y la zona sigue siendo jugable.
    expect(zona(0, 0)).toBe(true);
    expect(zona(5, 0)).toBe(true);
  });

  it('sin malla de mar permite el terreno existente y bloquea fuera de él', () => {
    const escenario = crearEscenario([
      { tipo: 'terreno', malla: rectangulo(-10, 10, -10, 10, -2) },
    ]);
    const zona = crearConsultaZonaJugable(escenario);

    expect(zona(0, 0)).toBe(true);
    expect(zona(11, 0)).toBe(false);
  });
});
