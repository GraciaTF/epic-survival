import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Suceso } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import { Salvavidas, sortearUbicacionSalvavidas } from './salvavidas';
import type { LimitesXZ, OpcionesSorteoUbicacion } from './salvavidas';
import { VistaSalvavidas, crearModeloSalvavidas } from './vistaSalvavidas';

/*
 * Pruebas del salvavidas como objeto protector:
 * - el sorteo de ubicación es único, determinista con generador
 *   inyectado, aleatorio con semillas distintas y siempre devuelve un
 *   punto que cumple el predicado de validez;
 * - si el azar no acierta, la rejilla de respaldo encuentra una
 *   ubicación válida; si no existe ninguna, lanza un error;
 * - la instancia `Salvavidas` mantiene fija la posición durante la
 *   partida, permite una única recogida por el jugador o un bot, y
 *   vuelve a sortear la ubicación al reiniciar la partida;
 * - la recogida se traduce en un suceso `adquirido` que las reglas
 *   convierten en inventario; el inventario privado del portador lo
 *   muestra y el HUD público no expone protectores;
 * - el salvavidas protege del río y del tsunami sin consumirse y no
 *   protege de otros peligros;
 * - la vista Three.js contiene el flotador con bandas, se retira de la
 *   escena al recogerlo y se puede recolocar en una nueva partida.
 */

const LIMITES: LimitesXZ = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };

/** Generador guionado que devuelve los valores indicados en orden. */
function generadorGuionado(valores: readonly number[]): {
  aleatorio: () => number;
  llamadas: () => number;
} {
  let indice = 0;
  return {
    aleatorio: () => {
      const valor = valores[indice] ?? 0;
      indice++;
      return valor;
    },
    llamadas: () => indice,
  };
}

function opcionesBase(
  aleatorio: () => number,
  esUbicacionValida: (x: number, z: number) => boolean = () => true,
): OpcionesSorteoUbicacion {
  return {
    limites: LIMITES,
    esUbicacionValida,
    aleatorio,
  };
}

