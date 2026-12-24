import { describe, expect, it } from 'vitest';
import { actualizarPartida, crearPartida } from './partida';
import type { EstadoPartida, Participante, Peligro, Protector, Suceso } from './partida';

/*
 * Pruebas unitarias de las reglas de partida (lógica pura).
 *
 * Comprueban lo que decide docs/diseno.md y las decisiones del paso 3:
 * plantel de 3 a 8 con relleno CPU, 3 vidas, "todos los peligros
 * restan una vida", los tres protectores (salvavidas permanente,
 * casco de un solo uso, botas sin protección), la victoria por
 * último superviviente y las garantías de la función pura (no mutar
 * sus entradas, devolver el mismo estado si nada cambia y ser
 * determinista).
 *
 * NO se prueban presentación, física ni IA: eso queda fuera del
 * alcance de este paso.
 */

/** Busca un participante por id (falla el test si no existe). */
function buscarParticipante(estado: EstadoPartida, id: string): Participante {
  const encontrado = estado.participantes.find((p) => p.id === id);
  if (encontrado === undefined) {
    throw new Error(`Participante no encontrado en el estado: "${id}".`);
  }
  return encontrado;
}

/** Crea una partida con los humanos indicados (relleno CPU hasta 3). */
function partidaDe(...ids: string[]): EstadoPartida {
  const participantes = ids.map((id) => ({ id, tipo: 'humano' as const }));
  return crearPartida({ participantes });
}

/** Suceso de peligro, abreviado. */
function peligroA(participante: string, peligro: Peligro): Suceso {
  return { tipo: 'peligro', participante, peligro };
}

/** Suceso de protector adquirido, abreviado. */
function adquirido(participante: string, objeto: Protector): Suceso {
  return { tipo: 'adquirido', participante, objeto };
}

// ====================================================================
// Creación de la partida
// ====================================================================

