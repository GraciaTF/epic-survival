/*
 * Pantalla inicial de Epic Survival.
 *
 * Sigue el mismo patrón que la pantalla de resultados
 * (`src/ui/pantallaResultado.ts`):
 *
 * - `crearVistaInicial` es LÓGICA PURA: devuelve los textos fijos que
 *   presenta la pantalla al arrancar o tras salir de una partida.
 * - `crearPantallaInicial` es la capa DOM: monta la capa superpuesta al
 *   lienzo, enfoca el botón «Jugar partida» al mostrarla y avisa al
 *   llamador cuando se pulsa para iniciar una partida nueva desde cero.
 */

/** Textos listos para presentar de la pantalla inicial. */
export interface VistaInicial {
  /** Título principal del juego. */
  readonly titulo: string;
  /** Breve explicación del objetivo. */
  readonly mensaje: string;
  /** Texto fijo del botón para comenzar la partida. */
  readonly textoBoton: string;
}

/** Opciones de creación de la pantalla inicial DOM. */
export interface OpcionesPantallaInicial {
  /** Contenedor donde montar la pantalla (por defecto `document.body`). */
  readonly contenedor?: HTMLElement;
  /** Acción que se ejecuta al pulsar «Jugar partida». */
  readonly alJugar?: () => void;
}

/** Pantalla inicial montada en el DOM. */
export interface PantallaInicial {
  /** Elemento raíz de la pantalla (útil para depuración o pruebas DOM). */
  readonly elemento: HTMLElement;
  /** Muestra la pantalla y enfoca «Jugar partida». */
  mostrar(): void;
  /** Oculta la pantalla sin destruirla. */
  ocultar(): void;
  /** Retira la pantalla del DOM y suelta su botón. */
  destruir(): void;
}

const TITULO = 'Epic Survival';
const MENSAJE = 'Sobrevive a los peligros y sé el último superviviente de la isla.';
const TEXTO_BOTON = 'Jugar partida';

/**
 * Construye la vista pura de la pantalla inicial.
 *
 * @returns Título, mensaje y texto del botón «Jugar partida».
 */
export function crearVistaInicial(): VistaInicial {
  return {
    titulo: TITULO,
    mensaje: MENSAJE,
    textoBoton: TEXTO_BOTON,
  };
}

/**
 * Crea y monta la pantalla inicial superpuesta al lienzo. Empieza oculta;
 * el llamador decide cuándo mostrarla (al arrancar o tras «Salir»).
 *
 * @param opciones Contenedor y acción del botón «Jugar partida».
 * @returns Instancia con `elemento`, `mostrar`, `ocultar` y `destruir`.
 */
export function crearPantallaInicial(
  opciones: OpcionesPantallaInicial = {},
): PantallaInicial {
  const documento = opciones.contenedor?.ownerDocument ?? document;
  const vista = crearVistaInicial();

  const raiz = documento.createElement('section');
  raiz.className = 'inicio';
  raiz.hidden = true;
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-label', 'Pantalla inicial');
  raiz.dataset['estado'] = 'oculta';

  const panel = documento.createElement('div');
  panel.className = 'inicio__panel';

  const titulo = documento.createElement('h1');
  titulo.className = 'inicio__titulo';
  titulo.textContent = vista.titulo;

  const mensaje = documento.createElement('p');
  mensaje.className = 'inicio__mensaje';
  mensaje.textContent = vista.mensaje;

  const boton = documento.createElement('button');
  boton.type = 'button';
  boton.className = 'inicio__boton';
  boton.textContent = vista.textoBoton;

  const manejarClick = (): void => {
    opciones.alJugar?.();
  };
  boton.addEventListener('click', manejarClick);

  panel.append(titulo, mensaje, boton);
  raiz.appendChild(panel);
  (opciones.contenedor ?? documento.body).appendChild(raiz);

  return {
    elemento: raiz,
    mostrar(): void {
      raiz.dataset['estado'] = 'visible';
      raiz.hidden = false;
      boton.focus();
    },
    ocultar(): void {
      raiz.hidden = true;
      raiz.dataset['estado'] = 'oculta';
      boton.blur();
    },
    destruir(): void {
      boton.removeEventListener('click', manejarClick);
      raiz.remove();
    },
  };
}
