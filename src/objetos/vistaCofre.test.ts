import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';
import { VistaBotas } from './vistaBotas';
import { VistaCasco } from './vistaCasco';
import { VistaCofre, crearModeloCofre } from './vistaCofre';
import type { VistaContenidoCofre } from './vistaCofre';
import { VistaSalvavidas } from './vistaSalvavidas';

/*
 * Pruebas de la vista 3D de los cofres:
 * - todos los cofres comparten el mismo modelo cerrado, sin pistas de su
 *   contenido (maderas, refuerzos, cerradura y tapa articulada);
 * - el contenido se coloca en la escena pero permanece oculto hasta que
 *   la lógica abre el cofre;
 * - `abrir()` revela el contenido y la tapa se anima suavemente hasta su
 *   ángulo máximo; el contenido solo se anima cuando el cofre está abierto;
 * - `retirar()` saca de la escena cofre y contenido, es idempotente y
 *   deja de animar cualquier cosa;
 * - `colocarEn` recoloca el cofre cerrado y con el contenido oculto;
 * - la interfaz `VistaContenidoCofre` encaja con las vistas reales de
 *   salvavidas, casco y botas sin duplicar lógica.
 */

function crearContenidoFalso(): {
  readonly vista: VistaContenidoCofre;
  readonly actualizaciones: number[];
  readonly estado: {
    retiros: number;
    colocaciones: number;
    ultimaPosicion: Coordenadas | null;
  };
} {
  const objeto = new THREE.Group();
  objeto.name = 'contenido-falso';
  const actualizaciones: number[] = [];
  const estado = {
    retiros: 0,
    colocaciones: 0,
    ultimaPosicion: null as Coordenadas | null,
  };
  const vista: VistaContenidoCofre = {
    objeto,
    colocarEn(contenedor, posicion) {
      estado.colocaciones++;
      estado.ultimaPosicion = { ...posicion };
      objeto.position.set(posicion.x, posicion.y, posicion.z);
      objeto.visible = true;
      contenedor.add(objeto);
    },
    retirar() {
      estado.retiros++;
      objeto.removeFromParent();
      objeto.visible = false;
    },
    actualizar(dt) {
      actualizaciones.push(dt);
    },
  };
  return { vista, actualizaciones, estado };
}

function nombresDeMallas(raiz: THREE.Object3D): string[] {
  const nombres: string[] = [];
  raiz.traverse((objeto) => {
    if (objeto instanceof THREE.Mesh) {
      nombres.push(objeto.name);
    }
  });
  return nombres.sort();
}

describe('crearModeloCofre', () => {
  it('crea un cofre de madera con refuerzos, cerradura y tapa articulada', () => {
    const modelo = crearModeloCofre();

    expect(modelo.name).toBe('cofre');
    expect(nombresDeMallas(modelo)).toEqual([
      'cofre-banda-derecha',
      'cofre-banda-izquierda',
      'cofre-base',
      'cofre-cerradura',
      'cofre-tapa-banda-derecha',
      'cofre-tapa-banda-izquierda',
      'cofre-tapa-madera',
    ]);
    const tapa = modelo.getObjectByName('cofre-tapa');
    expect(tapa).toBeInstanceOf(THREE.Group);
    expect(tapa?.rotation.x).toBe(0);

    const base = modelo.getObjectByName('cofre-base');
    expect(base).toBeInstanceOf(THREE.Mesh);
    if (base instanceof THREE.Mesh) {
      base.geometry.computeBoundingBox();
      const caja = base.geometry.boundingBox;
      expect(caja).not.toBeNull();
      if (caja !== null) {
        expect(caja.max.x - caja.min.x).toBeCloseTo(CONFIG.cofres.ancho, 6);
        expect(caja.max.y - caja.min.y).toBeCloseTo(CONFIG.cofres.alto, 6);
        expect(caja.max.z - caja.min.z).toBeCloseTo(CONFIG.cofres.fondo, 6);
      }
    }
  });

  it('todos los cofres son idénticos y no revelan el contenido', () => {
    const primero = crearModeloCofre();
    const segundo = crearModeloCofre();

    expect(nombresDeMallas(primero)).toEqual(nombresDeMallas(segundo));
    let hijosPrimero = 0;
    let hijosSegundo = 0;
    primero.traverse(() => hijosPrimero++);
    segundo.traverse(() => hijosSegundo++);
    expect(hijosPrimero).toBe(hijosSegundo);

    // Ningún nombre del modelo delata salvavidas, casco o botas.
    const nombres: string[] = [];
    primero.traverse((objeto) => nombres.push(objeto.name));
    expect(nombres.join(' ')).not.toMatch(/salvavidas|casco|botas|protector/i);
    expect(nombres.every((nombre) => nombre.startsWith('cofre'))).toBe(true);
  });
});

