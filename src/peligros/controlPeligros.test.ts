import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, Participante } from '../reglas/partida';
import { ControlPeligros } from './controlPeligros';
import type {
  EventoControlPeligros,
  OpcionesControlPeligros,
  PasoPeligros,
} from './controlPeligros';
import type {
  ArbolCaidiblePeligro,
  IslaPeligro,
  ParticipantePeligro,
} from './tipos';

/*
 * Pruebas de la lógica pura del controlador de peligros (docs/diseno.md
 * §3.5):
 *
 * - elige terremoto, tsunami o serpiente equiprobablemente y fija en el
 *   aviso los datos que necesita cada vista (zona del tsunami y sombra de
 *   la serpiente) y los reutiliza en el impacto;
 * - el terremoto destruye el puente solo la primera vez, el tsunami daña
 *   a quien está en el sector y la serpiente engulle como máximo a la
 *   víctima más cercana a la sombra;
 * - los sucesos `peligro` encajan con las reglas de partida: el
 *   salvavidas protege del tsunami sin consumirse, el casco protege una
 *   vez de la caída de un árbol y se consume, las botas no protegen y la
 *   serpiente no tiene protector;
 * - `cancelar()` detiene avisos e impactos y `reiniciar()` devuelve todo
 *   (director, terremoto y avisos) al comienzo de una partida nueva.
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

const ISLA: IslaPeligro = { centro: { x: 0, z: 0 }, radio: 10 };

function crearArbol(
  id: string,
  x: number,
  z: number,
  altura = 10,
): ArbolCaidiblePeligro {
  return { id, x, y: 0, z, altura };
}

function participante(
  id: string,
  x: number,
  z: number,
  y = 0,
): ParticipantePeligro {
  return { id, x, y, z };
}

interface OpcionesPrueba {
  readonly aleatorio: () => number;
  readonly arboles?: readonly ArbolCaidiblePeligro[];
  readonly isla?: IslaPeligro;
  readonly radioAtaque?: number;
}

/** Controlador con esperas de 0 s y avisos de 1 s para pruebas deterministas. */
function crearControl(opciones: OpcionesPrueba): ControlPeligros {
  const opcionesControl: OpcionesControlPeligros = {
    aleatorio: opciones.aleatorio,
    isla: opciones.isla ?? ISLA,
    arboles: opciones.arboles ?? [],
    intervaloInicial: { min: 0, max: 0 },
    intervaloMinimo: { min: 0, max: 0 },
    reduccionIntervalo: 0,
    avisoInicial: 1,
    avisoMinimo: 1,
    reduccionAviso: 0,
    ...(opciones.radioAtaque !== undefined
      ? { radioAtaque: opciones.radioAtaque }
      : {}),
  };
  return new ControlPeligros(opcionesControl);
}

/** Dispara el aviso (espera 0 s configurada) con un paso positivo mínimo. */
function iniciarCiclo(
  control: ControlPeligros,
  participantes: readonly ParticipantePeligro[],
): PasoPeligros {
  return control.actualizar(0.01, participantes);
}

/** Agota el aviso de 1 s configurado y resuelve el impacto. */
function resolverCiclo(
  control: ControlPeligros,
  participantes: readonly ParticipantePeligro[],
): PasoPeligros {
  return control.actualizar(1, participantes);
}

function primerEvento(eventos: readonly EventoControlPeligros[]): EventoControlPeligros {
  const evento = eventos[0];
  if (evento === undefined) {
    throw new Error('No se emitió ningún evento de peligro.');
  }
  return evento;
}

function buscarParticipante(estado: EstadoPartida, id: string): Participante {
  const encontrado = estado.participantes.find((p) => p.id === id);
  if (encontrado === undefined) {
    throw new Error(`Participante no encontrado: "${id}".`);
  }
  return encontrado;
}

const TRES_HUMANOS = [
  { id: 'jugador', tipo: 'humano' as const },
  { id: 'otro', tipo: 'humano' as const },
  { id: 'tercero', tipo: 'humano' as const },
];

