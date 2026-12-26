import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import {
  Terremoto,
  distanciaPuntoSegmentoXZ,
} from './terremoto';
import type { ArbolCaidiblePeligro, ParticipantePeligro } from './tipos';

/*
 * Pruebas de la lógica pura del terremoto (docs/diseno.md §3.5):
 *
 * - la PRIMERA aparición destruye el puente completo; las siguientes ya
 *   no, pero cada una tira un árbol que aún esté en pie;
 * - los árboles no se repiten hasta agotarse; sin árboles no se consume
 *   azar y el impacto solo conserva el estado del puente;
 * - la copa barre un segmento de longitud igual a la altura real del
 *   árbol en la dirección sorteada; los participantes a distancia
 *   horizontal `radioImpactoArbol` o menos del segmento son alcanzados
 *   (la altura Y no influye);
 * - `reiniciar()` restituye puente y árboles en pie;
 * - las opciones inválidas se rechazan.
 */

interface Guion {
  readonly aleatorio: () => number;
  readonly consumidos: () => number;
}

function crearGuion(valores: readonly number[]): Guion {
  let siguiente = 0;
  return {
    aleatorio: (): number => {
      if (siguiente >= valores.length) {
        throw new Error('El guion aleatorio se ha quedado sin valores.');
      }
      const valor = valores[siguiente];
      siguiente++;
      return valor ?? 0;
    },
    consumidos: () => siguiente,
  };
}

function crearArbol(
  id: string,
  x: number,
  y: number,
  z: number,
  altura: number,
): ArbolCaidiblePeligro {
  return { id, x, y, z, altura };
}

function crearParticipante(
  id: string,
  x: number,
  z: number,
  y = 0,
): ParticipantePeligro {
  return { id, x, y, z };
}

