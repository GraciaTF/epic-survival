import { describe, expect, it, vi } from 'vitest';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, IdParticipante, Suceso } from '../reglas/partida';
import { crearPantallaResultado, crearVistaResultado } from './pantallaResultado';

/*
 * Pruebas de la pantalla de resultados de Epic Survival.
 *
 * - `crearVistaResultado` es lógica pura: se afirma directamente en Node
 *   para la partida en juego, la victoria del jugador humano, la victoria
 *   de una CPU, la victoria de otro humano, los nombres/personajes de
 *   respaldo y la partida sin ganador (eliminación simultánea).
 * - `crearPantallaResultado` es la capa DOM. Como el entorno de pruebas
 *   no trae DOM real, se inyecta un doble mínimo (elementos con `dataset`,
 *   `hidden`, atributos, hijos y oyentes) para comprobar que la pantalla se
 *   oculta al crearse, muestra los datos del ganador, enfoca el botón
 *   «Volver a jugar», oculta el bloque del ganador cuando no lo hay y deja
 *   de responder tras `destruir()`.
 */

const JUGADOR = 'jugador';

function eliminar(estado: EstadoPartida, id: IdParticipante): EstadoPartida {
  let actual = estado;
  for (;;) {
    const participante = actual.participantes.find((p) => p.id === id);
    if (participante === undefined) {
      throw new Error(`No se encontró al participante "${id}".`);
    }
    if (participante.eliminado) {
      return actual;
    }
    actual = actualizarPartida(actual, [
      { tipo: 'peligro', participante: id, peligro: 'rio' },
    ]).estado;
  }
}

function estadoVictoriaJugador(): EstadoPartida {
  let estado = crearPartida({
    participantes: [{ id: JUGADOR, tipo: 'humano' }],
  });
  estado = eliminar(estado, 'participante-1');
  estado = eliminar(estado, 'participante-2');
  return estado;
}

function estadoVictoriaCpu(): EstadoPartida {
  let estado = crearPartida({
    participantes: [{ id: JUGADOR, tipo: 'humano' }],
  });
  estado = eliminar(estado, JUGADOR);
  estado = eliminar(estado, 'participante-2');
  return estado;
}

function estadoVictoriaOtroHumano(): EstadoPartida {
  let estado = crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'humano-2', tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
    ],
  });
  estado = eliminar(estado, JUGADOR);
  estado = eliminar(estado, 'cpu-1');
  return estado;
}

function estadoSinGanador(): EstadoPartida {
  const estado = crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
    vidasIniciales: 1,
  });
  const sucesos: Suceso[] = [
    { tipo: 'peligro', participante: JUGADOR, peligro: 'rio' },
    { tipo: 'peligro', participante: 'cpu-1', peligro: 'tsunami' },
    { tipo: 'peligro', participante: 'cpu-2', peligro: 'arbol' },
  ];
  return actualizarPartida(estado, sucesos).estado;
}

