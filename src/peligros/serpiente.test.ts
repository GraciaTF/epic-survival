import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import {
  elegirObjetivoSerpiente,
  resolverAtaqueSerpiente,
  victimaSerpiente,
} from './serpiente';
import type { ParticipantePeligro } from './tipos';

/*
 * Pruebas de la lógica pura de la serpiente gigante (docs/diseno.md §3.5):
 *
 * - al empezar el aviso se elige equiprobablemente un participante como
 *   objetivo; sin participantes no se consume azar;
 * - la sombra queda fijada en el punto del objetivo, pero al impactar la
 *   serpiente engulle a la víctima MÁS CERCANA a ese punto dentro del
 *   radio de ataque (como máximo una), ignorando la altura y ganando el
 *   primero en caso de empate;
 * - quien se aleja a tiempo se libra y otro cercano puede ser atrapado;
 * - los radios inválidos se rechazan.
 */

function participante(
  id: string,
  x: number,
  z: number,
  y = 0,
): ParticipantePeligro {
  return { id, x, y, z };
}

describe('elegirObjetivoSerpiente', () => {
  it('elige equiprobablemente entre los participantes activos', () => {
    const a = participante('a', 0, 0);
    const b = participante('b', 1, 0);
    const c = participante('c', 2, 0);
    const participantes = [a, b, c];

    expect(elegirObjetivoSerpiente(participantes, () => 0)).toBe(a);
    expect(elegirObjetivoSerpiente(participantes, () => 0.34)).toBe(b);
    expect(elegirObjetivoSerpiente(participantes, () => 0.66)).toBe(b);
    expect(elegirObjetivoSerpiente(participantes, () => 0.67)).toBe(c);
    expect(elegirObjetivoSerpiente(participantes, () => 1)).toBe(c);

    // Barrido uniforme: cada participante recibe un tercio de los valores.
    const recuento: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 300; i++) {
      const elegido = elegirObjetivoSerpiente(participantes, () => (i + 0.5) / 300);
      if (elegido !== null) {
        recuento[elegido.id] = (recuento[elegido.id] ?? 0) + 1;
      }
    }
    expect(recuento).toEqual({ a: 100, b: 100, c: 100 });
  });

  it('devuelve null sin consumir azar si no hay participantes', () => {
    let llamadas = 0;
    const elegido = elegirObjetivoSerpiente([], () => {
      llamadas++;
      return 0.5;
    });
    expect(elegido).toBeNull();
    expect(llamadas).toBe(0);
  });

  it('propaga errores de un generador no finito', () => {
    expect(() =>
      elegirObjetivoSerpiente([participante('a', 0, 0)], () => Number.NaN),
    ).toThrow(/no finito/);
  });
});

describe('victimaSerpiente', () => {
  const punto = { x: 0, z: 0 };

  it('elige la víctima más cercana dentro del radio ignorando la altura', () => {
    const lejos = participante('lejos', 1.5, 0, 0);
    const cerca = participante('cerca', 0.5, 0, 12);
    const media = participante('media', 0, -1, -8);
    const fuera = participante('fuera', 5, 0);

    expect(victimaSerpiente(punto, [lejos, media, cerca, fuera], 1.7)).toBe(cerca);
  });

  it('en empate gana el primero de la lista recibida', () => {
    const primero = participante('primero', 1, 0);
    const segundo = participante('segundo', -1, 0);
    expect(victimaSerpiente(punto, [primero, segundo], 2)).toBe(primero);
    expect(victimaSerpiente(punto, [segundo, primero], 2)).toBe(segundo);
  });

  it('incluye el borde del radio y no muta la lista', () => {
    const borde = participante('borde', 1.7, 0);
    const apenas = participante('apenas', 0, 1.7001);
    const participantes = [apenas, borde];
    expect(victimaSerpiente(punto, participantes, 1.7)).toBe(borde);
    expect(participantes).toEqual([apenas, borde]);
  });

  it('devuelve null si nadie está dentro del radio o no hay participantes', () => {
    expect(victimaSerpiente(punto, [], 1.7)).toBeNull();
    expect(
      victimaSerpiente(punto, [participante('lejos', 2, 0)], 1.7),
    ).toBeNull();
    expect(
      victimaSerpiente(punto, [participante('lejos', 0, -2)], 1.7),
    ).toBeNull();
  });

  it('con radio 0 solo atrapa a quien esté exactamente en el punto', () => {
    const exacto = participante('exacto', 0, 0, 3);
    const casi = participante('casi', 0.001, 0);
    expect(victimaSerpiente(punto, [casi, exacto], 0)).toBe(exacto);
    expect(victimaSerpiente(punto, [casi], 0)).toBeNull();
  });

  it('rechaza radios negativos o no finitos', () => {
    const p = participante('p', 0, 0);
    expect(() => victimaSerpiente(punto, [p], -0.1)).toThrow(/radio de ataque/);
    expect(() => victimaSerpiente(punto, [p], Number.NaN)).toThrow(/radio de ataque/);
    expect(() =>
      victimaSerpiente(punto, [p], Number.POSITIVE_INFINITY),
    ).toThrow(/radio de ataque/);
    expect(() =>
      victimaSerpiente(punto, [p], Number.NEGATIVE_INFINITY),
    ).toThrow(/radio de ataque/);
  });
});

describe('resolverAtaqueSerpiente', () => {
  it('sin punto de ataque no daña a nadie', () => {
    expect(
      resolverAtaqueSerpiente(null, [participante('a', 0, 0)]),
    ).toBeNull();
  });

  it('usa el radio de ataque configurado por defecto', () => {
    const radio = CONFIG.peligros.serpiente.radioAtaque;
    expect(radio).toBeGreaterThan(0);
    const punto = { x: 0, z: 0 };
    const dentro = participante('dentro', radio, 0);
    const fuera = participante('fuera', radio + 0.01, 0);

    expect(resolverAtaqueSerpiente(punto, [fuera, dentro])).toBe(dentro);
    expect(resolverAtaqueSerpiente(punto, [fuera])).toBeNull();
  });

  it('permite sobrescribir el radio y esquiva al objetivo que se aleja', () => {
    const puntoSombra = { x: 0, z: 0 };
    const alejado = participante('objetivo', 20, 0);
    const otro = participante('otro', 1.5, 0);
    // El objetivo se aleja y otro participante queda cerca de la sombra.
    expect(
      resolverAtaqueSerpiente(puntoSombra, [alejado, otro], 1.7),
    ).toBe(otro);

    // Con un radio menor que la distancia de todos, no atrapa a nadie.
    expect(
      resolverAtaqueSerpiente(puntoSombra, [alejado, otro], 1),
    ).toBeNull();
  });
});