describe('sortearUbicacionSalvavidas', () => {
  it('usa el generador inyectado para sortear un punto dentro de los límites', () => {
    const generador = generadorGuionado([0.25, 0.75]);
    const ubicacion = sortearUbicacionSalvavidas(opcionesBase(generador.aleatorio));

    expect(ubicacion).toEqual({ x: 2.5, z: 7.5 });
    expect(generador.llamadas()).toBe(2);
  });

  it('descarta puntos inválidos hasta encontrar uno que cumpla el predicado', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.6, 0.5]);
    const ubicacion = sortearUbicacionSalvavidas(
      opcionesBase(generador.aleatorio, (x) => x >= 5),
    );

    expect(ubicacion).toEqual({ x: 6, z: 5 });
    expect(generador.llamadas()).toBe(4);
  });

  it('es determinista con la misma semilla y varía con semillas distintas', () => {
    const valida = (x: number, z: number): boolean => x * x + z * z <= 25;
    const limites: LimitesXZ = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

    const a = sortearUbicacionSalvavidas({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    const b = sortearUbicacionSalvavidas({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    expect(a).toEqual(b);

    const posiciones = new Set<string>();
    for (let semilla = 1; semilla <= 30; semilla++) {
      const punto = sortearUbicacionSalvavidas({
        limites,
        esUbicacionValida: valida,
        aleatorio: crearGeneradorAleatorio(semilla),
      });
      expect(valida(punto.x, punto.z)).toBe(true);
      expect(punto.x).toBeGreaterThanOrEqual(-10);
      expect(punto.x).toBeLessThanOrEqual(10);
      expect(punto.z).toBeGreaterThanOrEqual(-10);
      expect(punto.z).toBeLessThanOrEqual(10);
      posiciones.add(`${punto.x.toFixed(6)},${punto.z.toFixed(6)}`);
    }
    expect(posiciones.size).toBeGreaterThan(1);
  });

  it('usa la rejilla de respaldo si el azar no encuentra ningún punto válido', () => {
    // Solo es válida la esquina (2, 4) de la rejilla de paso 1.
    const generador = generadorGuionado([]);
    const ubicacion = sortearUbicacionSalvavidas({
      ...opcionesBase(
        generador.aleatorio,
        (x, z) => x >= 2 && x <= 2.5 && z >= 4 && z <= 4.5,
      ),
      intentosMaximos: 3,
      pasoRejilla: 1,
    });

    expect(ubicacion).toEqual({ x: 2, z: 4 });
  });

  it('lanza un error si no existe ninguna ubicación válida', () => {
    expect(() =>
      sortearUbicacionSalvavidas({
        ...opcionesBase(() => 0.5, () => false),
        intentosMaximos: 5,
        pasoRejilla: 5,
      }),
    ).toThrow(/ninguna ubicación válida/);
  });

  it('valida los parámetros del sorteo', () => {
    expect(() =>
      sortearUbicacionSalvavidas({
        ...opcionesBase(() => 0.5),
        limites: { minX: 10, maxX: 0, minZ: 0, maxZ: 10 },
      }),
    ).toThrow(/mínimo mayor que máximo/);
    expect(() =>
      sortearUbicacionSalvavidas({ ...opcionesBase(() => 0.5), intentosMaximos: 0 }),
    ).toThrow(/intentosMaximos/);
    expect(() =>
      sortearUbicacionSalvavidas({ ...opcionesBase(() => 0.5), pasoRejilla: 0 }),
    ).toThrow(/pasoRejilla/);
    expect(() => sortearUbicacionSalvavidas(opcionesBase(() => Number.NaN))).toThrow(/no finito/);
  });
});

describe('Salvavidas', () => {
  it('es un único objeto con posición fija durante la partida', () => {
    const salvavidas = new Salvavidas(opcionesBase(generadorGuionado([0.2, 0.3]).aleatorio));
    const ubicacionInicial = salvavidas.ubicacion;

    expect(ubicacionInicial).toEqual({ x: 2, z: 3 });
    expect(salvavidas.disponible).toBe(true);
    expect(salvavidas.portador).toBeNull();

    // Varios pasos con participantes lejos no cambian su posición.
    for (let paso = 0; paso < 5; paso++) {
      expect(
        salvavidas.detectarRecogida([{ id: 'jugador', x: 9, z: 9 }]),
      ).toBeNull();
      expect(salvavidas.ubicacion).toEqual(ubicacionInicial);
      expect(salvavidas.disponible).toBe(true);
    }
  });

  it('se recoge una sola vez por el primer participante dentro del radio (jugador o bot)', () => {
    const salvavidas = new Salvavidas({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 1,
    });
    const { x, z } = salvavidas.ubicacion;

    // Fuera del radio: no lo recoge nadie.
    expect(
      salvavidas.detectarRecogida([
        { id: 'jugador', x: x + 1.01, z },
        { id: 'cpu-1', x, z: z - 1.01 },
      ]),
    ).toBeNull();
    expect(salvavidas.disponible).toBe(true);

    // Un bot dentro del radio lo recoge; el segundo participante ya no.
    expect(
      salvavidas.detectarRecogida([
        { id: 'jugador', x: x + 5, z },
        { id: 'cpu-1', x, z: z + 0.99 },
        { id: 'cpu-2', x, z },
      ]),
    ).toBe('cpu-1');
    expect(salvavidas.disponible).toBe(false);
    expect(salvavidas.portador).toBe('cpu-1');

    // Segunda llamada (aunque otro participante esté encima): null.
    expect(salvavidas.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
    expect(salvavidas.portador).toBe('cpu-1');
  });

  it('admite justo el borde del radio de recogida', () => {
    const salvavidas = new Salvavidas({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 0.75,
    });
    const { x, z } = salvavidas.ubicacion;
    expect(salvavidas.detectarRecogida([{ id: 'jugador', x, z: z + 0.75 }])).toBe('jugador');
  });

  it('vuelve a sortear la ubicación y queda disponible en una nueva partida', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.9, 0.9]);
    const salvavidas = new Salvavidas(opcionesBase(generador.aleatorio));

    expect(salvavidas.ubicacion).toEqual({ x: 1, z: 1 });
    expect(salvavidas.detectarRecogida([{ id: 'jugador', x: 1, z: 1 }])).toBe('jugador');
    expect(salvavidas.disponible).toBe(false);

    const nuevaUbicacion = salvavidas.reiniciarPartida();
    expect(nuevaUbicacion).toEqual({ x: 9, z: 9 });
    expect(salvavidas.ubicacion).toEqual({ x: 9, z: 9 });
    expect(salvavidas.disponible).toBe(true);
    expect(salvavidas.portador).toBeNull();
    expect(salvavidas.detectarRecogida([{ id: 'cpu-1', x: 9, z: 9 }])).toBe('cpu-1');
  });

  it('recogida → reglas → inventario, HUD y protección sin consumo', () => {
    const salvavidas = new Salvavidas(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = salvavidas.ubicacion;
    const nombres = {
      jugador: 'Leñador',
      'cpu-1': 'Boy Scout',
      'cpu-2': 'Safari',
    };

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    // El jugador está lejos y el bot cpu-1 pisa el salvavidas.
    const recogidoPor = salvavidas.detectarRecogida([
      { id: 'jugador', x: x + 4, z },
      { id: 'cpu-1', x: x + 0.2, z: z - 0.2 },
    ]);
    expect(recogidoPor).toBe('cpu-1');

    const sucesos: Suceso[] =
      recogidoPor === null
        ? []
        : [{ tipo: 'adquirido', participante: recogidoPor, objeto: 'salvavidas' }];
    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;

    expect(resultado.efectos).toEqual([
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'salvavidas' },
    ]);
    const portador = estado.participantes.find((p) => p.id === 'cpu-1');
    expect(portador?.protectores).toEqual(['salvavidas']);

    const vista = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista.participantes.find((p) => p.id === 'cpu-1')?.descripcion).toBe(
      'Boy Scout (CPU): 3 de 3 vidas',
    );
    // El inventario privado del jugador local no revela el objeto del bot; el
    // del propio portador sí lo muestra.
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres }),
    ).toMatchObject({ objetos: ['salvavidas'], vacio: false });

    // Protege de río y tsunami sin perder vidas ni consumirse.
    const protegido = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'rio' },
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'tsunami' },
    ]);
    expect(protegido.efectos).toEqual([
      { tipo: 'protegido', participante: 'cpu-1', por: 'salvavidas', peligro: 'rio' },
      { tipo: 'protegido', participante: 'cpu-1', por: 'salvavidas', peligro: 'tsunami' },
    ]);
    const trasProteger = protegido.estado.participantes.find((p) => p.id === 'cpu-1');
    expect(trasProteger?.vidas).toBe(CONFIG.reglas.vidasIniciales);
    expect(trasProteger?.protectores).toContain('salvavidas');
    expect(
      crearVistaInventarioPrivado(protegido.estado, {
        idJugador: 'cpu-1',
        nombres,
      }).objetos,
    ).toEqual(['salvavidas']);

    // No protege de otros peligros y sigue sin consumirse.
    const otroPeligro = actualizarPartida(protegido.estado, [
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'fuego' },
    ]);
    const trasFuego = otroPeligro.estado.participantes.find((p) => p.id === 'cpu-1');
    expect(trasFuego?.vidas).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(trasFuego?.protectores).toContain('salvavidas');

    // Ya no queda salvavidas en el escenario para nadie más.
    expect(salvavidas.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
  });
});

