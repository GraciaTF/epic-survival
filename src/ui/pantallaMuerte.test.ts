import { describe, expect, it, vi } from 'vitest';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, IdParticipante } from '../reglas/partida';
import { crearPantallaMuerte, crearVistaMuerte } from './pantallaMuerte';

/*
 * Pruebas de la pantalla de muerte de Epic Survival.
 *
 * - `crearVistaMuerte` es lógica pura: solo se muestra si el jugador
 *   local está eliminado y la partida sigue en juego; con la partida
 *   finalizada, el jugador vivo o un id inexistente queda oculta.
 * - `crearPantallaMuerte` es la capa DOM. Se inyecta un doble mínimo de
 *   DOM para comprobar que se monta oculta, que `mostrar()` pinta «HAS
 *   MUERTO» con «Seguir como observador» y «Salir», enfoca el botón de
 *   observador, oculta el aviso si el estado deja de aplicar y que los
 *   botones avisan hasta `destruir()`.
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

function estadoJugadorEliminadoJugando(): EstadoPartida {
  const estado = crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
    vidasIniciales: 1,
  });
  return eliminar(estado, JUGADOR);
}

function estadoJugadorActivo(): EstadoPartida {
  const estado = crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
  });
  return eliminar(estado, 'cpu-1');
}

function estadoJugadorEliminadoFinalizada(): EstadoPartida {
  let estado = crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: 'cpu-1', tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
    vidasIniciales: 1,
  });
  estado = eliminar(estado, JUGADOR);
  return eliminar(estado, 'cpu-1');
}

describe('crearVistaMuerte: lógica pura', () => {
  it('muestra «HAS MUERTO» cuando el jugador está eliminado y la partida sigue', () => {
    const estado = estadoJugadorEliminadoJugando();
    expect(estado.fase).toBe('jugando');
    const jugador = estado.participantes.find((p) => p.id === JUGADOR);
    expect(jugador?.eliminado).toBe(true);

    const vista = crearVistaMuerte(estado, { idJugador: JUGADOR });
    expect(vista.estado).toBe('visible');
    expect(vista.visible).toBe(true);
    expect(vista.titulo).toBe('HAS MUERTO');
    expect(vista.mensaje).toContain('vidas');
    expect(vista.textoObservador).toBe('Seguir como observador');
    expect(vista.textoSalir).toBe('Salir');
  });

  it('permanece oculta con el jugador vivo, con la partida finalizada o sin el jugador', () => {
    const jugadorActivo = estadoJugadorActivo();
    expect(crearVistaMuerte(jugadorActivo, { idJugador: JUGADOR })).toMatchObject({
      estado: 'oculta',
      visible: false,
      titulo: '',
      mensaje: '',
      textoObservador: 'Seguir como observador',
      textoSalir: 'Salir',
    });

    // Otro participante eliminado no dispara la muerte del jugador local.
    const otroEliminado = eliminar(
      crearPartida({
        participantes: [
          { id: JUGADOR, tipo: 'humano' },
          { id: 'cpu-1', tipo: 'cpu' },
          { id: 'cpu-2', tipo: 'cpu' },
        ],
        vidasIniciales: 1,
      }),
      'cpu-1',
    );
    expect(crearVistaMuerte(otroEliminado, { idJugador: JUGADOR }).visible).toBe(false);

    // Con la partida ya finalizada manda la pantalla de resultados.
    const finalizada = estadoJugadorEliminadoFinalizada();
    expect(finalizada.fase).toBe('finalizada');
    expect(crearVistaMuerte(finalizada, { idJugador: JUGADOR }).visible).toBe(false);
    expect(crearVistaMuerte(finalizada, { idJugador: JUGADOR }).estado).toBe('oculta');

    // Identificador inexistente: no hay jugador que haya muerto.
    expect(
      crearVistaMuerte(estadoJugadorEliminadoJugando(), { idJugador: 'otro' }).visible,
    ).toBe(false);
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

describe('crearPantallaMuerte: capa DOM, observador y salida', () => {
  it('monta el aviso oculto, enfoca el observador, oculta si no aplica y avisa con ambos botones', () => {
    const { documento, contenedor } = crearBancoDom();
    expect(documento.body.hijos).toEqual([contenedor]);

    const alSeguirComoObservador = vi.fn();
    const alSalir = vi.fn();
    const pantalla = crearPantallaMuerte({
      idJugador: JUGADOR,
      contenedor: contenedor as unknown as HTMLElement,
      alSeguirComoObservador,
      alSalir,
    });
    const raiz = pantalla.elemento as unknown as ElementoFalso;
    const titulo = buscarPorClase(raiz, 'muerte__titulo');
    const mensaje = buscarPorClase(raiz, 'muerte__mensaje');
    const botonObservador = buscarPorClase(raiz, 'muerte__boton--observador');
    const botonSalir = buscarPorClase(raiz, 'muerte__boton--salir');

    expect(raiz.parent).toBe(contenedor);
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(raiz.getAttribute('role')).toBe('dialog');
    expect(raiz.getAttribute('aria-modal')).toBe('true');
    expect(raiz.getAttribute('aria-label')).toBe('Pantalla de muerte');

    // Mostrar con el jugador eliminado: pinta los textos y enfoca observador.
    pantalla.mostrar(estadoJugadorEliminadoJugando());
    expect(raiz.hidden).toBe(false);
    expect(raiz.dataset['estado']).toBe('visible');
    expect(titulo.textContent).toBe('HAS MUERTO');
    expect(mensaje.textContent).toContain('vidas');
    expect(botonObservador.textContent).toBe('Seguir como observador');
    expect(botonSalir.textContent).toBe('Salir');
    expect(botonObservador.enfocado).toBe(true);
    expect(botonSalir.enfocado).toBe(false);

    // Cada botón avisa de su acción.
    botonObservador.clic();
    expect(alSeguirComoObservador).toHaveBeenCalledTimes(1);
    botonSalir.clic();
    expect(alSalir).toHaveBeenCalledTimes(1);

    // Si el estado deja de aplicar (jugador vivo), el aviso se oculta.
    pantalla.mostrar(estadoJugadorActivo());
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(botonObservador.enfocado).toBe(false);

    // Con la partida finalizada tampoco se queda visible.
    pantalla.mostrar(estadoJugadorEliminadoJugando());
    expect(raiz.hidden).toBe(false);
    pantalla.mostrar(estadoJugadorEliminadoFinalizada());
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');

    // Ocultar manualmente (p. ej. al presentar resultados o salir).
    pantalla.mostrar(estadoJugadorEliminadoJugando());
    expect(raiz.hidden).toBe(false);
    pantalla.ocultar();
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(botonObservador.enfocado).toBe(false);

    // Destruir: retira la pantalla y deja de escuchar ambos botones.
    pantalla.destruir();
    expect(raiz.parent).toBeNull();
    expect(contenedor.hijos).toHaveLength(0);
    botonObservador.clic();
    botonSalir.clic();
    expect(alSeguirComoObservador).toHaveBeenCalledTimes(1);
    expect(alSalir).toHaveBeenCalledTimes(1);
  });
});