describe('crearVistaResultado: lógica pura', () => {
  it('permanece oculta mientras la partida sigue en juego', () => {
    const estado = crearPartida({
      participantes: [{ id: JUGADOR, tipo: 'humano' }],
    });
    const vista = crearVistaResultado(estado, { idJugador: JUGADOR });

    expect(vista).toEqual({
      estado: 'oculta',
      visible: false,
      titulo: '',
      mensaje: '',
      ganador: null,
      textoBoton: 'Volver a jugar',
    });
  });

  it('muestra nombre y personaje del jugador humano ganador', () => {
    const estado = estadoVictoriaJugador();
    expect(estado.fase).toBe('finalizada');
    expect(estado.ganador).toBe(JUGADOR);

    const vista = crearVistaResultado(estado, {
      idJugador: JUGADOR,
      nombres: {
        [JUGADOR]: 'Ana',
        'participante-1': 'Beto',
        'participante-2': 'Carla',
      },
      personajes: {
        [JUGADOR]: 'Leñador',
        'participante-1': 'Boy Scout',
        'participante-2': 'Safari',
      },
    });

    expect(vista.estado).toBe('victoria');
    expect(vista.visible).toBe(true);
    expect(vista.titulo).toBe('¡Has ganado!');
    expect(vista.mensaje).toBe('Ana gana la partida con Leñador.');
    expect(vista.textoBoton).toBe('Volver a jugar');
    expect(vista.ganador).toEqual({
      id: JUGADOR,
      nombre: 'Ana',
      personaje: 'Leñador',
      tipo: 'humano',
      esJugador: true,
      rol: 'TÚ',
      descripcion: 'Ganador: Ana (TÚ), personaje Leñador.',
    });
  });

  it('muestra nombre y personaje de un bot ganador', () => {
    const estado = estadoVictoriaCpu();
    expect(estado.fase).toBe('finalizada');
    expect(estado.ganador).toBe('participante-1');

    const vista = crearVistaResultado(estado, {
      idJugador: JUGADOR,
      nombres: {
        [JUGADOR]: 'Ana',
        'participante-1': 'Beto',
        'participante-2': 'Carla',
      },
      personajes: {
        [JUGADOR]: 'Leñador',
        'participante-1': 'Boy Scout',
        'participante-2': 'Safari',
      },
    });

    expect(vista.estado).toBe('victoria');
    expect(vista.visible).toBe(true);
    expect(vista.titulo).toBe('¡Ha ganado la CPU!');
    expect(vista.mensaje).toBe('Beto gana la partida con Boy Scout.');
    expect(vista.ganador).toEqual({
      id: 'participante-1',
      nombre: 'Beto',
      personaje: 'Boy Scout',
      tipo: 'cpu',
      esJugador: false,
      rol: 'CPU',
      descripcion: 'Ganador: Beto (CPU), personaje Boy Scout.',
    });
  });

  it('con solo los personajes configurados (como main) usa el nombre de respaldo', () => {
    const vista = crearVistaResultado(estadoVictoriaCpu(), {
      idJugador: JUGADOR,
      personajes: {
        [JUGADOR]: 'Leñador',
        'participante-1': 'Boy Scout',
        'participante-2': 'Safari',
      },
    });

    expect(vista.estado).toBe('victoria');
    expect(vista.ganador?.nombre).toBe('CPU 1');
    expect(vista.ganador?.personaje).toBe('Boy Scout');
    expect(vista.mensaje).toBe('CPU 1 gana la partida con Boy Scout.');
  });

  it('distingue la victoria de otro jugador humano del jugador local', () => {
    const estado = estadoVictoriaOtroHumano();
    expect(estado.fase).toBe('finalizada');
    expect(estado.ganador).toBe('humano-2');

    const vista = crearVistaResultado(estado, { idJugador: JUGADOR });

    expect(vista.estado).toBe('victoria');
    expect(vista.titulo).toBe('¡Ha ganado otro jugador!');
    expect(vista.mensaje).toBe('Jugador 2 gana la partida.');
    expect(vista.ganador).toEqual({
      id: 'humano-2',
      nombre: 'Jugador 2',
      personaje: 'Jugador 2',
      tipo: 'humano',
      esJugador: false,
      rol: 'JUGADOR',
      descripcion: 'Ganador: Jugador 2 (JUGADOR), personaje Jugador 2.',
    });
  });

  it('usa nombres y personajes de respaldo si faltan o están en blanco', () => {
    const vistaJugador = crearVistaResultado(estadoVictoriaJugador(), {
      idJugador: JUGADOR,
    });
    expect(vistaJugador.ganador?.nombre).toBe('Jugador');
    expect(vistaJugador.ganador?.personaje).toBe('Jugador');
    expect(vistaJugador.mensaje).toBe('Jugador gana la partida.');

    const vistaCpu = crearVistaResultado(estadoVictoriaCpu(), {
      idJugador: JUGADOR,
      nombres: { [JUGADOR]: '  ', 'participante-1': '   ' },
      personajes: { 'participante-1': '' },
    });
    expect(vistaCpu.ganador?.nombre).toBe('CPU 1');
    expect(vistaCpu.ganador?.personaje).toBe('CPU 1');
    expect(vistaCpu.mensaje).toBe('CPU 1 gana la partida.');
  });

  it('muestra un mensaje adecuado cuando todos son eliminados sin ganador', () => {
    const estado = estadoSinGanador();
    expect(estado.fase).toBe('finalizada');
    expect(estado.ganador).toBeNull();

    const vista = crearVistaResultado(estado, { idJugador: JUGADOR });

    expect(vista).toEqual({
      estado: 'sin-ganador',
      visible: true,
      titulo: 'Fin de la partida',
      mensaje: 'No hay ganador: todos los participantes han sido eliminados.',
      ganador: null,
      textoBoton: 'Volver a jugar',
    });
  });
});