describe('ControlPeligros: aviso e impacto de cada fenómeno', () => {
  it('terremoto: destruye el puente solo la primera vez y tira un árbol distinto después', () => {
    const arboles = [crearArbol('arbol-1', 0, 0), crearArbol('arbol-2', 10, 0)];
    // Consumo: espera inicial (ctor), tipo (aviso 0), espera + árbol + ángulo
    // (impacto 0), tipo (aviso 1), espera + árbol + ángulo (impacto 1).
    const guion = crearGuion([
      0, // espera inicial
      0, // tipo aviso 0 → terremoto
      0, // espera tras impacto 0
      0.5, // árbol de 2 → arbol-2
      0, // ángulo 0 → +X
      0, // tipo aviso 1 → terremoto
      0, // espera tras impacto 1
      0, // árbol restante → arbol-1
      0, // ángulo 0 → +X
    ]);
    const control = crearControl({ aleatorio: guion.aleatorio, arboles });
    const participantes = [
      participante('alcanzado', 15, 0, 7),
      participante('fuera', 15, 5),
    ];

    const aviso0 = iniciarCiclo(control, participantes);
    expect(aviso0.eventos).toEqual([
      { tipo: 'aviso', peligro: 'terremoto', aparicion: 0, duracion: 1 },
    ]);
    expect(aviso0.sucesos).toEqual([]);
    expect(control.peligroEnAviso).toBe('terremoto');
    expect(control.restante).toBe(1);

    const impacto0 = resolverCiclo(control, participantes);
    expect(impacto0.eventos).toEqual([
      {
        tipo: 'impacto',
        peligro: 'terremoto',
        aparicion: 0,
        puenteDestruido: true,
        arbol: arboles[1],
        direccionCaida: { x: 1, z: 0 },
        damnificados: ['alcanzado'],
      },
    ]);
    expect(impacto0.sucesos).toEqual([
      { tipo: 'peligro', participante: 'alcanzado', peligro: 'arbol' },
    ]);
    expect(control.peligroEnAviso).toBeNull();

    const aviso1 = iniciarCiclo(control, participantes);
    expect(aviso1.eventos).toEqual([
      { tipo: 'aviso', peligro: 'terremoto', aparicion: 1, duracion: 1 },
    ]);

    const impacto1 = resolverCiclo(control, [participante('otro', 5, 0)]);
    expect(impacto1.eventos).toEqual([
      {
        tipo: 'impacto',
        peligro: 'terremoto',
        aparicion: 1,
        puenteDestruido: false,
        arbol: arboles[0],
        direccionCaida: { x: 1, z: 0 },
        damnificados: ['otro'],
      },
    ]);
    expect(impacto1.sucesos).toEqual([
      { tipo: 'peligro', participante: 'otro', peligro: 'arbol' },
    ]);
    expect(guion.consumidos()).toBe(9);
  });

  it('tsunami: fija la zona en el aviso y al impactar daña a quien está dentro con las posiciones actuales', () => {
    const control = crearControl({ aleatorio: () => 0.5 });
    const participantesAviso = [participante('fuera-sector', 5, 0)];
    const aviso = iniciarCiclo(control, participantesAviso);
    expect(aviso.sucesos).toEqual([]);
    expect(control.peligroEnAviso).toBe('tsunami');
    const eventoAviso = primerEvento(aviso.eventos);
    expect(eventoAviso).toMatchObject({
      tipo: 'aviso',
      peligro: 'tsunami',
      aparicion: 0,
      duracion: 1,
    });
    if (eventoAviso.tipo !== 'aviso' || eventoAviso.peligro !== 'tsunami') {
      throw new Error('Se esperaba un aviso de tsunami.');
    }
    const zona = eventoAviso.zona;
    expect(zona.centro).toEqual({ x: 0, z: 0 });
    expect(zona.radio).toBeCloseTo(ISLA.radio + CONFIG.peligros.tsunami.margenRadio, 10);
    expect(zona.radio).toBeCloseTo(12, 10);
    expect(zona.apertura).toBeCloseTo(CONFIG.peligros.tsunami.anguloSector, 10);
    expect(zona.apertura).toBeCloseTo(Math.PI / 2, 10);
    // Con azar 0,5 la dirección es π (sector hacia −X).
    expect(zona.anguloCentro).toBeCloseTo(Math.PI, 10);

    // Entre aviso e impacto algunos se mueven: la zona sigue fija y el
    // impacto comprueba las posiciones nuevas contra ella.
    const borde = 12 * Math.SQRT1_2;
    const participantesImpacto = [
      participante('dentro', -5, 0, 10),
      participante('centro', 0, 0),
      participante('fuera-sector', 5, 0),
      participante('fuera-radio', -15, 0),
      participante('borde', -borde, borde),
    ];
    const impacto = resolverCiclo(control, participantesImpacto);
    expect(control.peligroEnAviso).toBeNull();
    const eventoImpacto = primerEvento(impacto.eventos);
    expect(eventoImpacto).toMatchObject({
      tipo: 'impacto',
      peligro: 'tsunami',
      aparicion: 0,
      damnificados: ['dentro', 'centro', 'borde'],
    });
    if (eventoImpacto.tipo !== 'impacto' || eventoImpacto.peligro !== 'tsunami') {
      throw new Error('Se esperaba un impacto de tsunami.');
    }
    // La zona del impacto es la misma que se fijó al avisar.
    expect(eventoImpacto.zona).toBe(zona);
    expect(impacto.sucesos).toEqual([
      { tipo: 'peligro', participante: 'dentro', peligro: 'tsunami' },
      { tipo: 'peligro', participante: 'centro', peligro: 'tsunami' },
      { tipo: 'peligro', participante: 'borde', peligro: 'tsunami' },
    ]);
  });

  it('serpiente: fija la sombra en el aviso y engulle como máximo a la víctima más cercana a ese punto', () => {
    // Consumo: espera inicial, tipo (0,9 → serpiente), objetivo (0 → primero),
    // espera tras impacto. La víctima no consume azar.
    const guion = crearGuion([0, 0.9, 0, 0]);
    const control = crearControl({ aleatorio: guion.aleatorio });
    const participantesAviso = [
      participante('a', 0, 0),
      participante('b', 10, 0),
      participante('c', 20, 0),
      participante('d', 30, 0),
    ];

    const aviso = iniciarCiclo(control, participantesAviso);
    expect(aviso.sucesos).toEqual([]);
    expect(aviso.eventos).toEqual([
      {
        tipo: 'aviso',
        peligro: 'serpiente',
        aparicion: 0,
        duracion: 1,
        sombra: { x: 0, y: 0, z: 0 },
      },
    ]);
    expect(control.peligroEnAviso).toBe('serpiente');

    // El objetivo 'a' se aleja; 'b', 'c' y 'd' se acercan a la sombra fija.
    // La víctima es la más cercana dentro del radio (1,7 m), solo una.
    const participantesImpacto = [
      participante('a', 20, 0),
      participante('b', 0.5, 0),
      participante('c', 0.2, 0, 5),
      participante('d', 10, 0),
    ];
    const impacto = resolverCiclo(control, participantesImpacto);
    expect(impacto.eventos).toEqual([
      {
        tipo: 'impacto',
        peligro: 'serpiente',
        aparicion: 0,
        sombra: { x: 0, y: 0, z: 0 },
        victima: 'c',
        damnificados: ['c'],
      },
    ]);
    expect(impacto.sucesos).toEqual([
      { tipo: 'peligro', participante: 'c', peligro: 'serpiente' },
    ]);
    expect(control.peligroEnAviso).toBeNull();
    expect(guion.consumidos()).toBe(4);
  });

  it('serpiente: si todos se alejan de la sombra no daña a nadie', () => {
    const guion = crearGuion([0, 0.9, 0, 0]);
    const control = crearControl({ aleatorio: guion.aleatorio });
    const aviso = iniciarCiclo(control, [participante('a', 0, 0), participante('b', 5, 0)]);
    expect(aviso.eventos).toEqual([
      {
        tipo: 'aviso',
        peligro: 'serpiente',
        aparicion: 0,
        duracion: 1,
        sombra: { x: 0, y: 0, z: 0 },
      },
    ]);

    const impacto = resolverCiclo(control, [
      participante('a', 10, 0),
      participante('b', -5, 0),
    ]);
    expect(impacto.eventos).toEqual([
      {
        tipo: 'impacto',
        peligro: 'serpiente',
        aparicion: 0,
        sombra: { x: 0, y: 0, z: 0 },
        victima: null,
        damnificados: [],
      },
    ]);
    expect(impacto.sucesos).toEqual([]);
  });

  it('serpiente: sin participantes activos el aviso y el impacto no tienen sombra ni víctima', () => {
    const control = crearControl({ aleatorio: () => 0.9 });
    const aviso = iniciarCiclo(control, []);
    expect(aviso.eventos).toEqual([
      {
        tipo: 'aviso',
        peligro: 'serpiente',
        aparicion: 0,
        duracion: 1,
        sombra: null,
      },
    ]);
    const impacto = resolverCiclo(control, [participante('a', 0, 0)]);
    expect(impacto.eventos).toEqual([
      {
        tipo: 'impacto',
        peligro: 'serpiente',
        aparicion: 0,
        sombra: null,
        victima: null,
        damnificados: [],
      },
    ]);
    expect(impacto.sucesos).toEqual([]);
  });
});

