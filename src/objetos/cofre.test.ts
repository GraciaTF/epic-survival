import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, Protector, Suceso } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import { Cofre, sortearUbicacionCofre } from './cofre';
import type {
  LimitesXZ,
  OpcionesSorteoUbicacion,
  ParticipantePosicion,
} from './cofre';

/*
 * Pruebas de la lógica pura de los cofres que ocultan los objetos
 * protectores:
 * - el sorteo de ubicación es determinista con generador inyectado,
 *   aleatorio con semillas distintas, usa rejilla de respaldo y falla
 *   si no existe ninguna ubicación válida;
 * - cada cofre guarda un contenido, mantiene fija su ubicación durante
 *   la partida y empieza cerrado, sin portador y disponible;
 * - el primer contacto nuevo abre el cofre y revela el contenido, pero
 *   no lo entrega;
 * - permanecer dentro no cuenta: hace falta salir y volver a entrar;
 * - cualquier participante (jugador o bot) puede abrir y recoger;
 * - se procesa un solo contacto por paso y se respeta el orden de la
 *   lista de participantes;
 * - el borde del radio se incluye y justo fuera no hay contacto;
 * - tras recoger el contenido el cofre desaparece y no admite más
 *   contactos;
 * - reiniciarPartida vuelve a sortear, deja el cofre cerrado, sin
 *   portador y sin contactos previos;
 * - varios cofres conviven de forma independiente y la recogida se
 *   integra con las reglas, el HUD público y el inventario privado.
 */

const JUGADOR = 'jugador';
const NOMBRES = {
  [JUGADOR]: 'Leñador',
  'cpu-1': 'Boy Scout',
  'cpu-2': 'Safari',
};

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

function opcionesSorteo(
  aleatorio: () => number,
  esUbicacionValida: (x: number, z: number) => boolean = () => true,
): OpcionesSorteoUbicacion {
  return {
    limites: LIMITES,
    esUbicacionValida,
    aleatorio,
  };
}

function crearCofre(
  contenido: Protector,
  aleatorio: () => number,
  extra: { readonly radioContacto?: number } = {},
): Cofre {
  return new Cofre({
    contenido,
    ...opcionesSorteo(aleatorio),
    ...(extra.radioContacto !== undefined
      ? { radioContacto: extra.radioContacto }
      : {}),
  });
}

function partidaDeTres(): EstadoPartida {
  return crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
  });
}

