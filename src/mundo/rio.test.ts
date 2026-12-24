import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import { crearConsultaAlturaRio } from './rio';

/*
 * Pruebas unitarias de la consulta de altura del río con geometría
 * sintética (Three.js puro, sin cargar el GLB).
 *
 * Comprueban que la consulta:
 * - devuelve la altura real de la malla de tipo 'rio' en (x, z),
 * - interpola la altura dentro de cada triángulo,
 * - aplica la transformación del mundo (matrixWorld),
 * - devuelve null fuera del río y en el mar (tipo 'agua'), de modo que
 *   el peligro de río nunca se confunde con el océano.
 */

function malla(vertices: readonly number[], indices: readonly number[]): THREE.Mesh {
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometria.setIndex([...indices]);
  return new THREE.Mesh(geometria, new THREE.MeshBasicMaterial());
}

/** Rectángulo horizontal en Y = `y` entre x0..x1 y z0..z1. */
function rectangulo(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
): THREE.Mesh {
  return malla(
    [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1],
    [0, 1, 2, 0, 2, 3],
  );
}

function crearEscenario(
  partes: readonly { readonly tipo: TipoElemento; readonly malla: THREE.Mesh }[],
): Escenario {
  const modelo = new THREE.Group();
  const elementos: ElementoEscenario[] = partes.map(({ tipo, malla: pieza }) => {
    modelo.add(pieza);
    return { objeto: pieza, tipo, colision: false, altura: 0 };
  });
  return {
    ruta: 'prueba',
    modelo,
    elementos,
    porTipo: (tipo) => elementos.filter((elemento) => elemento.tipo === tipo),
    colisionables: [],
  };
}

describe('crearConsultaAlturaRio', () => {
  it('devuelve la altura del río e ignora el mar y el exterior', () => {
    const escenario = crearEscenario([
      { tipo: 'agua', malla: rectangulo(-100, 100, -100, 100, 0) }, // mar
      { tipo: 'rio', malla: rectangulo(-2, 2, -10, 10, 0.4) },
    ]);
    const alturaRio = crearConsultaAlturaRio(escenario);

    expect(alturaRio(0, 0)).toBeCloseTo(0.4, 5);
    expect(alturaRio(1.9, 9.9)).toBeCloseTo(0.4, 5);
    expect(alturaRio(-1.9, -9.9)).toBeCloseTo(0.4, 5);

    // El mar (tipo 'agua') no es río, aunque cubra todo el plano.
    expect(alturaRio(3, 0)).toBeNull();
    expect(alturaRio(100, 100)).toBeNull();
    expect(alturaRio(0, 20)).toBeNull();
  });

  it('interpola la altura en un plano inclinado y respeta matrixWorld', () => {
    // Plano inclinado: y = 0,2 en x = -2 y y = 0,6 en x = 2 (constante en z).
    const piezaRio = malla(
      [-2, 0.2, -2, 2, 0.6, -2, 2, 0.6, 2, -2, 0.2, 2],
      [0, 1, 2, 0, 2, 3],
    );
    const escenario = crearEscenario([{ tipo: 'rio', malla: piezaRio }]);
    const alturaRio = crearConsultaAlturaRio(escenario);

    expect(alturaRio(0, 0)).toBeCloseTo(0.4, 5);
    expect(alturaRio(-1, 1)).toBeCloseTo(0.3, 5);
    expect(alturaRio(1, -1)).toBeCloseTo(0.5, 5);

    // Mover la malla en el mundo desplaza y eleva la superficie consultada.
    piezaRio.position.set(10, 1, -5);
    piezaRio.updateMatrixWorld(true);
    const alturaRioMovida = crearConsultaAlturaRio(escenario);

    expect(alturaRioMovida(0, 0)).toBeNull();
    expect(alturaRioMovida(10, -5)).toBeCloseTo(1.4, 5);
    expect(alturaRioMovida(11, -4)).toBeCloseTo(1.5, 5);
  });
});