// --- Doble mínimo del DOM para probar la capa de presentación ---

type OyenteDom = (evento: { readonly type: string; readonly target: ElementoFalso }) => void;

class ElementoFalso {
  readonly tagName: string;
  readonly ownerDocument: DocumentoFalso;
  className = '';
  hidden = false;
  textContent: string | null = null;
  type = '';
  readonly dataset: Record<string, string> = {};
  readonly atributos = new Map<string, string>();
  readonly hijos: ElementoFalso[] = [];
  parent: ElementoFalso | null = null;
  enfocado = false;
  private readonly oyentes = new Map<string, Set<OyenteDom>>();

  constructor(tagName: string, ownerDocument: DocumentoFalso) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
  }

  appendChild(hijo: ElementoFalso): ElementoFalso {
    if (hijo.parent !== null) {
      hijo.remove();
    }
    hijo.parent = this;
    this.hijos.push(hijo);
    return hijo;
  }

  append(...nodos: ElementoFalso[]): void {
    for (const nodo of nodos) {
      this.appendChild(nodo);
    }
  }

  remove(): void {
    if (this.parent === null) {
      return;
    }
    const indice = this.parent.hijos.indexOf(this);
    if (indice !== -1) {
      this.parent.hijos.splice(indice, 1);
    }
    this.parent = null;
  }

  setAttribute(nombre: string, valor: string): void {
    this.atributos.set(nombre, valor);
  }

  getAttribute(nombre: string): string | null {
    return this.atributos.get(nombre) ?? null;
  }

  addEventListener(tipo: string, oyente: OyenteDom): void {
    const conjunto = this.oyentes.get(tipo) ?? new Set<OyenteDom>();
    conjunto.add(oyente);
    this.oyentes.set(tipo, conjunto);
  }

  removeEventListener(tipo: string, oyente: OyenteDom): void {
    this.oyentes.get(tipo)?.delete(oyente);
  }

  focus(): void {
    this.enfocado = true;
  }

  blur(): void {
    this.enfocado = false;
  }

  clic(): void {
    for (const oyente of [...(this.oyentes.get('click') ?? [])]) {
      oyente({ type: 'click', target: this });
    }
  }
}

class DocumentoFalso {
  readonly body: ElementoFalso;

  constructor() {
    this.body = new ElementoFalso('body', this);
  }

  createElement(etiqueta: string): ElementoFalso {
    return new ElementoFalso(etiqueta, this);
  }
}

function crearBancoDom(): { documento: DocumentoFalso; contenedor: ElementoFalso } {
  const documento = new DocumentoFalso();
  const contenedor = new ElementoFalso('div', documento);
  documento.body.appendChild(contenedor);
  return { documento, contenedor };
}

function buscarPorClase(raiz: ElementoFalso, clase: string): ElementoFalso {
  const pendientes = [...raiz.hijos];
  for (;;) {
    const nodo = pendientes.shift();
    if (nodo === undefined) {
      throw new Error(`No se encontró ningún elemento con la clase "${clase}".`);
    }
    if (nodo.className.split(/\s+/).includes(clase)) {
      return nodo;
    }
    pendientes.push(...nodo.hijos);
  }
}