describe('distanciaPuntoSegmentoXZ', () => {
  it('mide la distancia horizontal al segmento, incluyendo sus extremos', () => {
    expect(distanciaPuntoSegmentoXZ(5, 0, 0, 0, 10, 0)).toBe(0);
    expect(distanciaPuntoSegmentoXZ(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(distanciaPuntoSegmentoXZ(-2, 1, 0, 0, 10, 0)).toBeCloseTo(Math.hypot(2, 1), 10);
    expect(distanciaPuntoSegmentoXZ(13, 4, 0, 0, 10, 0)).toBe(5);
    expect(distanciaPuntoSegmentoXZ(0, 0, 0, 0, 10, 0)).toBe(0);
    expect(distanciaPuntoSegmentoXZ(10, 0, 0, 0, 10, 0)).toBe(0);
  });

  it('proyecta sobre un segmento diagonal', () => {
    expect(distanciaPuntoSegmentoXZ(2, 2, 0, 0, 3, 4)).toBeCloseTo(0.4, 10);
    expect(distanciaPuntoSegmentoXZ(3, 4, 0, 0, 3, 4)).toBe(0);
  });

  it('con longitud cero devuelve la distancia al punto', () => {
    expect(distanciaPuntoSegmentoXZ(5, 7, 2, 3, 2, 3)).toBe(5);
    expect(distanciaPuntoSegmentoXZ(2, 3, 2, 3, 2, 3)).toBe(0);
  });
});

describe('Terremoto', () => {
  it('la primera aparición destruye el puente y tira un árbol; la segunda ya no lo destruye', () => {
    const arboles = [
      crearArbol('a', 0, 0, 0, 10),
      crearArbol('b', 20, 1, 5, 8),
    ];
    // 1.ª: índice 0 de 2 → 'a'; ángulo 0 → dirección +X.
    // 2.ª: solo queda 'b'; ángulo 0,25 × 2π = π/2 → dirección +Z.
    const guion = crearGuion([0, 0, 0.5, 0.25]);
    const terremoto = new Terremoto({ arboles, aleatorio: guion.aleatorio });
    expect(terremoto.puenteDestruido).toBe(false);
    expect(terremoto.arbolesCaidos).toEqual([]);
    expect(terremoto.aparicionesResueltas).toBe(0);

    const participantesPrimera = [
      crearParticipante('en-copa', 5, 0, 40),
      crearParticipante('borde', 5, 1.2, -3),
      crearParticipante('detras', -1.2, 0),
      crearParticipante('punta-borde', 10 + 1.2, 0),
      crearParticipante('fuera-radio', 5, 1.21),
      crearParticipante('pasado-copa', 10 + 1.21, 0),
    ];
    const primera = terremoto.resolver(participantesPrimera);
    expect(primera.aparicion).toBe(0);
    expect(primera.puenteDestruido).toBe(true);
    expect(primera.arbol).toEqual(arboles[0]);
    expect(primera.direccionCaida).not.toBeNull();
    expect(primera.direccionCaida?.x).toBeCloseTo(1, 10);
    expect(primera.direccionCaida?.z).toBeCloseTo(0, 10);
    if (primera.direccionCaida !== null) {
      expect(
        Math.hypot(primera.direccionCaida.x, primera.direccionCaida.z),
      ).toBeCloseTo(1, 10);
    }
    expect(primera.damnificados).toEqual([
      'en-copa',
      'borde',
      'detras',
      'punta-borde',
    ]);
    expect(terremoto.puenteDestruido).toBe(true);
    expect(terremoto.arbolesCaidos).toEqual(['a']);
    expect(terremoto.aparicionesResueltas).toBe(1);

    const participantesSegunda = [
      crearParticipante('cerca', 20, 9, 12),
      crearParticipante('punta', 20, 13 + 1.2),
      crearParticipante('lejos', 20, 13 + 1.21),
    ];
    const segunda = terremoto.resolver(participantesSegunda);
    expect(segunda.aparicion).toBe(1);
    expect(segunda.puenteDestruido).toBe(false);
    expect(segunda.arbol).toEqual(arboles[1]);
    expect(segunda.direccionCaida?.x).toBeCloseTo(0, 10);
    expect(segunda.direccionCaida?.z).toBeCloseTo(1, 10);
    expect(segunda.damnificados).toEqual(['cerca', 'punta']);
    expect(terremoto.arbolesCaidos).toEqual(['a', 'b']);
    expect(terremoto.aparicionesResueltas).toBe(2);

    // Sin árboles en pie: no consume azar ni daña a nadie, y el puente
    // sigue destruido sin volver a destruirse.
    const tercera = terremoto.resolver([
      crearParticipante('en-medio', 20, 9),
    ]);
    expect(tercera.aparicion).toBe(2);
    expect(tercera.puenteDestruido).toBe(false);
    expect(tercera.arbol).toBeNull();
    expect(tercera.direccionCaida).toBeNull();
    expect(tercera.damnificados).toEqual([]);
    expect(guion.consumidos()).toBe(4);
    expect(terremoto.aparicionesResueltas).toBe(3);
  });

  it('no repite árboles, elige la dirección con el azar y respeta el radio configurado', () => {
    const arboles = [
      crearArbol('uno', 0, 0, 0, 10),
      crearArbol('dos', 0, 0, 0, 10),
      crearArbol('tres', 0, 0, 0, 10),
    ];
    // Índices: 0,5 de 3 → 1 ('dos'); después 0,5 de 2 → 1 ('tres');
    // después 0,5 de 1 → 0 ('uno'). Ángulos 0, 0,25 y 0,625 (225°).
    const guion = crearGuion([0.5, 0, 0.5, 0.25, 0.5, 0.625]);
    const terremoto = new Terremoto({
      arboles,
      aleatorio: guion.aleatorio,
      radioImpactoArbol: 0.5,
    });

    const primero = terremoto.resolver([]);
    expect(primero.arbol?.id).toBe('dos');
    expect(primero.puenteDestruido).toBe(true);

    const segundo = terremoto.resolver([]);
    expect(segundo.arbol?.id).toBe('tres');
    expect(segundo.puenteDestruido).toBe(false);
    expect(segundo.direccionCaida?.x).toBeCloseTo(0, 10);
    expect(segundo.direccionCaida?.z).toBeCloseTo(1, 10);

    const tercero = terremoto.resolver([
      crearParticipante('borde', 0.5, 0),
      crearParticipante('fuera', 0.51, 0),
    ]);
    expect(tercero.arbol?.id).toBe('uno');
    expect(tercero.direccionCaida?.x).toBeCloseTo(-Math.SQRT1_2, 10);
    expect(tercero.direccionCaida?.z).toBeCloseTo(-Math.SQRT1_2, 10);
    // La dirección diagonal es unitaria y el radio personal (0,5) se respeta.
    expect(tercero.damnificados).toEqual(['borde']);
    expect(terremoto.arbolesCaidos).toEqual(['dos', 'tres', 'uno']);
  });

  it('un árbol de altura 0 impacta solo alrededor de su base', () => {
    const arbol = crearArbol('tocón', 0, 0, 0, 0);
    const terremoto = new Terremoto({
      arboles: [arbol],
      aleatorio: () => 0,
      radioImpactoArbol: 1.2,
    });
    const resultado = terremoto.resolver([
      crearParticipante('base', 0, 0),
      crearParticipante('borde', 1.2, 0),
      crearParticipante('fuera', 1.21, 0),
    ]);
    expect(resultado.arbol).toEqual(arbol);
    expect(resultado.direccionCaida).toEqual({ x: 1, z: 0 });
    expect(resultado.damnificados).toEqual(['base', 'borde']);
  });

  it('con la configuración real usa el radio de caída de árbol de CONFIG', () => {
    expect(CONFIG.peligros.terremoto.radioImpactoArbol).toBeGreaterThan(0);
    const radio = CONFIG.peligros.terremoto.radioImpactoArbol;
    const terremoto = new Terremoto({
      arboles: [crearArbol('a', 0, 0, 0, 10)],
      aleatorio: () => 0,
    });
    const resultado = terremoto.resolver([
      crearParticipante('dentro', 5, radio),
      crearParticipante('fuera', 5, radio + 0.01),
    ]);
    expect(resultado.damnificados).toEqual(['dentro']);
  });

  it('sin árboles el primer impacto sigue destruyendo el puente y no consume azar', () => {
    const guion = crearGuion([]);
    const terremoto = new Terremoto({ arboles: [], aleatorio: guion.aleatorio });
    const primero = terremoto.resolver([crearParticipante('p', 0, 0)]);
    expect(primero.puenteDestruido).toBe(true);
    expect(primero.arbol).toBeNull();
    expect(primero.direccionCaida).toBeNull();
    expect(primero.damnificados).toEqual([]);
    const segundo = terremoto.resolver([crearParticipante('p', 0, 0)]);
    expect(segundo.puenteDestruido).toBe(false);
    expect(guion.consumidos()).toBe(0);
    expect(terremoto.puenteDestruido).toBe(true);
  });

  it('reiniciar restituye puente y árboles en pie', () => {
    const arboles = [
      crearArbol('a', 0, 0, 0, 10),
      crearArbol('b', 0, 0, 0, 10),
    ];
    const terremoto = new Terremoto({ arboles, aleatorio: () => 0 });
    expect(terremoto.resolver([]).arbol?.id).toBe('a');
    expect(terremoto.resolver([]).arbol?.id).toBe('b');
    expect(terremoto.resolver([]).arbol).toBeNull();
    expect(terremoto.puenteDestruido).toBe(true);
    expect(terremoto.arbolesCaidos).toEqual(['a', 'b']);
    expect(terremoto.aparicionesResueltas).toBe(3);

    terremoto.reiniciar();
    expect(terremoto.puenteDestruido).toBe(false);
    expect(terremoto.arbolesCaidos).toEqual([]);
    expect(terremoto.aparicionesResueltas).toBe(0);

    const deNuevo = terremoto.resolver([]);
    expect(deNuevo.aparicion).toBe(0);
    expect(deNuevo.puenteDestruido).toBe(true);
    expect(deNuevo.arbol?.id).toBe('a');
  });

  it('rechaza opciones inválidas', () => {
    const valido = crearArbol('a', 0, 0, 0, 10);
    expect(
      () =>
        new Terremoto({
          arboles: [valido],
          radioImpactoArbol: -1,
        }),
    ).toThrow(/radioImpactoArbol/);
    expect(
      () =>
        new Terremoto({
          arboles: [valido],
          radioImpactoArbol: Number.NaN,
        }),
    ).toThrow(/radioImpactoArbol/);
    expect(
      () =>
        new Terremoto({
          arboles: [valido, valido],
        }),
    ).toThrow(/repetido/);
    expect(
      () =>
        new Terremoto({
          arboles: [crearArbol('negativo', 0, 0, 0, -1)],
        }),
    ).toThrow(/Altura no válida/);
    expect(
      () =>
        new Terremoto({
          arboles: [crearArbol('infinito', 0, 0, 0, Number.POSITIVE_INFINITY)],
        }),
    ).toThrow(/Altura no válida/);
    expect(
      () =>
        new Terremoto({
          arboles: [valido],
          aleatorio: 'no' as unknown as () => number,
        }),
    ).toThrow(/aleatorio debe ser una función/);
  });
});