describe('VistaSalvavidas', () => {
  it('crea un flotador con cuatro bandas rojas', () => {
    const modelo = crearModeloSalvavidas();
    expect(modelo.name).toBe('salvavidas');
    const mallas: THREE.Mesh[] = [];
    modelo.traverse((objeto) => {
      if (objeto instanceof THREE.Mesh) {
        mallas.push(objeto);
      }
    });
    expect(mallas).toHaveLength(5);
    expect(mallas.some((malla) => malla.name === 'salvavidas-flotador')).toBe(true);
    expect(
      mallas.filter((malla) => malla.name.startsWith('salvavidas-banda-')),
    ).toHaveLength(4);
  });

  it('se coloca sobre el terreno, se anima, se retira al recogerlo y se recoloca', () => {
    const escena = new THREE.Scene();
    const vista = new VistaSalvavidas({ x: 2, y: 1, z: 3 });
    escena.add(vista.objeto);

    expect(escena.children).toContain(vista.objeto);
    expect(vista.disponible).toBe(true);
    expect(vista.posicion.x).toBe(2);
    expect(vista.posicion.z).toBe(3);
    expect(vista.posicion.y).toBeCloseTo(
      1 + CONFIG.objetos.salvavidas.alturaVisual,
      6,
    );

    vista.actualizar(0.5);
    expect(vista.objeto.rotation.y).toBeGreaterThan(0);

    vista.retirar();
    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);
    expect(vista.disponible).toBe(false);

    const rotacionTrasRetirar = vista.objeto.rotation.y;
    vista.actualizar(0.5);
    expect(vista.objeto.rotation.y).toBe(rotacionTrasRetirar);

    vista.colocarEn(escena, { x: -4, y: 2, z: 6 });
    expect(escena.children).toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(true);
    expect(vista.disponible).toBe(true);
    expect(vista.posicion.x).toBe(-4);
    expect(vista.posicion.z).toBe(6);
    expect(vista.posicion.y).toBeCloseTo(
      2 + CONFIG.objetos.salvavidas.alturaVisual,
      6,
    );
  });

  it('al recogerlo desaparece de la escena', () => {
    const escena = new THREE.Scene();
    const salvavidas = new Salvavidas(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = salvavidas.ubicacion;
    const vista = new VistaSalvavidas({ x, y: 1, z });
    escena.add(vista.objeto);

    expect(salvavidas.detectarRecogida([{ id: 'jugador', x, z }])).toBe('jugador');
    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);
  });
});