describe('crearPartida', () => {
  it('empieza con 3 participantes, 3 vidas, en juego y sin ganador', () => {
    const estado = partidaDe('jugador');

    expect(estado.fase).toBe('jugando');
    expect(estado.ganador).toBeNull();
    expect(estado.participantes).toHaveLength(3);
    expect(buscarParticipante(estado, 'jugador')).toEqual({
      id: 'jugador',
      tipo: 'humano',
      vidas: 3,
      eliminado: false,
      protectores: [],
    });
    for (const p of estado.participantes) {
      expect(p.vidas).toBe(3);
      expect(p.eliminado).toBe(false);
      expect(p.protectores).toEqual([]);
    }
  });

  it('completa el plantel con CPU hasta el mínimo indicado', () => {
    const estado = crearPartida({
      participantes: [
        { id: 'a', tipo: 'humano' },
        { id: 'b', tipo: 'humano' },
      ],
      minParticipantes: 5,
    });

    expect(estado.participantes).toHaveLength(5);
    expect(estado.participantes.filter((p) => p.tipo === 'cpu')).toHaveLength(3);
    expect(estado.participantes.filter((p) => p.tipo === 'humano')).toHaveLength(2);
  });

  it('acepta el plantel completo de 8 participantes', () => {
    const creadores = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      tipo: 'humano' as const,
    }));
    const estado = crearPartida({ participantes: creadores });

    expect(estado.participantes).toHaveLength(8);
    expect(estado.participantes.map((p) => p.id)).toEqual(creadores.map((c) => c.id));
  });

  it('genera identificadores para quienes no los facilitan', () => {
    const estado = crearPartida({ participantes: [{ tipo: 'cpu' }] });

    expect(estado.participantes[0]?.id).toBe('participante-1');
    expect(estado.participantes).toHaveLength(3);
  });

  it('rechaza un plantel mayor que el máximo', () => {
    const creadores = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`,
      tipo: 'cpu' as const,
    }));

    expect(() => crearPartida({ participantes: creadores })).toThrow(/máximo 8/);
  });

  it('rechaza identificadores repetidos', () => {
    expect(() => partidaDe('x', 'x')).toThrow(/repetido/);
  });

  it('rechaza vidas iniciales menores que 1', () => {
    expect(() => crearPartida({ vidasIniciales: 0 })).toThrow(/al menos 1/);
  });

  it('rechaza un mínimo que supera al máximo', () => {
    expect(() => crearPartida({ minParticipantes: 5, maxParticipantes: 3 })).toThrow(
      /no puede superar/,
    );
  });

  it('genera identificadores de CPU sin chocar con los explícitos', () => {
    const estado = crearPartida({
      participantes: [{ id: 'participante-2', tipo: 'humano' }],
    });

    const ids = estado.participantes.map((p) => p.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe('participante-2');
  });

  it('rechaza vidas iniciales no enteras', () => {
    expect(() => crearPartida({ vidasIniciales: 1.5 })).toThrow(/entero/);
  });
});

// ====================================================================
// Peligros y vidas
// ====================================================================

describe('peligros y vidas', () => {
  it.each<Peligro>([
    'arbol',
    'rio',
    'tsunami',
    'terremoto',
    'tornado',
    'fuego',
    'serpiente',
  ])('el peligro "%s" resta exactamente una vida', (peligro) => {
    const { estado, efectos } = actualizarPartida(partidaDe('jugador'), [
      peligroA('jugador', peligro),
    ]);

    expect(buscarParticipante(estado, 'jugador').vidas).toBe(2);
    expect(efectos).toEqual([
      { tipo: 'perderVida', participante: 'jugador', peligro, vidasRestantes: 2 },
    ]);
  });

  it('ningún peligro elimina directamente: se elimina al llegar a 0 vidas', () => {
    // Tres peligros: 3 → 2 → 1 → 0 (y solo entonces, eliminación).
    const uno = actualizarPartida(partidaDe('jugador'), [peligroA('jugador', 'fuego')]);
    expect(buscarParticipante(uno.estado, 'jugador').eliminado).toBe(false);
    expect(uno.efectos.some((e) => e.tipo === 'eliminar')).toBe(false);

    const dos = actualizarPartida(uno.estado, [peligroA('jugador', 'fuego')]);
    expect(buscarParticipante(dos.estado, 'jugador').vidas).toBe(1);
    expect(buscarParticipante(dos.estado, 'jugador').eliminado).toBe(false);

    const tres = actualizarPartida(dos.estado, [peligroA('jugador', 'fuego')]);
    expect(buscarParticipante(tres.estado, 'jugador').vidas).toBe(0);
    expect(buscarParticipante(tres.estado, 'jugador').eliminado).toBe(true);
    expect(tres.efectos).toEqual([
      { tipo: 'perderVida', participante: 'jugador', peligro: 'fuego', vidasRestantes: 0 },
      { tipo: 'eliminar', participante: 'jugador' },
    ]);
  });

  it('ignora los sucesos dirigidos a un participante ya eliminado', () => {
    const r1 = actualizarPartida(partidaDe('jugador'), [
      peligroA('jugador', 'fuego'),
      peligroA('jugador', 'fuego'),
      peligroA('jugador', 'fuego'),
    ]);
    expect(buscarParticipante(r1.estado, 'jugador').eliminado).toBe(true);

    const r2 = actualizarPartida(r1.estado, [peligroA('jugador', 'tornado')]);
    expect(r2.estado).toBe(r1.estado); // nada cambió: se devuelve el mismo
    expect(r2.efectos).toEqual([]);
  });

  it('lanza si un suceso apunta a un participante inexistente', () => {
    expect(() => actualizarPartida(partidaDe('jugador'), [peligroA('nadie', 'fuego')])).toThrow(
      /inexistente/,
    );
  });
});

// ====================================================================
// Protectores
// ====================================================================

describe('salvavidas', () => {
  it('protege del tsunami y del río sin restar vidas ni consumirse', () => {
    const base = actualizarPartida(partidaDe('jugador'), [
      adquirido('jugador', 'salvavidas'),
    ]).estado;

    const r = actualizarPartida(base, [
      peligroA('jugador', 'tsunami'),
      peligroA('jugador', 'rio'),
    ]);

    expect(r.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'tsunami' },
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'rio' },
    ]);
    expect(buscarParticipante(r.estado, 'jugador').vidas).toBe(3);
    expect(buscarParticipante(r.estado, 'jugador').protectores).toContain('salvavidas');
  });

  it('no protege de otros peligros', () => {
    const base = actualizarPartida(partidaDe('jugador'), [
      adquirido('jugador', 'salvavidas'),
    ]).estado;

    const r = actualizarPartida(base, [peligroA('jugador', 'terremoto')]);

    expect(buscarParticipante(r.estado, 'jugador').vidas).toBe(2);
  });
});

describe('casco', () => {
  it('protege una vez de la caída de un árbol y después se consume', () => {
    const base = actualizarPartida(partidaDe('jugador'), [adquirido('jugador', 'casco')]).estado;

    const r1 = actualizarPartida(base, [peligroA('jugador', 'arbol')]);
    expect(r1.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'jugador', objeto: 'casco' },
    ]);
    expect(buscarParticipante(r1.estado, 'jugador').vidas).toBe(3);
    expect(buscarParticipante(r1.estado, 'jugador').protectores).toEqual([]);

    // Segunda caída: ya sin casco, sí pierde una vida.
    const r2 = actualizarPartida(r1.estado, [peligroA('jugador', 'arbol')]);
    expect(buscarParticipante(r2.estado, 'jugador').vidas).toBe(2);
    expect(r2.efectos).toEqual([
      { tipo: 'perderVida', participante: 'jugador', peligro: 'arbol', vidasRestantes: 2 },
    ]);
  });
});

describe('botas', () => {
  it('no protege de ningún peligro (su efecto es en el esprint)', () => {
    const base = actualizarPartida(partidaDe('jugador'), [adquirido('jugador', 'botas')]).estado;

    const r = actualizarPartida(base, [peligroA('jugador', 'fuego')]);

    expect(buscarParticipante(r.estado, 'jugador').vidas).toBe(2);
    expect(buscarParticipante(r.estado, 'jugador').protectores).toEqual(['botas']);
  });

  it('permite llevar los tres protectores a la vez', () => {
    const r = actualizarPartida(partidaDe('jugador'), [
      adquirido('jugador', 'botas'),
      adquirido('jugador', 'salvavidas'),
      adquirido('jugador', 'casco'),
    ]);

    expect(buscarParticipante(r.estado, 'jugador').protectores).toEqual([
      'botas',
      'salvavidas',
      'casco',
    ]);

    // Y cada uno cumple su función con los tres puestos.
    const r2 = actualizarPartida(r.estado, [
      peligroA('jugador', 'tsunami'),
      peligroA('jugador', 'arbol'),
      peligroA('jugador', 'fuego'),
    ]);
    expect(r2.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'tsunami' },
      { tipo: 'protegido', participante: 'jugador', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'jugador', objeto: 'casco' },
      { tipo: 'perderVida', participante: 'jugador', peligro: 'fuego', vidasRestantes: 2 },
    ]);
    expect(buscarParticipante(r2.estado, 'jugador').vidas).toBe(2);
  });
});

// ====================================================================
// Sucesos y efectos
// ====================================================================

describe('sucesos y efectos', () => {
  it('adquirir un protector ya poseído no cambia nada (idempotente)', () => {
    const r1 = actualizarPartida(partidaDe('jugador'), [adquirido('jugador', 'botas')]);
    const r2 = actualizarPartida(r1.estado, [adquirido('jugador', 'botas')]);

    expect(r2.estado).toBe(r1.estado);
    expect(r2.efectos).toEqual([]);
  });

  it('sin sucesos devuelve el mismo estado, sin copias nuevas', () => {
    const base = partidaDe('jugador', 'rival');
    const r = actualizarPartida(base, []);

    expect(r.estado).toBe(base);
    expect(r.efectos).toEqual([]);
  });

  it('procesa los sucesos en orden y acumula sus efectos', () => {
    const r = actualizarPartida(partidaDe('jugador'), [
      adquirido('jugador', 'botas'),
      peligroA('jugador', 'fuego'),
    ]);

    expect(r.efectos).toEqual([
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
      { tipo: 'perderVida', participante: 'jugador', peligro: 'fuego', vidasRestantes: 2 },
    ]);
  });
});

// ====================================================================
// Victoria
// ====================================================================

describe('victoria', () => {
  it('termina con un único superviviente y registra al ganador', () => {
    const base = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'rival', tipo: 'humano' },
      ],
      minParticipantes: 2,
    });

    const r = actualizarPartida(base, [
      peligroA('rival', 'fuego'),
      peligroA('rival', 'fuego'),
      peligroA('rival', 'fuego'),
    ]);

    expect(buscarParticipante(r.estado, 'rival').eliminado).toBe(true);
    expect(r.estado.fase).toBe('finalizada');
    expect(r.estado.ganador).toBe('jugador');
    // El efecto victoria cierra la tanda, tras perderVida y eliminar.
    expect(r.efectos.at(-1)).toEqual({ tipo: 'victoria', participante: 'jugador' });
  });

  it('si mueren todos no hay ganador', () => {
    const base = crearPartida({
      participantes: [
        { id: 'a', tipo: 'humano' },
        { id: 'b', tipo: 'humano' },
      ],
      minParticipantes: 2,
      vidasIniciales: 1,
    });

    const r = actualizarPartida(base, [peligroA('a', 'fuego'), peligroA('b', 'fuego')]);

    expect(r.estado.fase).toBe('finalizada');
    expect(r.estado.ganador).toBeNull();
    expect(r.efectos.some((e) => e.tipo === 'victoria')).toBe(false);
  });

  it('una partida finalizada ignora los sucesos posteriores', () => {
    const base = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'rival', tipo: 'humano' },
      ],
      minParticipantes: 2,
      vidasIniciales: 1,
    });
    const finalizada = actualizarPartida(base, [peligroA('rival', 'fuego')]).estado;
    expect(finalizada.fase).toBe('finalizada');

    const r = actualizarPartida(finalizada, [
      peligroA('jugador', 'fuego'),
      adquirido('jugador', 'botas'),
    ]);

    expect(r.estado).toBe(finalizada);
    expect(r.efectos).toEqual([]);
  });
});

// ====================================================================
// Garantías de la función pura
// ====================================================================

describe('inmutabilidad y determinismo', () => {
  it('no muta el estado recibido', () => {
    const base = partidaDe('jugador');
    const antes = structuredClone(base);

    actualizarPartida(base, [adquirido('jugador', 'botas'), peligroA('jugador', 'fuego')]);

    expect(base).toEqual(antes);
  });

  it('no muta la lista de sucesos recibida', () => {
    const sucesos: Suceso[] = [adquirido('jugador', 'botas'), peligroA('jugador', 'fuego')];
    const copia = structuredClone(sucesos);

    actualizarPartida(partidaDe('jugador'), sucesos);

    expect(sucesos).toEqual(copia);
  });

  it('es determinista: los mismos sucesos producen los mismos resultados', () => {
    const sucesos = (): Suceso[] => [adquirido('jugador', 'casco'), peligroA('jugador', 'arbol')];

    const a = actualizarPartida(partidaDe('jugador'), sucesos());
    const b = actualizarPartida(partidaDe('jugador'), sucesos());

    expect(a.estado).toEqual(b.estado);
    expect(a.efectos).toEqual(b.efectos);
  });
});