describe('sortearUbicacionCofre', () => {
  it('usa el generador inyectado para sortear un punto dentro de los límites', () => {
    const generador = generadorGuionado([0.25, 0.75]);
    const ubicacion = sortearUbicacionCofre(opcionesSorteo(generador.aleatorio));

    expect(ubicacion).toEqual({ x: 2.5, z: 7.5 });
    expect(generador.llamadas()).toBe(2);
  });

  it('descarta puntos inválidos hasta encontrar uno que cumpla el predicado', () => {
    const generador = generadorGuionado([0.1, 0.1, 0.6, 0.5]);
    const ubicacion = sortearUbicacionCofre(
      opcionesSorteo(generador.aleatorio, (x) => x >= 5),
    );

    expect(ubicacion).toEqual({ x: 6, z: 5 });
    expect(generador.llamadas()).toBe(4);
  });

  it('es determinista con la misma semilla y varía con semillas distintas', () => {
    const valida = (x: number, z: number): boolean => x * x + z * z <= 25;
    const limites: LimitesXZ = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

    const a = sortearUbicacionCofre({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    const b = sortearUbicacionCofre({
      limites,
      esUbicacionValida: valida,
      aleatorio: crearGeneradorAleatorio(1234),
    });
    expect(a).toEqual(b);

    const posiciones = new Set<string>();
    for (let semilla = 1; semilla <= 30; semilla++) {
      const punto = sortearUbicacionCofre({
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
    const ubicacion = sortearUbicacionCofre({
      ...opcionesSorteo(
        generador.aleatorio,
        (x, z) => x >= 2 && x <= 2.5 && z >= 4 && z <= 4.5,
      ),
      intentosMaximos: 3,
      pasoRejilla: 1,
    });

    expect(ubicacion).toEqual({ x: 2, z: 4 });
  });

  it('lanza un error si no existe ninguna ubicación válida para el cofre', () => {
    expect(() =>
      sortearUbicacionCofre({
        ...opcionesSorteo(() => 0.5, () => false),
        intentosMaximos: 5,
        pasoRejilla: 5,
      }),
    ).toThrow(/ninguna ubicación válida para el cofre/);
  });

  it('valida los parámetros del sorteo', () => {
    expect(() =>
      sortearUbicacionCofre({
        ...opcionesSorteo(() => 0.5),
        limites: { minX: 10, maxX: 0, minZ: 0, maxZ: 10 },
      }),
    ).toThrow(/mínimo mayor que máximo/);
    expect(() =>
      sortearUbicacionCofre({ ...opcionesSorteo(() => 0.5), intentosMaximos: 0 }),
    ).toThrow(/intentosMaximos/);
    expect(() =>
      sortearUbicacionCofre({ ...opcionesSorteo(() => 0.5), pasoRejilla: 0 }),
    ).toThrow(/pasoRejilla/);
    expect(() =>
      sortearUbicacionCofre(opcionesSorteo(() => Number.NaN)),
    ).toThrow(/no finito/);
  });
});

describe('Cofre', () => {
  it('empieza cerrado, sin portador, con su contenido y una ubicación fija', () => {
    const cofre = crearCofre(
      'salvavidas',
      generadorGuionado([0.25, 0.5]).aleatorio,
    );

    expect(cofre.ubicacion).toEqual({ x: 2.5, z: 5 });
    expect(cofre.contenido).toBe('salvavidas');
    expect(cofre.estado).toBe('cerrado');
    expect(cofre.disponible).toBe(true);
    expect(cofre.portador).toBeNull();
    expect(cofre.radio).toBe(CONFIG.cofres.radioContacto);

    // Varios pasos con todos los participantes lejos no cambian nada.
    for (let paso = 0; paso < 4; paso++) {
      expect(
        cofre.actualizarContactos([
          { id: JUGADOR, x: 9, z: 9 },
          { id: 'cpu-1', x: 8, z: 2 },
        ]),
      ).toBeNull();
      expect(cofre.ubicacion).toEqual({ x: 2.5, z: 5 });
      expect(cofre.estado).toBe('cerrado');
      expect(cofre.disponible).toBe(true);
    }
  });

  it('valida el radio de contacto recibido', () => {
    expect(() =>
      crearCofre('casco', generadorGuionado([0.5, 0.5]).aleatorio, {
        radioContacto: -0.1,
      }),
    ).toThrow(/radioContacto/);
    expect(() =>
      crearCofre('casco', generadorGuionado([0.5, 0.5]).aleatorio, {
        radioContacto: Number.NaN,
      }),
    ).toThrow(/radioContacto/);

    const sinRadio = crearCofre(
      'botas',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 0 },
    );
    expect(sinRadio.radio).toBe(0);
    expect(
      sinRadio.actualizarContactos([{ id: 'cpu-1', x: 5, z: 5.001 }]),
    ).toBeNull();
    expect(
      sinRadio.actualizarContactos([{ id: 'cpu-1', x: 5, z: 5 }]),
    ).toEqual({ tipo: 'abierto', participante: 'cpu-1', contenido: 'botas' });
  });

  it('el primer contacto nuevo abre el cofre y revela su contenido sin entregarlo', () => {
    const cofre = crearCofre(
      'casco',
      generadorGuionado([0.5, 0.5]).aleatorio,
    );
    const { x, z } = cofre.ubicacion;

    const resultado = cofre.actualizarContactos([
      { id: JUGADOR, x: x + 0.3, z: z - 0.3 },
    ]);

    expect(resultado).toEqual({
      tipo: 'abierto',
      participante: JUGADOR,
      contenido: 'casco',
    });
    expect(cofre.estado).toBe('abierto');
    expect(cofre.portador).toBeNull();
    expect(cofre.disponible).toBe(true);
    expect(cofre.ubicacion).toEqual({ x, z });
  });

  it('permanecer dentro no recoge: hace falta salir y volver a entrar', () => {
    const cofre = crearCofre(
      'salvavidas',
      generadorGuionado([0.25, 0.25]).aleatorio,
      { radioContacto: 1 },
    );
    const { x, z } = cofre.ubicacion; // (2.5, 2.5)
    const dentro: ParticipantePosicion[] = [
      { id: JUGADOR, x: x + 0.3, z: z + 0.2 },
    ];
    const fuera: ParticipantePosicion[] = [{ id: JUGADOR, x: x + 5, z: z + 5 }];

    expect(cofre.actualizarContactos(dentro)).toEqual({
      tipo: 'abierto',
      participante: JUGADOR,
      contenido: 'salvavidas',
    });

    // Sigue dentro en varios pasos (incluso moviéndose dentro del radio).
    expect(cofre.actualizarContactos(dentro)).toBeNull();
    expect(
      cofre.actualizarContactos([{ id: JUGADOR, x: x + 0.7, z: z + 0.7 }]),
    ).toBeNull();
    expect(cofre.actualizarContactos(dentro)).toBeNull();
    expect(cofre.estado).toBe('abierto');
    expect(cofre.portador).toBeNull();
    expect(cofre.disponible).toBe(true);

    // Sale: no hay contacto.
    expect(cofre.actualizarContactos(fuera)).toBeNull();
    expect(cofre.estado).toBe('abierto');

    // Vuelve a entrar: ahora sí recoge el contenido.
    expect(cofre.actualizarContactos(dentro)).toEqual({
      tipo: 'recogido',
      participante: JUGADOR,
      objeto: 'salvavidas',
    });
    expect(cofre.estado).toBe('recogido');
    expect(cofre.disponible).toBe(false);
    expect(cofre.portador).toBe(JUGADOR);
  });

  it('cualquier participante puede abrir y recoger: también un bot o uno distinto al que abrió', () => {
    const { x, z } = { x: 5, z: 5 };

    // Un jugador abre y un bot recoge tras salir y entrar.
    const abiertoPorJugador = crearCofre(
      'casco',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    expect(
      abiertoPorJugador.actualizarContactos([{ id: JUGADOR, x, z }]),
    ).toEqual({ tipo: 'abierto', participante: JUGADOR, contenido: 'casco' });
    expect(
      abiertoPorJugador.actualizarContactos([{ id: JUGADOR, x: x + 5, z }]),
    ).toBeNull();
    expect(
      abiertoPorJugador.actualizarContactos([{ id: 'cpu-2', x, z }]),
    ).toEqual({ tipo: 'recogido', participante: 'cpu-2', objeto: 'casco' });
    expect(abiertoPorJugador.portador).toBe('cpu-2');

    // Un bot abre y el jugador humano recoge.
    const abiertoPorBot = crearCofre(
      'botas',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    expect(
      abiertoPorBot.actualizarContactos([{ id: 'cpu-1', x, z }]),
    ).toEqual({ tipo: 'abierto', participante: 'cpu-1', contenido: 'botas' });
    expect(
      abiertoPorBot.actualizarContactos([{ id: 'cpu-1', x: x - 5, z }]),
    ).toBeNull();
    expect(
      abiertoPorBot.actualizarContactos([{ id: JUGADOR, x, z }]),
    ).toEqual({ tipo: 'recogido', participante: JUGADOR, objeto: 'botas' });
    expect(abiertoPorBot.portador).toBe(JUGADOR);

    // El bot que abrió sale y entra otro bot distinto: también recoge.
    const recogidoPorOtroBot = crearCofre(
      'salvavidas',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    expect(
      recogidoPorOtroBot.actualizarContactos([{ id: 'cpu-1', x, z }]),
    ).toEqual({
      tipo: 'abierto',
      participante: 'cpu-1',
      contenido: 'salvavidas',
    });
    expect(
      recogidoPorOtroBot.actualizarContactos([{ id: 'cpu-1', x: x + 5, z }]),
    ).toBeNull();
    expect(
      recogidoPorOtroBot.actualizarContactos([{ id: 'cpu-2', x, z }]),
    ).toEqual({
      tipo: 'recogido',
      participante: 'cpu-2',
      objeto: 'salvavidas',
    });
  });

  it('procesa un solo contacto por paso y respeta el orden de prioridad de la lista', () => {
    const cofre = crearCofre(
      'salvavidas',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    const { x, z } = cofre.ubicacion;

    // Dos participantes nuevos entran a la vez estando cerrado: solo el
    // primero de la lista abre el cofre.
    const entradaSimultanea: ParticipantePosicion[] = [
      { id: 'cpu-2', x: x + 0.2, z },
      { id: JUGADOR, x: x, z: z + 0.2 },
    ];
    expect(cofre.actualizarContactos(entradaSimultanea)).toEqual({
      tipo: 'abierto',
      participante: 'cpu-2',
      contenido: 'salvavidas',
    });
    expect(cofre.estado).toBe('abierto');

    // Ambos permanecen dentro en el paso siguiente: el segundo no recoge
    // porque su contacto ya se había registrado al entrar.
    expect(cofre.actualizarContactos(entradaSimultanea)).toBeNull();
    expect(cofre.estado).toBe('abierto');
    expect(cofre.portador).toBeNull();

    // Salen los dos y vuelven a entrar: ahora el primero de la lista es el
    // jugador, que recoge el contenido.
    const fuera: ParticipantePosicion[] = [
      { id: 'cpu-2', x: x + 5, z },
      { id: JUGADOR, x, z: z + 5 },
    ];
    expect(cofre.actualizarContactos(fuera)).toBeNull();
    expect(
      cofre.actualizarContactos([
        { id: JUGADOR, x, z },
        { id: 'cpu-2', x: x + 0.2, z },
      ]),
    ).toEqual({
      tipo: 'recogido',
      participante: JUGADOR,
      objeto: 'salvavidas',
    });
    expect(cofre.portador).toBe(JUGADOR);
    expect(cofre.estado).toBe('recogido');
  });

  it('incluye el borde exacto del radio y rechaza justo fuera', () => {
    const cofre = crearCofre(
      'botas',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    const { x, z } = cofre.ubicacion;

    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: x + 1.001, z }]),
    ).toBeNull();
    expect(cofre.estado).toBe('cerrado');

    // Distancia horizontal exactamente igual al radio: es contacto.
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: x + 1, z }]),
    ).toEqual({ tipo: 'abierto', participante: 'cpu-1', contenido: 'botas' });
    expect(cofre.estado).toBe('abierto');

    // En diagonal, a 1 m exacto (0.6, 0.8), también cuenta.
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: x + 5, z }]),
    ).toBeNull();
    expect(
      cofre.actualizarContactos([{ id: JUGADOR, x: x + 0.6, z: z + 0.8 }]),
    ).toEqual({ tipo: 'recogido', participante: JUGADOR, objeto: 'botas' });
  });

  it('se recoge una sola vez y después ya no admite contactos', () => {
    const cofre = crearCofre(
      'casco',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    );
    const { x, z } = cofre.ubicacion;

    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x, z }]),
    ).toEqual({ tipo: 'abierto', participante: 'cpu-1', contenido: 'casco' });
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: x + 5, z }]),
    ).toBeNull();
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x, z }]),
    ).toEqual({ tipo: 'recogido', participante: 'cpu-1', objeto: 'casco' });

    // Aunque entren otros participantes (o salga y vuelva a entrar), el
    // cofre ya desapareció y no produce más contactos.
    expect(
      cofre.actualizarContactos([
        { id: JUGADOR, x, z },
        { id: 'cpu-2', x, z },
      ]),
    ).toBeNull();
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: x + 5, z }]),
    ).toBeNull();
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x, z }]),
    ).toBeNull();
    expect(cofre.estado).toBe('recogido');
    expect(cofre.disponible).toBe(false);
    expect(cofre.portador).toBe('cpu-1');
  });

  it('reiniciarPartida vuelve a sortear, cierra el cofre y borra los contactos previos', () => {
    const generador = generadorGuionado([0.25, 0.5, 0.75, 0.25]);
    const cofre = crearCofre('casco', generador.aleatorio, {
      radioContacto: 1,
    });
    const { x, z } = cofre.ubicacion; // (2.5, 5)

    // Abre y recoge el contenido.
    expect(cofre.actualizarContactos([{ id: JUGADOR, x, z }])).toEqual({
      tipo: 'abierto',
      participante: JUGADOR,
      contenido: 'casco',
    });
    expect(cofre.actualizarContactos([{ id: JUGADOR, x: x + 5, z }])).toBeNull();
    expect(cofre.actualizarContactos([{ id: JUGADOR, x, z }])).toEqual({
      tipo: 'recogido',
      participante: JUGADOR,
      objeto: 'casco',
    });

    const nueva = cofre.reiniciarPartida();
    expect(nueva).toEqual({ x: 7.5, z: 2.5 });
    expect(cofre.ubicacion).toEqual({ x: 7.5, z: 2.5 });
    expect(cofre.estado).toBe('cerrado');
    expect(cofre.disponible).toBe(true);
    expect(cofre.portador).toBeNull();
    expect(cofre.contenido).toBe('casco');

    // No hay contactos previos: si alguien está dentro de la nueva
    // ubicación en el primer paso, el cofre se abre con normalidad.
    expect(
      cofre.actualizarContactos([{ id: JUGADOR, x: nueva.x, z: nueva.z }]),
    ).toEqual({ tipo: 'abierto', participante: JUGADOR, contenido: 'casco' });
  });

  it('reiniciarPartida mientras está abierto lo deja cerrado y sin portador', () => {
    const generador = generadorGuionado([0.5, 0.25, 0.25, 0.75]);
    const cofre = crearCofre('botas', generador.aleatorio, {
      radioContacto: 1,
    });
    const { x, z } = cofre.ubicacion; // (5, 2.5)

    expect(cofre.actualizarContactos([{ id: 'cpu-1', x, z }])).toEqual({
      tipo: 'abierto',
      participante: 'cpu-1',
      contenido: 'botas',
    });
    expect(cofre.estado).toBe('abierto');

    const nueva = cofre.reiniciarPartida();
    expect(nueva).toEqual({ x: 2.5, z: 7.5 });
    expect(cofre.estado).toBe('cerrado');
    expect(cofre.portador).toBeNull();
    expect(cofre.disponible).toBe(true);

    // El mismo participante que estaba dentro antes no tiene contacto
    // residual en la nueva ubicación: el primer paso allí abre el cofre.
    expect(
      cofre.actualizarContactos([{ id: 'cpu-1', x: nueva.x, z: nueva.z }]),
    ).toEqual({ tipo: 'abierto', participante: 'cpu-1', contenido: 'botas' });
  });

  it('varios cofres conviven de forma independiente y se integran con reglas, HUD público e inventario privado', () => {
    const cofreSalvavidas = crearCofre(
      'salvavidas',
      generadorGuionado([0.25, 0.25]).aleatorio,
      { radioContacto: 1 },
    ); // (2.5, 2.5)
    const cofreCasco = crearCofre(
      'casco',
      generadorGuionado([0.5, 0.5]).aleatorio,
      { radioContacto: 1 },
    ); // (5, 5)
    const cofreBotas = crearCofre(
      'botas',
      generadorGuionado([0.75, 0.75]).aleatorio,
      { radioContacto: 1 },
    ); // (7.5, 7.5)
    const cofres = [cofreSalvavidas, cofreCasco, cofreBotas] as const;

    // Paso 1: cada participante está junto a un cofre distinto; se abren
    // los tres a la vez, cada uno con el primero de la lista que entra.
    const paso1: ParticipantePosicion[] = [
      { id: JUGADOR, x: 2.5, z: 2.5 },
      { id: 'cpu-1', x: 5, z: 5 },
      { id: 'cpu-2', x: 7.5, z: 7.5 },
    ];
    const aperturas = cofres.map((cofre) => cofre.actualizarContactos(paso1));
    expect(aperturas).toEqual([
      { tipo: 'abierto', participante: JUGADOR, contenido: 'salvavidas' },
      { tipo: 'abierto', participante: 'cpu-1', contenido: 'casco' },
      { tipo: 'abierto', participante: 'cpu-2', contenido: 'botas' },
    ]);
    for (const cofre of cofres) {
      expect(cofre.estado).toBe('abierto');
      expect(cofre.portador).toBeNull();
      expect(cofre.disponible).toBe(true);
    }

    // Paso 2: todos se alejan de los cofres; siguen abiertos y sin portador.
    const lejos: ParticipantePosicion[] = [
      { id: JUGADOR, x: -20, z: -20 },
      { id: 'cpu-1', x: -20, z: -20 },
      { id: 'cpu-2', x: -20, z: -20 },
    ];
    expect(cofres.map((cofre) => cofre.actualizarContactos(lejos))).toEqual([
      null,
      null,
      null,
    ]);

    // Paso 3: cada participante entra en un cofre distinto del que abrió;
    // cualquiera puede recoger un cofre ya abierto.
    const paso3: ParticipantePosicion[] = [
      { id: JUGADOR, x: 7.5, z: 7.5 }, // botas (abierto por cpu-2)
      { id: 'cpu-1', x: 2.5, z: 2.5 }, // salvavidas (abierto por jugador)
      { id: 'cpu-2', x: 5, z: 5 }, // casco (abierto por cpu-1)
    ];
    const recogidas = cofres.map((cofre) => cofre.actualizarContactos(paso3));
    expect(recogidas).toEqual([
      { tipo: 'recogido', participante: 'cpu-1', objeto: 'salvavidas' },
      { tipo: 'recogido', participante: 'cpu-2', objeto: 'casco' },
      { tipo: 'recogido', participante: JUGADOR, objeto: 'botas' },
    ]);
    expect(cofreSalvavidas.portador).toBe('cpu-1');
    expect(cofreCasco.portador).toBe('cpu-2');
    expect(cofreBotas.portador).toBe(JUGADOR);
    for (const cofre of cofres) {
      expect(cofre.estado).toBe('recogido');
      expect(cofre.disponible).toBe(false);
    }

    // Traducir las recogidas a sucesos `adquirido` y aplicarlos en reglas.
    const sucesos: Suceso[] = recogidas.flatMap((resultado) =>
      resultado !== null && resultado.tipo === 'recogido'
        ? [
            {
              tipo: 'adquirido' as const,
              participante: resultado.participante,
              objeto: resultado.objeto,
            },
          ]
        : [],
    );
    const resultadoReglas = actualizarPartida(partidaDeTres(), sucesos);
    expect(resultadoReglas.efectos).toEqual([
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'cpu-2', objeto: 'casco' },
      { tipo: 'adquirido', participante: JUGADOR, objeto: 'botas' },
    ]);
    const estado = resultadoReglas.estado;
    expect(
      estado.participantes.find((p) => p.id === JUGADOR)?.protectores,
    ).toEqual(['botas']);
    expect(
      estado.participantes.find((p) => p.id === 'cpu-1')?.protectores,
    ).toEqual(['salvavidas']);
    expect(
      estado.participantes.find((p) => p.id === 'cpu-2')?.protectores,
    ).toEqual(['casco']);

    // HUD público: solo participantes/vidas, sin inventario ni protectores.
    const hud = crearVistaHud(estado, { idJugador: JUGADOR, nombres: NOMBRES });
    expect(Object.keys(hud)).toEqual(['participantes']);
    expect(hud).not.toHaveProperty('portadorSalvavidas');
    expect(hud).not.toHaveProperty('portadorCasco');
    expect(hud).not.toHaveProperty('portadorBotas');
    for (const participante of hud.participantes) {
      expect(participante).not.toHaveProperty('inventario');
      expect(participante).not.toHaveProperty('tieneSalvavidas');
      expect(participante).not.toHaveProperty('tieneCasco');
      expect(participante).not.toHaveProperty('tieneBotas');
      expect(JSON.stringify(participante)).not.toMatch(
        /salvavidas|casco|botas|inventario/i,
      );
    }
    expect(hud.participantes.map((p) => p.descripcion)).toEqual([
      'Leñador (TÚ): 3 de 3 vidas',
      'Boy Scout (CPU): 3 de 3 vidas',
      'Safari (CPU): 3 de 3 vidas',
    ]);

    // Inventario privado: cada jugador local ve solo lo suyo.
    expect(
      crearVistaInventarioPrivado(estado, {
        idJugador: JUGADOR,
        nombres: NOMBRES,
      }),
    ).toMatchObject({
      nombre: 'Leñador',
      objetos: ['botas'],
      etiquetas: ['Botas'],
      vacio: false,
    });
    expect(
      crearVistaInventarioPrivado(estado, {
        idJugador: 'cpu-1',
        nombres: NOMBRES,
      }),
    ).toMatchObject({ nombre: 'Boy Scout', objetos: ['salvavidas'] });
    expect(
      crearVistaInventarioPrivado(estado, {
        idJugador: 'cpu-2',
        nombres: NOMBRES,
      }),
    ).toMatchObject({ nombre: 'Safari', objetos: ['casco'] });

    // Los protectores adquiridos actúan según las reglas: el casco se
    // consume ante un árbol, el salvavidas protege del río sin gastarse y
    // las botas no evitan perder una vida en el río.
    const conPeligros = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-2', peligro: 'arbol' },
      { tipo: 'peligro', participante: JUGADOR, peligro: 'rio' },
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'rio' },
    ]);
    expect(conPeligros.efectos).toEqual([
      { tipo: 'protegido', participante: 'cpu-2', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-2', objeto: 'casco' },
      {
        tipo: 'perderVida',
        participante: JUGADOR,
        peligro: 'rio',
        vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
      },
      { tipo: 'protegido', participante: 'cpu-1', por: 'salvavidas', peligro: 'rio' },
    ]);
    const estadoFinal = conPeligros.estado;
    expect(
      crearVistaInventarioPrivado(estadoFinal, {
        idJugador: 'cpu-2',
        nombres: NOMBRES,
      }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(
      crearVistaInventarioPrivado(estadoFinal, {
        idJugador: JUGADOR,
        nombres: NOMBRES,
      }).objetos,
    ).toEqual(['botas']);
    expect(
      crearVistaInventarioPrivado(estadoFinal, {
        idJugador: 'cpu-1',
        nombres: NOMBRES,
      }).objetos,
    ).toEqual(['salvavidas']);

    const hudFinal = crearVistaHud(estadoFinal, {
      idJugador: JUGADOR,
      nombres: NOMBRES,
    });
    expect(
      hudFinal.participantes.find((p) => p.id === JUGADOR)?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(
      hudFinal.participantes.find((p) => p.id === 'cpu-1')?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales);
    expect(
      hudFinal.participantes.find((p) => p.id === 'cpu-2')?.vidas,
    ).toBe(CONFIG.reglas.vidasIniciales);
  });
});
