import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { ElementoEscenario, Escenario, TipoElemento } from '../mundo/escenario';
import { crearValidadorUbicacionCofre } from './ubicacionCofre';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';

/*
 * Pruebas del validador geométrico de ubicaciones de los cofres con
 * geometría sintética (Three.js puro, sin cargar el GLB):
 * - los límites salen de las mallas de terreno;
 * - se rechazan río, mar, exterior, borde del agua y obstáculos
 *   colisionables (rocas y troncos) con los márgenes de `CONFIG.cofres`;
 * - las copas de los árboles no bloquean (solo el tronco);
 * - los márgenes se pueden personalizar y se validan;
 * - la altura devuelta es la del terreno;
 * - sin mallas de terreno se lanza un error.
 */

function malla(
  vertices: readonly number[],
  indices: readonly number[],
  material: THREE.Material = new THREE.MeshBasicMaterial(),
): THREE.Mesh {
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometria.setIndex([...indices]);
  return new THREE.Mesh(geometria, material);
}

/** Rectángulo horizontal en Y = `y` entre x0..x1 y z0..z1. */
function rectangulo(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  material?: THREE.Material,
): THREE.Mesh {
  return malla(
    [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1],
    // Sentido antihorario visto desde arriba: normal +Y para el raycast
    // de `crearConsultaSuelo`.
    [0, 2, 1, 0, 3, 2],
    material,
  );
}

function crearEscenario(
  partes: readonly {
    readonly tipo: TipoElemento;
    readonly objeto: THREE.Object3D;
    readonly colision?: boolean;
  }[],
): Escenario {
  const modelo = new THREE.Group();
  const elementos: ElementoEscenario[] = partes.map(({ tipo, objeto, colision }) => {
    modelo.add(objeto);
    return { objeto, tipo, colision: colision ?? false, altura: 0 };
  });
  return {
    ruta: 'prueba',
    modelo,
    elementos,
    porTipo: (tipo) => elementos.filter((elemento) => elemento.tipo === tipo),
    colisionables: elementos.filter((elemento) => elemento.colision),
  };
}

function crearEscenarioBase(): Escenario {
  const materialTronco = new THREE.MeshBasicMaterial();
  materialTronco.name = 'tronco';
  const materialHoja = new THREE.MeshBasicMaterial();
  materialHoja.name = 'hoja_1';

  const arbol = new THREE.Group();
  arbol.add(rectangulo(-5.3, -4.7, -5.3, -4.7, 1.2, materialTronco)); // tronco
  arbol.add(rectangulo(-5.5, -4.5, 4.5, 5.5, 3, materialHoja)); // copa

  return crearEscenario([
    { tipo: 'terreno', objeto: rectangulo(-10, 10, -10, 10, 1), colision: true },
    { tipo: 'agua', objeto: rectangulo(-100, 100, -100, 100, 0) },
    { tipo: 'rio', objeto: rectangulo(-2, 2, -10, 10, 1.5) },
    { tipo: 'roca', objeto: rectangulo(4.5, 5.5, 4.5, 5.5, 1.2), colision: true },
    { tipo: 'arbol', objeto: arbol, colision: true },
  ]);
}

describe('crearValidadorUbicacionCofre', () => {
  it('acota el terreno, da su altura y acepta tierra transitable lejos de agua y obstáculos', () => {
    const validador = crearValidadorUbicacionCofre(crearEscenarioBase());

    expect(validador.limites).toEqual({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
    expect(validador.altura(6, 0)).toBe(1);
    expect(validador.esValida(6, 0)).toBe(true);
    // La copa del árbol no bloquea: solo el tronco.
    expect(validador.esValida(-5, 5)).toBe(true);
  });

  it('rechaza río, mar, exterior y puntos demasiado cerca del agua', () => {
    const validador = crearValidadorUbicacionCofre(crearEscenarioBase());

    expect(validador.esValida(0, 0)).toBe(false); // cauce del río
    expect(validador.esValida(-1.5, 7)).toBe(false); // río lejos del puente
    expect(validador.esValida(100, 0)).toBe(false); // mar
    expect(validador.esValida(0, 20)).toBe(false); // exterior del terreno
    // Margen de orilla de los cofres (CONFIG.cofres.margenOrilla = 0,4 m).
    expect(validador.esValida(2.5, 0)).toBe(true);
    expect(validador.esValida(2.38, 0)).toBe(false);

    // El validador del salvavidas usa un margen menor (0,35 m): el mismo
    // punto lejano al cauce le vale, pero al cofre no.
    const salvavidas = crearValidadorUbicacionSalvavidas(crearEscenarioBase());
    expect(salvavidas.esValida(2.38, 0)).toBe(true);
    expect(CONFIG.cofres.margenOrilla).toBeGreaterThan(
      CONFIG.objetos.salvavidas.margenOrilla,
    );
  });

  it('rechaza obstáculos colisionables (roca y tronco) con el margen de los cofres', () => {
    const escenario = crearEscenarioBase();
    const validador = crearValidadorUbicacionCofre(escenario);

    expect(validador.esValida(5, 5)).toBe(false); // dentro de la roca
    expect(validador.esValida(5, 3.86)).toBe(false); // a 0,64 m < margen 0,7 m
    expect(validador.esValida(5, 3)).toBe(true); // a 1,5 m de la roca
    expect(validador.esValida(-5, -5)).toBe(false); // dentro del tronco

    // El salvavidas tiene margen 0,6 m: a 0,64 m sí le vale.
    const salvavidas = crearValidadorUbicacionSalvavidas(escenario);
    expect(salvavidas.esValida(5, 3.86)).toBe(true);
    expect(CONFIG.cofres.margenObstaculo).toBeGreaterThan(
      CONFIG.objetos.salvavidas.margenObstaculo,
    );
  });

  it('respeta márgenes personalizados de obstáculo y de orilla', () => {
    const escenario = crearEscenarioBase();
    const permisivo = crearValidadorUbicacionCofre(escenario, {
      margenObstaculo: 0.1,
      margenOrilla: 0.1,
    });

    expect(permisivo.esValida(5, 3.86)).toBe(true);
    expect(permisivo.esValida(2.38, 0)).toBe(true);

    const estricto = crearValidadorUbicacionCofre(escenario, {
      margenObstaculo: 2,
      margenOrilla: 2,
    });
    expect(estricto.esValida(5, 3)).toBe(false); // a 1,5 m < 2 m
    expect(estricto.esValida(2.5, 0)).toBe(false); // a 0,5 m < 2 m
    expect(estricto.esValida(6, 0)).toBe(true);
  });

  it('valida los márgenes recibidos', () => {
    const escenario = crearEscenarioBase();
    expect(() =>
      crearValidadorUbicacionCofre(escenario, { margenObstaculo: -0.1 }),
    ).toThrow(/margenObstaculo/);
    expect(() =>
      crearValidadorUbicacionCofre(escenario, { margenObstaculo: Number.NaN }),
    ).toThrow(/margenObstaculo/);
    expect(() =>
      crearValidadorUbicacionCofre(escenario, { margenOrilla: -0.1 }),
    ).toThrow(/margenOrilla/);
    expect(() =>
      crearValidadorUbicacionCofre(escenario, { margenOrilla: Number.POSITIVE_INFINITY }),
    ).toThrow(/margenOrilla/);
  });

  it('lanza un error si el escenario no tiene mallas de terreno', () => {
    const escenario = crearEscenario([
      { tipo: 'agua', objeto: rectangulo(-100, 100, -100, 100, 0) },
    ]);
    expect(() => crearValidadorUbicacionCofre(escenario)).toThrow(/terreno/);
  });
});
