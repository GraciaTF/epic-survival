import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Peligro, Suceso } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import { Casco, sortearUbicacionCasco } from './casco';
import type { LimitesXZ, OpcionesSorteoUbicacion } from './casco';
import { Salvavidas } from './salvavidas';
import { VistaCasco, crearModeloCasco } from './vistaCasco';

/*
 * Pruebas del casco como segundo objeto protector:
 * - el sorteo de ubicación es único, determinista con generador
 *   inyectado, aleatorio con semillas distintas y siempre devuelve un
 *   punto que cumple el predicado de validez;
 * - si el azar no acierta, la rejilla de respaldo encuentra una
 *   ubicación válida; si no existe ninguna, lanza un error;
 * - la instancia `Casco` mantiene fija la posición durante la partida,
 *   permite una única recogida por el jugador o un bot, y vuelve a
 *   sortear la ubicación al reiniciar la partida;
 * - la recogida se traduce en un suceso `adquirido` que las reglas
 *   convierten en inventario; el inventario privado del portador lo
 *   muestra y el HUD público no expone protectores;
 * - el casco protege UNA vez de la caída de árbol, se consume y deja de
 *   aparecer en el inventario privado; no protege de río, tsunami ni
 *   otros peligros;
 * - convive con el salvavidas: cada uno protege de su peligro y el
 *   consumo del casco no afecta al salvavidas;
 * - la vista Three.js contiene cúpula, ala, franja y cresta, se anima,
 *   se retira de la escena al recogerlo y se puede recolocar.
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

function partidaDeTres(): ReturnType<typeof crearPartida> {
  return crearPartida({
    participantes: [
      { id: 'jugador', tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
  });
}

const NOMBRES = {
  jugador: 'Leñador',
  'cpu-1': 'Boy Scout',
  'cpu-2': 'Safari',
};

describe('sortearUbicacionCasco', () => {
  it('usa el generador inyectado para sortear un punto dentro de los límites', () => {
    const generador = generadorGuionado([0.25, 0.75]);
    const ubicacion = sortearUbicacionCasco(opcionesBase(generador.aleatorio));

    expect(ubicacion).toEqual({ x: 2.5, z: 7.5 });
    expect(generador.llamadas()).toBe(2);
  });

  it('descarta puntos inválidos hasta encontrar uno que cumpla el predicado', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.6, 0.5]);
    const ubicacion = sortearUbicacionCasco(
      opcionesBase(generador.aleatorio, (x) => x >= 5),
    );

    expect(ubicacion).toEqual({ x: 6, z: 5 });
    expect(generador.llamadas()).toBe(4);
  });

  it('es determinista con la misma semilla y varía con semillas distintas', () => {
    const valida = (x: number, z: number): boolean => x * x + z * z <= 25;
    const limites: LimitesXZ = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

    const a = sortearUbicacionCasco({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    const b = sortearUbicacionCasco({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    expect(a).toEqual(b);

    const posiciones = new Set<string>();
    for (let semilla = 1; semilla <= 30; semilla++) {
      const punto = sortearUbicacionCasco({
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
    const generador = generadorGuionado([]);
    const ubicacion = sortearUbicacionCasco({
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
      sortearUbicacionCasco({
        ...opcionesBase(() => 0.5, () => false),
        intentosMaximos: 5,
        pasoRejilla: 5,
      }),
    ).toThrow(/ninguna ubicación válida para el casco/);
  });

  it('valida los parámetros del sorteo', () => {
    expect(() =>
      sortearUbicacionCasco({
        ...opcionesBase(() => 0.5),
        limites: { minX: 10, maxX: 0, minZ: 0, maxZ: 10 },
      }),
    ).toThrow(/mínimo mayor que máximo/);
    expect(() =>
      sortearUbicacionCasco({ ...opcionesBase(() => 0.5), intentosMaximos: 0 }),
    ).toThrow(/intentosMaximos/);
    expect(() =>
      sortearUbicacionCasco({ ...opcionesBase(() => 0.5), pasoRejilla: 0 }),
    ).toThrow(/pasoRejilla/);
    expect(() => sortearUbicacionCasco(opcionesBase(() => Number.NaN))).toThrow(/no finito/);
  });
});

describe('Casco', () => {
  it('es un único objeto con posición fija durante la partida', () => {
    const casco = new Casco(opcionesBase(generadorGuionado([0.2, 0.3]).aleatorio));
    const ubicacionInicial = casco.ubicacion;

    expect(ubicacionInicial).toEqual({ x: 2, z: 3 });
    expect(casco.disponible).toBe(true);
    expect(casco.portador).toBeNull();

    // Varios pasos con participantes lejos no cambian su posición.
    for (let paso = 0; paso < 5; paso++) {
      expect(casco.detectarRecogida([{ id: 'jugador', x: 9, z: 9 }])).toBeNull();
      expect(casco.ubicacion).toEqual(ubicacionInicial);
      expect(casco.disponible).toBe(true);
    }
  });

  it('se recoge una sola vez por el primer participante dentro del radio (jugador o bot)', () => {
    const casco = new Casco({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 1,
    });
    const { x, z } = casco.ubicacion;

    // Fuera del radio: no lo recoge nadie.
    expect(
      casco.detectarRecogida([
        { id: 'jugador', x: x + 1.01, z },
        { id: 'cpu-1', x, z: z - 1.01 },
      ]),
    ).toBeNull();
    expect(casco.disponible).toBe(true);

    // Un bot dentro del radio lo recoge; el segundo participante ya no.
    expect(
      casco.detectarRecogida([
        { id: 'jugador', x: x + 5, z },
        { id: 'cpu-1', x, z: z + 0.99 },
        { id: 'cpu-2', x, z },
      ]),
    ).toBe('cpu-1');
    expect(casco.disponible).toBe(false);
    expect(casco.portador).toBe('cpu-1');

    // Segunda llamada (aunque otro participante esté encima): null.
    expect(casco.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
    expect(casco.portador).toBe('cpu-1');
  });

  it('también lo puede recoger el jugador humano', () => {
    const casco = new Casco(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = casco.ubicacion;

    expect(
      casco.detectarRecogida([
        { id: 'jugador', x: x - 0.4, z: z + 0.4 },
        { id: 'cpu-1', x, z },
      ]),
    ).toBe('jugador');
    expect(casco.disponible).toBe(false);
    expect(casco.portador).toBe('jugador');
  });

  it('admite justo el borde del radio de recogida', () => {
    const casco = new Casco({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 0.75,
    });
    const { x, z } = casco.ubicacion;
    expect(casco.detectarRecogida([{ id: 'jugador', x, z: z + 0.75 }])).toBe('jugador');
  });

  it('vuelve a sortear la ubicación y queda disponible en una nueva partida', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.9, 0.9]);
    const casco = new Casco(opcionesBase(generador.aleatorio));

    expect(casco.ubicacion).toEqual({ x: 1, z: 1 });
    expect(casco.detectarRecogida([{ id: 'jugador', x: 1, z: 1 }])).toBe('jugador');
    expect(casco.disponible).toBe(false);

    const nuevaUbicacion = casco.reiniciarPartida();
    expect(nuevaUbicacion).toEqual({ x: 9, z: 9 });
    expect(casco.ubicacion).toEqual({ x: 9, z: 9 });
    expect(casco.disponible).toBe(true);
    expect(casco.portador).toBeNull();
    expect(casco.detectarRecogida([{ id: 'cpu-1', x: 9, z: 9 }])).toBe('cpu-1');
  });

  it('recogida → reglas → inventario, HUD, protección única y consumo', () => {
    const casco = new Casco(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = casco.ubicacion;

    let estado = partidaDeTres();

    // El jugador está lejos y el bot cpu-1 pisa el casco.
    const recogidoPor = casco.detectarRecogida([
      { id: 'jugador', x: x + 4, z },
      { id: 'cpu-1', x: x + 0.2, z: z - 0.2 },
    ]);
    expect(recogidoPor).toBe('cpu-1');

    const sucesos: Suceso[] =
      recogidoPor === null
        ? []
        : [{ tipo: 'adquirido', participante: recogidoPor, objeto: 'casco' }];
    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;

    expect(resultado.efectos).toEqual([
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'casco' },
    ]);
    expect(estado.participantes.find((p) => p.id === 'cpu-1')?.protectores).toEqual(['casco']);

    const vista = crearVistaHud(estado, { idJugador: 'jugador', nombres: NOMBRES });
    expect(vista).not.toHaveProperty('portadorCasco');
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista.participantes.find((p) => p.id === 'cpu-1')?.descripcion).toBe(
      'Boy Scout (CPU): 3 de 3 vidas',
    );
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres: NOMBRES }),
    ).toMatchObject({
      objetos: ['casco'],
      etiquetas: ['Casco'],
      descripcion: 'Inventario de Boy Scout: Casco.',
    });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres: NOMBRES }),
    ).toMatchObject({ objetos: [], vacio: true });

    // Protege una vez de la caída de un árbol y se consume.
    const protegido = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'arbol' },
    ]);
    expect(protegido.efectos).toEqual([
      { tipo: 'protegido', participante: 'cpu-1', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-1', objeto: 'casco' },
    ]);
    const trasProteger = protegido.estado.participantes.find((p) => p.id === 'cpu-1');
    expect(trasProteger?.vidas).toBe(CONFIG.reglas.vidasIniciales);
    expect(trasProteger?.protectores).toEqual([]);

    const vistaTrasConsumo = crearVistaHud(protegido.estado, {
      idJugador: 'jugador',
      nombres: NOMBRES,
    });
    expect(vistaTrasConsumo).not.toHaveProperty('portadorCasco');
    const portadorTrasConsumo = vistaTrasConsumo.participantes.find((p) => p.id === 'cpu-1');
    expect(portadorTrasConsumo?.descripcion).toBe('Boy Scout (CPU): 3 de 3 vidas');
    expect(
      crearVistaInventarioPrivado(protegido.estado, {
        idJugador: 'cpu-1',
        nombres: NOMBRES,
      }),
    ).toMatchObject({ objetos: [], vacio: true, descripcion: 'Inventario de Boy Scout: sin objetos.' });

    // Segunda caída: ya sin casco, pierde una vida.
    const segundoArbol = actualizarPartida(protegido.estado, [
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'arbol' },
    ]);
    expect(segundoArbol.efectos).toEqual([
      { tipo: 'perderVida', participante: 'cpu-1', peligro: 'arbol', vidasRestantes: 2 },
    ]);
    expect(
      segundoArbol.estado.participantes.find((p) => p.id === 'cpu-1')?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales - 1);

    // Ya no queda casco en el escenario para nadie más.
    expect(casco.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
  });

  it('no protege de río, tsunami ni otros peligros', () => {
    const peligros: readonly Peligro[] = [
      'rio',
      'tsunami',
      'fuego',
      'tornado',
      'terremoto',
      'serpiente',
    ];
    for (const peligro of peligros) {
      const conCasco = actualizarPartida(partidaDeTres(), [
        { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
      ]).estado;
      const resultado = actualizarPartida(conCasco, [
        { tipo: 'peligro', participante: 'jugador', peligro },
      ]);

      expect(resultado.efectos).toEqual([
        {
          tipo: 'perderVida',
          participante: 'jugador',
          peligro,
          vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
        },
      ]);
      const jugador = resultado.estado.participantes.find((p) => p.id === 'jugador');
      expect(jugador?.vidas).toBe(CONFIG.reglas.vidasIniciales - 1);
      // El casco sigue intacto: solo se consume frente a `arbol`.
      expect(jugador?.protectores).toEqual(['casco']);
    }
  });

  it('convive con el salvavidas sin interferirse', () => {
    // Dos objetos únicos independientes con ubicaciones sorteadas distintas.
    const salvavidas = new Salvavidas(opcionesBase(generadorGuionado([0.2, 0.3]).aleatorio));
    const casco = new Casco(opcionesBase(generadorGuionado([0.7, 0.8]).aleatorio));
    expect(salvavidas.ubicacion).toEqual({ x: 2, z: 3 });
    expect(casco.ubicacion).toEqual({ x: 7, z: 8 });

    let estado = partidaDeTres();
    const recogeSalvavidas = salvavidas.detectarRecogida([
      { id: 'jugador', x: 2, z: 3 },
      { id: 'cpu-1', x: 7, z: 8 },
    ]);
    const recogeCasco = casco.detectarRecogida([
      { id: 'cpu-1', x: 7, z: 8 },
    ]);
    expect(recogeSalvavidas).toBe('jugador');
    expect(recogeCasco).toBe('cpu-1');

    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: recogeSalvavidas ?? '', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: recogeCasco ?? '', objeto: 'casco' },
    ]).estado;

    const vista = crearVistaHud(estado, { idJugador: 'jugador', nombres: NOMBRES });
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista).not.toHaveProperty('portadorCasco');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres: NOMBRES }).objetos,
    ).toEqual(['salvavidas']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres: NOMBRES }).objetos,
    ).toEqual(['casco']);

    // El salvavidas protege del río sin consumirse; el casco del árbol y se consume.
    const protegidos = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'arbol' },
    ]);
    expect(protegidos.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'rio' },
      { tipo: 'protegido', participante: 'cpu-1', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-1', objeto: 'casco' },
    ]);
    const trasProteger = crearVistaHud(protegidos.estado, {
      idJugador: 'jugador',
      nombres: NOMBRES,
    });
    expect(trasProteger).not.toHaveProperty('portadorSalvavidas');
    expect(trasProteger).not.toHaveProperty('portadorCasco');
    expect(trasProteger.participantes.find((p) => p.id === 'jugador')?.vidas).toBe(
      CONFIG.reglas.vidasIniciales,
    );
    expect(trasProteger.participantes.find((p) => p.id === 'cpu-1')?.vidas).toBe(
      CONFIG.reglas.vidasIniciales,
    );
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'jugador',
        nombres: NOMBRES,
      }).objetos,
    ).toEqual(['salvavidas']);
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'cpu-1',
        nombres: NOMBRES,
      }),
    ).toMatchObject({ objetos: [], vacio: true });

    // El salvavidas sigue protegiendo después del consumo del casco.
    const trasConsumo = actualizarPartida(protegidos.estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'tsunami' },
    ]);
    expect(trasConsumo.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'tsunami' },
    ]);
  });

  it('un mismo participante puede llevar ambos y consumir solo el casco', () => {
    let estado = actualizarPartida(partidaDeTres(), [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
    ]).estado;

    estado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
    ]).estado;
    estado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'arbol' },
    ]).estado;

    const jugador = estado.participantes.find((p) => p.id === 'jugador');
    expect(jugador?.vidas).toBe(CONFIG.reglas.vidasIniciales);
    expect(jugador?.protectores).toEqual(['salvavidas']);

    const trasTsunami = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'tsunami' },
    ]);
    expect(trasTsunami.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'tsunami' },
    ]);
  });
});

describe('VistaCasco', () => {
  it('crea una cúpula, un ala, una franja y una cresta', () => {
    const modelo = crearModeloCasco();
    expect(modelo.name).toBe('casco');
    const mallas: THREE.Mesh[] = [];
    modelo.traverse((objeto) => {
      if (objeto instanceof THREE.Mesh) {
        mallas.push(objeto);
      }
    });
    expect(mallas).toHaveLength(4);
    expect(mallas.map((malla) => malla.name).sort()).toEqual([
      'casco-ala',
      'casco-cresta',
      'casco-cupula',
      'casco-franja',
    ]);
  });

  it('se coloca sobre el terreno, se anima, se retira al recogerlo y se recoloca', () => {
    const escena = new THREE.Scene();
    const vista = new VistaCasco({ x: 2, y: 1, z: 3 });
    escena.add(vista.objeto);

    expect(escena.children).toContain(vista.objeto);
    expect(vista.disponible).toBe(true);
    expect(vista.posicion.x).toBe(2);
    expect(vista.posicion.z).toBe(3);
    expect(vista.posicion.y).toBeCloseTo(1 + CONFIG.objetos.casco.alturaVisual, 6);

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
    expect(vista.posicion.y).toBeCloseTo(2 + CONFIG.objetos.casco.alturaVisual, 6);
  });

  it('al recogerlo desaparece de la escena', () => {
    const escena = new THREE.Scene();
    const casco = new Casco(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = casco.ubicacion;
    const vista = new VistaCasco({ x, y: 1, z });
    escena.add(vista.objeto);

    expect(casco.detectarRecogida([{ id: 'jugador', x, z }])).toBe('jugador');
    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);
  });
});