describe('crearPantallaResultado: capa DOM y botón Volver a jugar', () => {
  it('monta la pantalla oculta, muestra los resultados y dispara la acción al pulsar el botón', () => {
    const { documento, contenedor } = crearBancoDom();
    expect(documento.body.hijos).toEqual([contenedor]);

    const alVolverAJugar = vi.fn();
    const pantalla = crearPantallaResultado({
      idJugador: JUGADOR,
      nombres: { [JUGADOR]: 'Ana' },
      personajes: { [JUGADOR]: 'Leñador' },
      contenedor: contenedor as unknown as HTMLElement,
      alVolverAJugar,
    });
    const raiz = pantalla.elemento as unknown as ElementoFalso;
    const boton = buscarPorClase(raiz, 'resultado__boton');

    expect(raiz.parent).toBe(contenedor);
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(raiz.getAttribute('role')).toBe('dialog');
    expect(boton.textContent).toBe('Volver a jugar');
    expect(buscarPorClase(raiz, 'resultado__ganador').hidden).toBe(true);

    // Con la partida en juego sigue oculta.
    pantalla.mostrar(
      crearPartida({ participantes: [{ id: JUGADOR, tipo: 'humano' }] }),
    );
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');

    // Victoria: se muestran nombre y personaje, y el botón recibe el foco.
    pantalla.mostrar(estadoVictoriaJugador());
    expect(raiz.hidden).toBe(false);
    expect(raiz.dataset['estado']).toBe('victoria');
    expect(raiz.dataset['ganador']).toBe(JUGADOR);
    expect(raiz.getAttribute('aria-label')).toBe(
      'Ganador: Ana (TÚ), personaje Leñador.',
    );
    expect(buscarPorClase(raiz, 'resultado__titulo').textContent).toBe('¡Has ganado!');
    expect(buscarPorClase(raiz, 'resultado__mensaje').textContent).toBe(
      'Ana gana la partida con Leñador.',
    );
    expect(buscarPorClase(raiz, 'resultado__rol').textContent).toBe('TÚ');
    expect(buscarPorClase(raiz, 'resultado__nombre').textContent).toBe('Ana');
    expect(buscarPorClase(raiz, 'resultado__personaje').textContent).toBe('Leñador');
    expect(buscarPorClase(raiz, 'resultado__ganador').hidden).toBe(false);
    expect(boton.enfocado).toBe(true);

    boton.clic();
    expect(alVolverAJugar).toHaveBeenCalledTimes(1);

    // Sin ganador: se oculta el bloque del ganador y se explica el final.
    pantalla.mostrar(estadoSinGanador());
    expect(raiz.hidden).toBe(false);
    expect(raiz.dataset['estado']).toBe('sin-ganador');
    expect(raiz.dataset['ganador']).toBeUndefined();
    expect(raiz.getAttribute('aria-label')).toBe('Resultados de la partida');
    expect(buscarPorClase(raiz, 'resultado__ganador').hidden).toBe(true);
    expect(buscarPorClase(raiz, 'resultado__rol').textContent).toBe('');
    expect(buscarPorClase(raiz, 'resultado__nombre').textContent).toBe('');
    expect(buscarPorClase(raiz, 'resultado__personaje').textContent).toBe('');
    expect(buscarPorClase(raiz, 'resultado__titulo').textContent).toBe('Fin de la partida');
    expect(buscarPorClase(raiz, 'resultado__mensaje').textContent).toContain(
      'No hay ganador',
    );

    // Volver a jugar: la pantalla se oculta lista para la próxima victoria.
    pantalla.ocultar();
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(boton.enfocado).toBe(false);

    // Destruir: la retira del DOM y deja de escuchar el botón.
    pantalla.destruir();
    expect(raiz.parent).toBeNull();
    expect(contenedor.hijos).toHaveLength(0);
    boton.clic();
    expect(alVolverAJugar).toHaveBeenCalledTimes(1);
  });
});
