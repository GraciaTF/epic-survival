import { describe, expect, it, vi } from 'vitest';
import { crearPantallaInicial, crearVistaInicial } from './pantallaInicial';

/*
 * Pruebas de la pantalla inicial de Epic Survival.
 *
 * - `crearVistaInicial` es lógica pura: título, mensaje y texto del botón
 *   «Jugar partida».
 * - `crearPantallaInicial` es la capa DOM. Se inyecta un doble mínimo de
 *   DOM para comprobar que se monta oculta, que `mostrar()` la hace
 *   visible y enfoca el botón, que el clic avisa al llamador y que
 *   `ocultar()` y `destruir()` dejan de mostrar/escuchar.
 */

describe('crearVistaInicial: lógica pura', () => {
  it('ofrece el título, el mensaje y el botón «Jugar partida»', () => {
    expect(crearVistaInicial()).toEqual({
      titulo: 'Epic Survival',
      mensaje: 'Sobrevive a los peligros y sé el último superviviente de la isla.',
      textoBoton: 'Jugar partida',
    });
    // Cada llamada devuelve un modelo nuevo e inmutable para el llamador.
    expect(crearVistaInicial()).not.toBe(crearVistaInicial());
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

describe('crearPantallaInicial: capa DOM y botón Jugar partida', () => {
  it('monta la pantalla oculta, la muestra enfocando el botón y avisa al pulsar', () => {
    const { documento, contenedor } = crearBancoDom();
    expect(documento.body.hijos).toEqual([contenedor]);

    const alJugar = vi.fn();
    const pantalla = crearPantallaInicial({
      contenedor: contenedor as unknown as HTMLElement,
      alJugar,
    });
    const raiz = pantalla.elemento as unknown as ElementoFalso;
    const titulo = buscarPorClase(raiz, 'inicio__titulo');
    const mensaje = buscarPorClase(raiz, 'inicio__mensaje');
    const boton = buscarPorClase(raiz, 'inicio__boton');

    expect(raiz.parent).toBe(contenedor);
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(raiz.getAttribute('role')).toBe('dialog');
    expect(raiz.getAttribute('aria-modal')).toBe('true');
    expect(raiz.getAttribute('aria-label')).toBe('Pantalla inicial');
    expect(titulo.textContent).toBe('Epic Survival');
    expect(mensaje.textContent).toBe(
      'Sobrevive a los peligros y sé el último superviviente de la isla.',
    );
    expect(boton.textContent).toBe('Jugar partida');
    expect(boton.type).toBe('button');
    expect(boton.enfocado).toBe(false);

    // Mostrar: visible y foco en «Jugar partida».
    pantalla.mostrar();
    expect(raiz.hidden).toBe(false);
    expect(raiz.dataset['estado']).toBe('visible');
    expect(boton.enfocado).toBe(true);

    // Pulsar: avisa una vez para iniciar la partida nueva.
    boton.clic();
    expect(alJugar).toHaveBeenCalledTimes(1);

    // Ocultar: vuelve a quedar oculta y sin foco.
    pantalla.ocultar();
    expect(raiz.hidden).toBe(true);
    expect(raiz.dataset['estado']).toBe('oculta');
    expect(boton.enfocado).toBe(false);

    // Se puede volver a mostrar (p. ej. tras «Salir» de una partida).
    pantalla.mostrar();
    expect(raiz.hidden).toBe(false);
    expect(boton.enfocado).toBe(true);

    // Destruir: sale del DOM y deja de escuchar el botón.
    pantalla.destruir();
    expect(raiz.parent).toBeNull();
    expect(contenedor.hijos).toHaveLength(0);
    boton.clic();
    expect(alJugar).toHaveBeenCalledTimes(1);
  });
});