describe('VistaCofre', () => {
  const POSICION: Coordenadas = { x: 2, y: 1, z: 3 };

  it('se construye cerrado, en su posición y con el contenido oculto', () => {
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);

    expect(vista.objeto.name).toBe('cofre');
    expect(vista.posicion).toEqual(POSICION);
    expect(vista.disponible).toBe(true);
    expect(vista.abierto).toBe(false);
    expect(vista.progresoApertura).toBe(0);
    expect(vista.anguloTapa).toBeCloseTo(0, 12);
    expect(vista.contenidoVisible).toBe(false);
    expect(contenido.vista.objeto.visible).toBe(false);
  });

  it('coloca cofre y contenido en la escena, pero el contenido sigue oculto', () => {
    const escena = new THREE.Scene();
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);

    vista.colocarEn(escena, POSICION);

    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.vista.objeto);
    expect(contenido.estado.colocaciones).toBe(1);
    expect(contenido.estado.ultimaPosicion).toEqual({
      x: POSICION.x,
      y: POSICION.y + CONFIG.cofres.alturaContenido,
      z: POSICION.z,
    });
    expect(contenido.vista.objeto.visible).toBe(false);
    expect(vista.contenidoVisible).toBe(false);
    expect(vista.disponible).toBe(true);
    expect(vista.abierto).toBe(false);
    expect(vista.posicion).toEqual(POSICION);
  });

  it('abre la tapa con animación suave y revela el contenido', () => {
    const escena = new THREE.Scene();
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);
    vista.colocarEn(escena, POSICION);

    // Cofre cerrado: animar no mueve la tapa ni anima el contenido.
    vista.actualizar(0.2);
    expect(vista.progresoApertura).toBe(0);
    expect(vista.anguloTapa).toBeCloseTo(0, 12);
    expect(contenido.actualizaciones).toEqual([]);

    vista.abrir();
    expect(vista.abierto).toBe(true);
    expect(vista.contenidoVisible).toBe(true);
    expect(contenido.vista.objeto.visible).toBe(true);
    // La apertura es progresiva: aún no se ha llamado a `actualizar`.
    expect(vista.progresoApertura).toBe(0);
    expect(vista.anguloTapa).toBeCloseTo(0, 12);

    // Mitad de la duración: progreso 0,5 y curva suave 0,5.
    const mitad = CONFIG.cofres.duracionApertura / 2;
    vista.actualizar(mitad);
    expect(vista.progresoApertura).toBeCloseTo(0.5, 6);
    expect(vista.anguloTapa).toBeCloseTo(-0.5 * CONFIG.cofres.anguloApertura, 6);
    expect(vista.abierto).toBe(true);
    expect(contenido.actualizaciones).toEqual([mitad]);

    // Otra mitad: se completa la apertura y se anima el contenido.
    vista.actualizar(mitad);
    expect(vista.progresoApertura).toBe(1);
    expect(vista.anguloTapa).toBeCloseTo(-CONFIG.cofres.anguloApertura, 6);
    expect(contenido.actualizaciones).toHaveLength(2);

    // Pasos posteriores: la tapa permanece abierta y el contenido sigue
    // animándose; `abrir()` es idempotente y no reinicia la animación.
    vista.abrir();
    expect(vista.progresoApertura).toBe(1);
    expect(vista.anguloTapa).toBeCloseTo(-CONFIG.cofres.anguloApertura, 6);
    vista.actualizar(0.3);
    expect(vista.progresoApertura).toBe(1);
    expect(vista.anguloTapa).toBeCloseTo(-CONFIG.cofres.anguloApertura, 6);
    expect(contenido.actualizaciones).toHaveLength(3);

    // dt no positivo no anima nada.
    const llamadasAntes = contenido.actualizaciones.length;
    vista.actualizar(0);
    vista.actualizar(-0.2);
    expect(vista.progresoApertura).toBe(1);
    expect(contenido.actualizaciones).toHaveLength(llamadasAntes);
  });

  it('retirar saca cofre y contenido de la escena, deja de animar y es idempotente', () => {
    const escena = new THREE.Scene();
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);
    vista.colocarEn(escena, POSICION);
    vista.abrir();
    vista.actualizar(CONFIG.cofres.duracionApertura);
    expect(vista.abierto).toBe(true);

    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(escena.children).not.toContain(contenido.vista.objeto);
    expect(vista.objeto.visible).toBe(false);
    expect(contenido.vista.objeto.visible).toBe(false);
    expect(vista.disponible).toBe(false);
    expect(vista.abierto).toBe(false);
    expect(vista.progresoApertura).toBe(0);
    expect(vista.anguloTapa).toBeCloseTo(0, 12);
    expect(vista.contenidoVisible).toBe(false);
    expect(contenido.estado.retiros).toBe(1);

    // Ya retirado: no anima ni revela aunque se llame a abrir/actualizar.
    const actualizacionesAntes = contenido.actualizaciones.length;
    vista.abrir();
    vista.actualizar(0.5);
    expect(vista.abierto).toBe(false);
    expect(vista.disponible).toBe(false);
    expect(vista.contenidoVisible).toBe(false);
    expect(contenido.vista.objeto.visible).toBe(false);
    expect(vista.progresoApertura).toBe(0);
    expect(contenido.actualizaciones).toHaveLength(actualizacionesAntes);

    // Segunda retirada: sigue retirado y fuera de la escena.
    vista.retirar();
    expect(vista.disponible).toBe(false);
    expect(vista.abierto).toBe(false);
    expect(vista.objeto.visible).toBe(false);
    expect(escena.children).not.toContain(vista.objeto);
    expect(escena.children).not.toContain(contenido.vista.objeto);
  });

  it('colocarEn recoloca el cofre cerrado, con la tapa bajada y el contenido oculto', () => {
    const escena = new THREE.Scene();
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);
    vista.colocarEn(escena, POSICION);
    vista.abrir();
    vista.actualizar(CONFIG.cofres.duracionApertura);
    vista.objeto.rotation.y = 1.2;

    const nueva: Coordenadas = { x: -4, y: 2, z: 6 };
    vista.colocarEn(escena, nueva);

    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.vista.objeto);
    expect(vista.objeto.visible).toBe(true);
    expect(vista.disponible).toBe(true);
    expect(vista.abierto).toBe(false);
    expect(vista.progresoApertura).toBe(0);
    expect(vista.anguloTapa).toBeCloseTo(0, 12);
    expect(vista.objeto.rotation.y).toBe(0);
    expect(vista.posicion).toEqual(nueva);
    expect(vista.contenidoVisible).toBe(false);
    expect(contenido.vista.objeto.visible).toBe(false);
    expect(contenido.estado.ultimaPosicion).toEqual({
      x: nueva.x,
      y: nueva.y + CONFIG.cofres.alturaContenido,
      z: nueva.z,
    });
  });

  it('se recoloca tras retirar en una nueva partida y vuelve a abrirse', () => {
    const escena = new THREE.Scene();
    const contenido = crearContenidoFalso();
    const vista = new VistaCofre(POSICION, contenido.vista);
    vista.colocarEn(escena, POSICION);
    vista.retirar();
    expect(vista.disponible).toBe(false);

    const nueva: Coordenadas = { x: 7, y: 0.5, z: -3 };
    vista.colocarEn(escena, nueva);
    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.vista.objeto);
    expect(vista.disponible).toBe(true);
    expect(vista.abierto).toBe(false);
    expect(vista.contenidoVisible).toBe(false);

    vista.abrir();
    expect(vista.abierto).toBe(true);
    expect(vista.contenidoVisible).toBe(true);
    expect(contenido.vista.objeto.visible).toBe(true);
    vista.actualizar(CONFIG.cofres.duracionApertura);
    expect(vista.progresoApertura).toBe(1);
    expect(contenido.actualizaciones).toHaveLength(1);
  });

  it('funciona sin contenido (solo la vista del cofre)', () => {
    const escena = new THREE.Scene();
    const vista = new VistaCofre(POSICION);

    vista.colocarEn(escena, POSICION);
    expect(escena.children).toContain(vista.objeto);
    expect(vista.contenidoVisible).toBe(false);

    vista.abrir();
    expect(vista.abierto).toBe(true);
    expect(vista.contenidoVisible).toBe(false);

    vista.actualizar(CONFIG.cofres.duracionApertura);
    expect(vista.progresoApertura).toBe(1);
    expect(vista.anguloTapa).toBeCloseTo(-CONFIG.cofres.anguloApertura, 6);

    vista.retirar();
    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.disponible).toBe(false);
  });

  it('reutiliza las vistas reales de salvavidas, casco y botas como contenido', () => {
    const creadores: readonly ((
      posicion: Coordenadas,
    ) => VistaContenidoCofre)[] = [
      (posicion) => new VistaSalvavidas(posicion),
      (posicion) => new VistaCasco(posicion),
      (posicion) => new VistaBotas(posicion),
    ];

    for (const crearContenido of creadores) {
      const escena = new THREE.Scene();
      const posicion: Coordenadas = { x: 1, y: 2, z: 3 };
      const contenido = crearContenido(posicion);
      const vista = new VistaCofre(posicion, contenido);
      vista.colocarEn(escena, posicion);

      expect(escena.children).toContain(vista.objeto);
      expect(escena.children).toContain(contenido.objeto);
      expect(contenido.objeto.visible).toBe(false);
      expect(vista.contenidoVisible).toBe(false);

      // Cerrado no anima el objeto.
      const rotacionCerrada = contenido.objeto.rotation.y;
      vista.actualizar(0.2);
      expect(contenido.objeto.rotation.y).toBe(rotacionCerrada);

      // Abierto: el contenido se revela y anima con la vista propia de
      // cada objeto (giro y balanceo).
      vista.abrir();
      expect(contenido.objeto.visible).toBe(true);
      expect(vista.contenidoVisible).toBe(true);
      vista.actualizar(0.5);
      expect(contenido.objeto.rotation.y).toBeGreaterThan(rotacionCerrada);

      vista.retirar();
      expect(escena.children).not.toContain(vista.objeto);
      expect(escena.children).not.toContain(contenido.objeto);
      expect(contenido.objeto.visible).toBe(false);

      // Recolocación para una nueva partida: vuelve oculto y se reabre.
      vista.colocarEn(escena, posicion);
      expect(escena.children).toContain(vista.objeto);
      expect(escena.children).toContain(contenido.objeto);
      expect(contenido.objeto.visible).toBe(false);
      vista.abrir();
      expect(contenido.objeto.visible).toBe(true);
      vista.retirar();
    }
  });
});
