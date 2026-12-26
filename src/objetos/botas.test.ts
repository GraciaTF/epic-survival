import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import { Esprint } from '../nucleo/esprint';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Peligro, Suceso } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import {
  Botas,
  esperaSprintSegunProtectores,
  sincronizarEsprintParticipantes,
  sortearUbicacionBotas,
} from './botas';
import type { LimitesXZ, OpcionesSorteoUbicacion } from './botas';
import { Casco } from './casco';
import { Salvavidas } from './salvavidas';
import { VistaBotas, crearModeloBotas } from './vistaBotas';

/*
 * Pruebas de las botas de velocidad como tercer objeto protector:
 * - el sorteo de ubicación es único, determinista con generador
 *   inyectado, aleatorio con semillas distintas y siempre devuelve un
 *   punto que cumple el predicado de validez;
 * - si el azar no acierta, la rejilla de respaldo encuentra una
 *   ubicación válida; si no existe ninguna, lanza un error;
 * - la instancia `Botas` mantiene fija la posición durante la partida,
 *   permite una única recogida por el jugador o un bot, y vuelve a
 *   sortear la ubicación al reiniciar la partida;
 * - la recogida se traduce en un suceso `adquirido` que las reglas
 *   convierten en inventario; el inventario privado del portador las
 *   muestra y el HUD público no expone protectores;
 * - las botas no protegen de ningún peligro: su efecto es reducir la
 *   espera entre esprints de 5 a 3 s sin alterar la duración (1,5 s);
 * - jugador y bots reciben el efecto mediante la sincronización de la
 *   espera según su inventario, y al perderlas o en una nueva partida
 *   la espera vuelve a 5 s;
 * - conviven con el salvavidas y el casco (también en el mismo
 *   participante) sin interferirse;
 * - la vista Three.js contiene las dos botas (suela, pie, caña y
 *   franja por bota), se anima, se retira de la escena al recogerlas y
 *   se puede recolocar.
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

describe('sortearUbicacionBotas', () => {
  it('usa el generador inyectado para sortear un punto dentro de los límites', () => {
    const generador = generadorGuionado([0.25, 0.75]);
    const ubicacion = sortearUbicacionBotas(opcionesBase(generador.aleatorio));

    expect(ubicacion).toEqual({ x: 2.5, z: 7.5 });
    expect(generador.llamadas()).toBe(2);
  });

  it('descarta puntos inválidos hasta encontrar uno que cumpla el predicado', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.6, 0.5]);
    const ubicacion = sortearUbicacionBotas(
      opcionesBase(generador.aleatorio, (x) => x >= 5),
    );

    expect(ubicacion).toEqual({ x: 6, z: 5 });
    expect(generador.llamadas()).toBe(4);
  });

  it('es determinista con la misma semilla y varía con semillas distintas', () => {
    const valida = (x: number, z: number): boolean => x * x + z * z <= 25;
    const limites: LimitesXZ = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

    const a = sortearUbicacionBotas({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    const b = sortearUbicacionBotas({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    expect(a).toEqual(b);

    const posiciones = new Set<string>();
    for (let semilla = 1; semilla <= 30; semilla++) {
      const punto = sortearUbicacionBotas({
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
    const ubicacion = sortearUbicacionBotas({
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
      sortearUbicacionBotas({
        ...opcionesBase(() => 0.5, () => false),
        intentosMaximos: 5,
        pasoRejilla: 5,
      }),
    ).toThrow(/ninguna ubicación válida para el botas/);
  });

  it('valida los parámetros del sorteo', () => {
    expect(() =>
      sortearUbicacionBotas({
        ...opcionesBase(() => 0.5),
        limites: { minX: 10, maxX: 0, minZ: 0, maxZ: 10 },
      }),
    ).toThrow(/mínimo mayor que máximo/);
    expect(() =>
      sortearUbicacionBotas({ ...opcionesBase(() => 0.5), intentosMaximos: 0 }),
    ).toThrow(/intentosMaximos/);
    expect(() =>
      sortearUbicacionBotas({ ...opcionesBase(() => 0.5), pasoRejilla: 0 }),
    ).toThrow(/pasoRejilla/);
    expect(() => sortearUbicacionBotas(opcionesBase(() => Number.NaN))).toThrow(/no finito/);
  });
});

describe('Botas', () => {
  it('es un único objeto con posición fija durante la partida', () => {
    const botas = new Botas(opcionesBase(generadorGuionado([0.2, 0.3]).aleatorio));
    const ubicacionInicial = botas.ubicacion;

    expect(ubicacionInicial).toEqual({ x: 2, z: 3 });
    expect(botas.disponible).toBe(true);
    expect(botas.portador).toBeNull();

    // Varios pasos con participantes lejos no cambian su posición.
    for (let paso = 0; paso < 5; paso++) {
      expect(botas.detectarRecogida([{ id: 'jugador', x: 9, z: 9 }])).toBeNull();
      expect(botas.ubicacion).toEqual(ubicacionInicial);
      expect(botas.disponible).toBe(true);
    }
  });

  it('se recogen una sola vez por el primer participante dentro del radio (jugador o bot)', () => {
    const botas = new Botas({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 1,
    });
    const { x, z } = botas.ubicacion;

    // Fuera del radio: no las recoge nadie.
    expect(
      botas.detectarRecogida([
        { id: 'jugador', x: x + 1.01, z },
        { id: 'cpu-1', x, z: z - 1.01 },
      ]),
    ).toBeNull();
    expect(botas.disponible).toBe(true);

    // Un bot dentro del radio las recoge; el segundo participante ya no.
    expect(
      botas.detectarRecogida([
        { id: 'jugador', x: x + 5, z },
        { id: 'cpu-1', x, z: z + 0.99 },
        { id: 'cpu-2', x, z },
      ]),
    ).toBe('cpu-1');
    expect(botas.disponible).toBe(false);
    expect(botas.portador).toBe('cpu-1');

    // Segunda llamada (aunque otro participante esté encima): null.
    expect(botas.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
    expect(botas.portador).toBe('cpu-1');
  });

  it('también las puede recoger el jugador humano', () => {
    const botas = new Botas(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = botas.ubicacion;

    expect(
      botas.detectarRecogida([
        { id: 'jugador', x: x - 0.4, z: z + 0.4 },
        { id: 'cpu-1', x, z },
      ]),
    ).toBe('jugador');
    expect(botas.disponible).toBe(false);
    expect(botas.portador).toBe('jugador');
  });

  it('admite justo el borde del radio de recogida', () => {
    const botas = new Botas({
      ...opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio),
      radioRecogida: 0.75,
    });
    const { x, z } = botas.ubicacion;
    expect(botas.detectarRecogida([{ id: 'jugador', x, z: z + 0.75 }])).toBe('jugador');
  });

  it('vuelve a sortear la ubicación y queda disponible en una nueva partida', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.9, 0.9]);
    const botas = new Botas(opcionesBase(generador.aleatorio));

    expect(botas.ubicacion).toEqual({ x: 1, z: 1 });
    expect(botas.detectarRecogida([{ id: 'jugador', x: 1, z: 1 }])).toBe('jugador');
    expect(botas.disponible).toBe(false);

    const nuevaUbicacion = botas.reiniciarPartida();
    expect(nuevaUbicacion).toEqual({ x: 9, z: 9 });
    expect(botas.ubicacion).toEqual({ x: 9, z: 9 });
    expect(botas.disponible).toBe(true);
    expect(botas.portador).toBeNull();
    expect(botas.detectarRecogida([{ id: 'cpu-1', x: 9, z: 9 }])).toBe('cpu-1');
  });

  it('recogida → reglas → inventario y HUD muestran quién lleva las botas', () => {
    const botas = new Botas(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = botas.ubicacion;
    let estado = partidaDeTres();

    // El jugador está lejos y el bot cpu-1 pisa las botas.
    const recogidoPor = botas.detectarRecogida([
      { id: 'jugador', x: x + 4, z },
      { id: 'cpu-1', x: x + 0.2, z: z - 0.2 },
    ]);
    expect(recogidoPor).toBe('cpu-1');

    const sucesos: Suceso[] =
      recogidoPor === null
        ? []
        : [{ tipo: 'adquirido', participante: recogidoPor, objeto: 'botas' }];
    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;

    expect(resultado.efectos).toEqual([
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'botas' },
    ]);
    expect(estado.participantes.find((p) => p.id === 'cpu-1')?.protectores).toEqual([
      'botas',
    ]);

    const vista = crearVistaHud(estado, { idJugador: 'jugador', nombres: NOMBRES });
    expect(vista).not.toHaveProperty('portadorBotas');
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista).not.toHaveProperty('portadorCasco');
    const portador = vista.participantes.find((p) => p.id === 'cpu-1');
    expect(portador?.descripcion).toBe('Boy Scout (CPU): 3 de 3 vidas');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres: NOMBRES }),
    ).toMatchObject({
      objetos: ['botas'],
      etiquetas: ['Botas'],
      descripcion: 'Inventario de Boy Scout: Botas.',
    });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres: NOMBRES }),
    ).toMatchObject({ objetos: [], vacio: true });

    // Ya no quedan botas en el escenario para nadie más.
    expect(botas.detectarRecogida([{ id: 'cpu-2', x, z }])).toBeNull();
  });

  it('no protege de ningún peligro: solo reduce la espera del esprint', () => {
    const peligros: readonly Peligro[] = [
      'rio',
      'tsunami',
      'arbol',
      'fuego',
      'tornado',
      'terremoto',
      'serpiente',
    ];
    for (const peligro of peligros) {
      const conBotas = actualizarPartida(partidaDeTres(), [
        { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
      ]).estado;
      const resultado = actualizarPartida(conBotas, [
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
      // Las botas siguen intactas: no se consumen ni protegen.
      expect(jugador?.protectores).toEqual(['botas']);
    }
  });

  it('convive con el salvavidas y el casco sin interferirse', () => {
    // Tres objetos únicos independientes con ubicaciones sorteadas distintas.
    const salvavidas = new Salvavidas(opcionesBase(generadorGuionado([0.2, 0.3]).aleatorio));
    const casco = new Casco(opcionesBase(generadorGuionado([0.7, 0.8]).aleatorio));
    const botas = new Botas(opcionesBase(generadorGuionado([0.4, 0.6]).aleatorio));
    expect(salvavidas.ubicacion).toEqual({ x: 2, z: 3 });
    expect(casco.ubicacion).toEqual({ x: 7, z: 8 });
    expect(botas.ubicacion).toEqual({ x: 4, z: 6 });

    let estado = partidaDeTres();
    const recogeSalvavidas = salvavidas.detectarRecogida([
      { id: 'jugador', x: 2, z: 3 },
      { id: 'cpu-1', x: 4, z: 6 },
    ]);
    const recogeBotas = botas.detectarRecogida([
      { id: 'cpu-1', x: 4, z: 6 },
      { id: 'cpu-2', x: 7, z: 8 },
    ]);
    const recogeCasco = casco.detectarRecogida([{ id: 'cpu-2', x: 7, z: 8 }]);
    expect(recogeSalvavidas).toBe('jugador');
    expect(recogeBotas).toBe('cpu-1');
    expect(recogeCasco).toBe('cpu-2');

    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: recogeSalvavidas ?? '', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: recogeBotas ?? '', objeto: 'botas' },
      { tipo: 'adquirido', participante: recogeCasco ?? '', objeto: 'casco' },
    ]).estado;

    const vista = crearVistaHud(estado, { idJugador: 'jugador', nombres: NOMBRES });
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista).not.toHaveProperty('portadorBotas');
    expect(vista).not.toHaveProperty('portadorCasco');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres: NOMBRES }).objetos,
    ).toEqual(['salvavidas']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres: NOMBRES }).objetos,
    ).toEqual(['botas']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-2', nombres: NOMBRES }).objetos,
    ).toEqual(['casco']);

    // Cada protector actúa en su ámbito sin tocar los demás.
    const protegidos = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
      { tipo: 'peligro', participante: 'cpu-2', peligro: 'arbol' },
    ]);
    expect(protegidos.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'rio' },
      { tipo: 'protegido', participante: 'cpu-2', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-2', objeto: 'casco' },
    ]);
    const trasProteger = crearVistaHud(protegidos.estado, {
      idJugador: 'jugador',
      nombres: NOMBRES,
    });
    expect(trasProteger).not.toHaveProperty('portadorSalvavidas');
    expect(trasProteger).not.toHaveProperty('portadorBotas');
    expect(trasProteger).not.toHaveProperty('portadorCasco');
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
      }).objetos,
    ).toEqual(['botas']);
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'cpu-2',
        nombres: NOMBRES,
      }).objetos,
    ).toEqual([]);
  });

  it('un mismo participante puede llevar los tres protectores', () => {
    const estado = actualizarPartida(partidaDeTres(), [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
    ]).estado;
    const jugador = estado.participantes.find((p) => p.id === 'jugador');
    expect(jugador?.protectores).toEqual(['botas', 'salvavidas', 'casco']);

    const vista = crearVistaHud(estado, {
      idJugador: 'jugador',
      nombres: { jugador: 'Leñador' },
    });
    expect(vista).not.toHaveProperty('portadorBotas');
    expect(vista).not.toHaveProperty('portadorSalvavidas');
    expect(vista).not.toHaveProperty('portadorCasco');
    const inventario = crearVistaInventarioPrivado(estado, {
      idJugador: 'jugador',
      nombres: { jugador: 'Leñador' },
    });
    expect(inventario.objetos).toEqual(['botas', 'salvavidas', 'casco']);
    expect(inventario.etiquetas).toEqual(['Botas', 'Salvavidas', 'Casco']);
    expect(inventario.descripcion).toBe(
      'Inventario de Leñador: Botas, Salvavidas, Casco.',
    );
  });
});

describe('Efecto de las botas sobre el esprint de jugador y bots', () => {
  it('la espera es 5 s sin botas y 3 s con botas; la duración sigue siendo 1,5 s', () => {
    expect(esperaSprintSegunProtectores([])).toBe(CONFIG.entrada.esperaSprint);
    expect(esperaSprintSegunProtectores([])).toBe(5);
    expect(esperaSprintSegunProtectores(['salvavidas', 'casco'])).toBe(5);
    expect(esperaSprintSegunProtectores(['botas'])).toBe(CONFIG.reglas.esperaSprintConBotas);
    expect(esperaSprintSegunProtectores(['botas'])).toBe(3);
    expect(CONFIG.entrada.duracionSprint).toBe(1.5);
  });

  it('sincroniza la espera de todos los participantes al adquirir y al perder las botas', () => {
    // Temporizadores reales de esprint como los que usan Entrada y Bot.
    const esprints = new Map<string, Esprint>([
      ['jugador', new Esprint()],
      ['cpu-1', new Esprint()],
      ['cpu-2', new Esprint()],
    ]);
    const aplicar = (estado: ReturnType<typeof partidaDeTres>): void => {
      sincronizarEsprintParticipantes(estado, (participante, segundos) => {
        esprints.get(participante)?.fijarEsperaSprint(segundos);
      });
    };

    let estado = partidaDeTres();
    aplicar(estado);
    for (const esprint of esprints.values()) {
      expect(esprint.esperaConfigurada).toBe(5);
      expect(esprint.duracion).toBe(1.5);
    }

    // El bot cpu-1 recoge las botas: solo cambia SU espera.
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'botas' },
    ]).estado;
    aplicar(estado);
    expect(esprints.get('jugador')?.esperaConfigurada).toBe(5);
    expect(esprints.get('cpu-2')?.esperaConfigurada).toBe(5);
    expect(esprints.get('cpu-1')?.esperaConfigurada).toBe(3);
    expect(esprints.get('cpu-1')?.duracion).toBe(1.5);

    // El jugador recoge las botas: ahora ambos tienen espera de 3 s.
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
    ]).estado;
    aplicar(estado);
    expect(esprints.get('jugador')?.esperaConfigurada).toBe(3);
    expect(esprints.get('cpu-1')?.esperaConfigurada).toBe(3);
    expect(esprints.get('cpu-2')?.esperaConfigurada).toBe(5);

    // Nuevo estado sin botas (partida nueva o pérdida): vuelve a 5 s.
    const estadoSinBotas = partidaDeTres();
    aplicar(estadoSinBotas);
    for (const esprint of esprints.values()) {
      expect(esprint.esperaConfigurada).toBe(5);
      expect(esprint.duracion).toBe(1.5);
    }
  });

  it('el efecto se nota en el siguiente sprint: 3 s con botas frente a 5 s sin ellas', () => {
    const sinBotas = new Esprint();
    const conBotas = new Esprint();
    conBotas.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);

    expect(sinBotas.activar()).toBe(true);
    expect(conBotas.activar()).toBe(true);
    // La duración del esprint no cambia: 1,5 s en ambos casos.
    expect(sinBotas.restante).toBeCloseTo(1.5);
    expect(conBotas.restante).toBeCloseTo(1.5);
    expect(sinBotas.esperaRestante).toBeCloseTo(5);
    expect(conBotas.esperaRestante).toBeCloseTo(3);

    // A los 1,5 s termina el esprint y ambos siguen en espera.
    sinBotas.actualizar(1.5);
    conBotas.actualizar(1.5);
    expect(sinBotas.activo).toBe(false);
    expect(conBotas.activo).toBe(false);
    expect(sinBotas.disponible).toBe(false);
    expect(conBotas.disponible).toBe(false);

    // A los 3 s desde la activación solo el de botas puede volver a esprintar.
    sinBotas.actualizar(1.5);
    conBotas.actualizar(1.5);
    expect(sinBotas.disponible).toBe(false);
    expect(conBotas.disponible).toBe(true);
    expect(conBotas.activar()).toBe(true);
    expect(sinBotas.activar()).toBe(false);

    // A los 5 s el de sin botas también puede.
    sinBotas.actualizar(2);
    expect(sinBotas.disponible).toBe(true);
    expect(sinBotas.activar()).toBe(true);
  });

  it('cambiar la espera con botas no recalcula una espera ya en curso', () => {
    const esprint = new Esprint();
    expect(esprint.activar()).toBe(true);
    esprint.actualizar(1);
    const esperaEnCurso = esprint.esperaRestante;
    esprint.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
    expect(esprint.esperaRestante).toBe(esperaEnCurso);
    expect(esprint.esperaConfigurada).toBe(3);

    // Al terminar la espera en curso, la siguiente activación ya usa 3 s.
    esprint.actualizar(4);
    expect(esprint.disponible).toBe(true);
    expect(esprint.activar()).toBe(true);
    expect(esprint.esperaRestante).toBe(3);
  });

  it('reiniciar deja el temporizador sin espera ni esprint activo pero conserva la espera configurada', () => {
    const esprint = new Esprint();
    esprint.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
    expect(esprint.activar()).toBe(true);
    esprint.reiniciar();
    expect(esprint.activo).toBe(false);
    expect(esprint.esperaRestante).toBe(0);
    expect(esprint.disponible).toBe(true);
    expect(esprint.esperaConfigurada).toBe(3);
  });
});

describe('VistaBotas', () => {
  it('crea un par de botas con suela, pie, caña y franja por bota', () => {
    const modelo = crearModeloBotas();
    expect(modelo.name).toBe('botas');
    const mallas: THREE.Mesh[] = [];
    modelo.traverse((objeto) => {
      if (objeto instanceof THREE.Mesh) {
        mallas.push(objeto);
      }
    });
    expect(mallas).toHaveLength(8);
    expect(mallas.map((malla) => malla.name).sort()).toEqual([
      'botas-derecha-cana',
      'botas-derecha-franja',
      'botas-derecha-pie',
      'botas-derecha-suela',
      'botas-izquierda-cana',
      'botas-izquierda-franja',
      'botas-izquierda-pie',
      'botas-izquierda-suela',
    ]);
  });

  it('se coloca sobre el terreno, se anima, se retira al recogerlas y se recoloca', () => {
    const escena = new THREE.Scene();
    const vista = new VistaBotas({ x: 2, y: 1, z: 3 });
    escena.add(vista.objeto);

    expect(escena.children).toContain(vista.objeto);
    expect(vista.disponible).toBe(true);
    expect(vista.posicion.x).toBe(2);
    expect(vista.posicion.z).toBe(3);
    expect(vista.posicion.y).toBeCloseTo(1 + CONFIG.objetos.botas.alturaVisual, 6);

    const yInicial = vista.posicion.y;
    vista.actualizar(0.4);
    expect(vista.objeto.rotation.y).toBeGreaterThan(0);
    expect(vista.posicion.y).not.toBe(yInicial);

    vista.retirar();
    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);
    expect(vista.disponible).toBe(false);

    const rotacionTrasRetirar = vista.objeto.rotation.y;
    const yTrasRetirar = vista.posicion.y;
    vista.actualizar(0.5);
    expect(vista.objeto.rotation.y).toBe(rotacionTrasRetirar);
    expect(vista.posicion.y).toBe(yTrasRetirar);

    vista.colocarEn(escena, { x: -4, y: 2, z: 6 });
    expect(escena.children).toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(true);
    expect(vista.disponible).toBe(true);
    expect(vista.objeto.rotation.y).toBe(0);
    expect(vista.posicion.x).toBe(-4);
    expect(vista.posicion.z).toBe(6);
    expect(vista.posicion.y).toBeCloseTo(2 + CONFIG.objetos.botas.alturaVisual, 6);
  });

  it('al recogerlas desaparecen de la escena', () => {
    const escena = new THREE.Scene();
    const botas = new Botas(opcionesBase(generadorGuionado([0.5, 0.5]).aleatorio));
    const { x, z } = botas.ubicacion;
    const vista = new VistaBotas({ x, y: 1, z });
    escena.add(vista.objeto);

    expect(botas.detectarRecogida([{ id: 'jugador', x, z }])).toBe('jugador');
    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);
  });
});