describe('ControlPeligros: cancelar y reiniciar', () => {
  it('cancelar detiene avisos e impactos; reiniciar restituye director y terremoto', () => {
    const arboles = [crearArbol('arbol-1', 0, 0), crearArbol('arbol-2', 10, 0)];
    const control = crearControl({ aleatorio: () => 0, arboles });

    expect(control.canceladoActual).toBe(false);
    expect(control.peligroEnAviso).toBeNull();

    // Primera aparición completa: destruye el puente y tira arbol-1.
    expect(iniciarCiclo(control, []).eventos[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 0,
    });
    const impacto0 = resolverCiclo(control, []);
    expect(impacto0.eventos[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'terremoto',
      aparicion: 0,
      puenteDestruido: true,
    });

    // Segunda aparición en aviso: se cancela la partida.
    const aviso1 = iniciarCiclo(control, []);
    expect(aviso1.eventos[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 1,
    });
    expect(control.peligroEnAviso).toBe('terremoto');
    control.cancelar();
    expect(control.canceladoActual).toBe(true);
    expect(control.peligroEnAviso).toBeNull();
    const restanteCancelado = control.restante;
    expect(control.actualizar(10, [])).toEqual({ eventos: [], sucesos: [] });
    expect(control.restante).toBe(restanteCancelado);

    // Partida nueva: vuelve la aparición 0, el puente está en pie y el
    // primer árbol vuelve a ser arbol-1.
    control.reiniciar();
    expect(control.canceladoActual).toBe(false);
    expect(control.peligroEnAviso).toBeNull();
    const avisoNuevo = iniciarCiclo(control, []);
    expect(avisoNuevo.eventos[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 0,
    });
    const impactoNuevo = resolverCiclo(control, []);
    expect(impactoNuevo.eventos[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'terremoto',
      aparicion: 0,
      puenteDestruido: true,
      arbol: arboles[0],
    });
    // El reinicio no deja el controlador bloqueado por la cancelación.
    expect(iniciarCiclo(control, []).eventos).toHaveLength(1);
  });

  it('copia la isla y valida el radio de ataque al construirse', () => {
    const centro = { x: 0, z: 0 };
    const isla = { centro, radio: 10 };
    const control = crearControl({ aleatorio: () => 0.5, isla });
    centro.x = 99;
    centro.z = -99;
    const aviso = iniciarCiclo(control, []);
    const evento = primerEvento(aviso.eventos);
    if (evento.tipo !== 'aviso' || evento.peligro !== 'tsunami') {
      throw new Error('Se esperaba un aviso de tsunami.');
    }
    expect(evento.zona.centro).toEqual({ x: 0, z: 0 });

    expect(() => crearControl({ aleatorio: () => 0, radioAtaque: -1 })).toThrow(
      /radioAtaque/,
    );
    expect(() =>
      crearControl({ aleatorio: () => 0, radioAtaque: Number.NaN }),
    ).toThrow(/radioAtaque/);
  });
});

describe('ControlPeligros con las reglas de partida (protectores)', () => {
  it('el salvavidas protege del tsunami en cada aparición sin consumirse; sin él se pierde una vida', () => {
    let estado = crearPartida({ participantes: TRES_HUMANOS });
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
    ]).estado;
    const control = crearControl({ aleatorio: () => 0.5 });
    // Sector hacia −X (ángulo π): jugador y otro dentro, tercero fuera.
    const participantes = [
      participante('jugador', -5, 0),
      participante('otro', -6, 0),
      participante('tercero', 5, 0),
    ];

    for (let aparicion = 0; aparicion < 2; aparicion++) {
      const aviso = iniciarCiclo(control, participantes);
      expect(aviso.sucesos).toEqual([]);
      expect(aviso.eventos[0]).toMatchObject({
        tipo: 'aviso',
        peligro: 'tsunami',
        aparicion,
      });
      const impacto = resolverCiclo(control, participantes);
      expect(impacto.eventos[0]).toMatchObject({
        tipo: 'impacto',
        peligro: 'tsunami',
        aparicion,
        damnificados: ['jugador', 'otro'],
      });
      expect(impacto.sucesos).toEqual([
        { tipo: 'peligro', participante: 'jugador', peligro: 'tsunami' },
        { tipo: 'peligro', participante: 'otro', peligro: 'tsunami' },
      ]);
      const resultado = actualizarPartida(estado, impacto.sucesos);
      estado = resultado.estado;
      expect(resultado.efectos).toEqual([
        {
          tipo: 'protegido',
          participante: 'jugador',
          por: 'salvavidas',
          peligro: 'tsunami',
        },
        {
          tipo: 'perderVida',
          participante: 'otro',
          peligro: 'tsunami',
          vidasRestantes: 2 - aparicion,
        },
      ]);
      expect(buscarParticipante(estado, 'jugador').vidas).toBe(3);
      expect(buscarParticipante(estado, 'jugador').protectores).toEqual([
        'salvavidas',
      ]);
      expect(buscarParticipante(estado, 'otro').vidas).toBe(2 - aparicion);
      expect(buscarParticipante(estado, 'tercero').vidas).toBe(3);
    }
  });

  it('el casco protege una vez de la caída de un árbol y se consume; la siguiente caída resta vida', () => {
    let estado = crearPartida({ participantes: TRES_HUMANOS });
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
    ]).estado;
    const arboles = [crearArbol('arbol-1', 0, 0), crearArbol('arbol-2', 0, 0)];
    const control = crearControl({ aleatorio: () => 0, arboles });
    const participantes = [
      participante('jugador', 5, 0),
      participante('otro', 5, 5),
    ];

    // Primera caída: el casco absorbe el golpe y se consume.
    const aviso0 = iniciarCiclo(control, participantes);
    expect(aviso0.eventos[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 0,
    });
    const impacto0 = resolverCiclo(control, participantes);
    expect(impacto0.eventos[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'terremoto',
      aparicion: 0,
      puenteDestruido: true,
      arbol: arboles[0],
      damnificados: ['jugador'],
    });
    expect(impacto0.sucesos).toEqual([
      { tipo: 'peligro', participante: 'jugador', peligro: 'arbol' },
    ]);
    const resultado0 = actualizarPartida(estado, impacto0.sucesos);
    estado = resultado0.estado;
    expect(resultado0.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'jugador', objeto: 'casco' },
    ]);
    expect(buscarParticipante(estado, 'jugador').vidas).toBe(3);
    expect(buscarParticipante(estado, 'jugador').protectores).toEqual([]);

    // Segunda caída: ya sin casco, pierde una vida. El puente sigue destruido.
    const aviso1 = iniciarCiclo(control, participantes);
    expect(aviso1.eventos[0]).toMatchObject({
      tipo: 'aviso',
      peligro: 'terremoto',
      aparicion: 1,
    });
    const impacto1 = resolverCiclo(control, participantes);
    expect(impacto1.eventos[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'terremoto',
      aparicion: 1,
      puenteDestruido: false,
      arbol: arboles[1],
      damnificados: ['jugador'],
    });
    const resultado1 = actualizarPartida(estado, impacto1.sucesos);
    estado = resultado1.estado;
    expect(resultado1.efectos).toEqual([
      {
        tipo: 'perderVida',
        participante: 'jugador',
        peligro: 'arbol',
        vidasRestantes: 2,
      },
    ]);
    expect(buscarParticipante(estado, 'jugador').vidas).toBe(2);
    expect(buscarParticipante(estado, 'otro').vidas).toBe(3);
  });

  it('las botas no protegen de peligros y la serpiente no tiene protector', () => {
    let estado = crearPartida({ participantes: TRES_HUMANOS });
    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
    ]).estado;
    const control = crearControl({ aleatorio: () => 0.9 });
    const participantes = [participante('jugador', 2, 3)];
    const aviso = iniciarCiclo(control, participantes);
    expect(aviso.eventos).toEqual([
      {
        tipo: 'aviso',
        peligro: 'serpiente',
        aparicion: 0,
        duracion: 1,
        sombra: { x: 2, y: 0, z: 3 },
      },
    ]);
    const impacto = resolverCiclo(control, participantes);
    expect(impacto.eventos[0]).toMatchObject({
      tipo: 'impacto',
      peligro: 'serpiente',
      victima: 'jugador',
      damnificados: ['jugador'],
    });
    expect(impacto.sucesos).toEqual([
      { tipo: 'peligro', participante: 'jugador', peligro: 'serpiente' },
    ]);
    const resultado = actualizarPartida(estado, impacto.sucesos);
    estado = resultado.estado;
    expect(resultado.efectos).toEqual([
      {
        tipo: 'perderVida',
        participante: 'jugador',
        peligro: 'serpiente',
        vidasRestantes: 2,
      },
    ]);
    expect(buscarParticipante(estado, 'jugador').vidas).toBe(2);
    // Ningún protector se consume ni absorbe el ataque de la serpiente.
    expect(buscarParticipante(estado, 'jugador').protectores).toEqual([
      'botas',
      'salvavidas',
      'casco',
    ]);
  });
});
