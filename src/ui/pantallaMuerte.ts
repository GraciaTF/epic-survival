import type { EstadoPartida, IdParticipante } from '../reglas/partida';

/*
 * Pantalla de muerte del jugador de Epic Survival.
 *
 * Sigue el mismo patrón que la pantalla de resultados:
 *
 * - `crearVistaMuerte` es LÓGICA PURA: a partir del estado real de las
 *   reglas decide si el jugador local está eliminado mientras la partida
 *   sigue en juego (`fase === 'jugando'`). En ese caso presenta «HAS
 *   MUERTO» con las opciones «Seguir como observador» y «Salir».
 * - `crearPantallaMuerte` es la capa DOM: monta la capa superpuesta,
 *   enfoca «Seguir como observador» al mostrarla y avisa al llamador de
 *   cada elección.
 *
 * La pantalla no modifica la partida: mientras está visible la
 * simulación continúa para los demás participantes, y al elegir
 * observador el jugador eliminado simplemente permanece sin control.
 */

/** Estado visible de la pantalla de muerte. */
export type EstadoVistaMuerte = 'oculta' | 'visible';

/** Opciones de construcción de la vista pura de muerte. */
export interface OpcionesVistaMuerte {
  /** Identificador del participante controlado por el usuario. */
  readonly idJugador: IdParticipante;
}

/** Modelo de vista completo de la pantalla de muerte. */
export interface VistaMuerte {
  /** Estado visible de la pantalla. */
  readonly estado: EstadoVistaMuerte;
  /** true si la pantalla debe mostrarse. */
  readonly visible: boolean;
  /** Título principal (vacío si está oculta). */
  readonly titulo: string;
  /** Mensaje explicativo (vacío si está oculta). */
  readonly mensaje: string;
  /** Texto fijo del botón para seguir sin controlar al personaje. */
  readonly textoObservador: string;
  /** Texto fijo del botón para volver a la pantalla inicial. */
  readonly textoSalir: string;
}

/** Opciones de creación de la pantalla DOM de muerte. */
export interface OpcionesPantallaMuerte extends OpcionesVistaMuerte {
  /** Contenedor donde montar la pantalla (por defecto `document.body`). */
  readonly contenedor?: HTMLElement;
  /** Acción que se ejecuta al pulsar «Seguir como observador». */
  readonly alSeguirComoObservador?: () => void;
  /** Acción que se ejecuta al pulsar «Salir». */
  readonly alSalir?: () => void;
}

/** Pantalla de muerte montada en el DOM. */
export interface PantallaMuerte {
  /** Elemento raíz de la pantalla (útil para depuración o pruebas DOM). */
  readonly elemento: HTMLElement;
  /** Muestra la pantalla si el jugador local está eliminado; si no, la oculta. */
  mostrar(estado: EstadoPartida): void;
  /** Oculta la pantalla sin destruirla. */
  ocultar(): void;
  /** Retira la pantalla del DOM y suelta sus botones. */
  destruir(): void;
}

const TITULO = 'HAS MUERTO';
const MENSAJE =
  'Has agotado tus vidas. Puedes seguir como observador o salir a la pantalla inicial.';
const TEXTO_OBSERVADOR = 'Seguir como observador';
const TEXTO_SALIR = 'Salir';

/**
 * Construye la vista de muerte a partir del estado real de la partida.
 * Función pura: no modifica `estado` ni guarda estado.
 *
 * @param estado Estado actual de las reglas de la partida.
 * @param opciones Identificador del jugador local.
 * @returns Vista visible solo si el jugador está eliminado con la partida en juego.
 */
export function crearVistaMuerte(
  estado: EstadoPartida,
  opciones: OpcionesVistaMuerte,
): VistaMuerte {
  const jugador = estado.participantes.find(
    (participante) => participante.id === opciones.idJugador,
  );
  const visible =
    estado.fase === 'jugando' && jugador !== undefined && jugador.eliminado;

  if (!visible) {
    return {
      estado: 'oculta',
      visible: false,
      titulo: '',
      mensaje: '',
      textoObservador: TEXTO_OBSERVADOR,
      textoSalir: TEXTO_SALIR,
    };
  }

  return {
    estado: 'visible',
    visible: true,
    titulo: TITULO,
    mensaje: MENSAJE,
    textoObservador: TEXTO_OBSERVADOR,
    textoSalir: TEXTO_SALIR,
  };
}

/**
 * Crea y monta la pantalla de muerte superpuesta al lienzo. Empieza
 * oculta hasta que `mostrar` recibe una partida con el jugador eliminado.
 *
 * @param opciones Jugador local, contenedor y acciones de los botones.
 * @returns Instancia con `elemento`, `mostrar`, `ocultar` y `destruir`.
 */
export function crearPantallaMuerte(
  opciones: OpcionesPantallaMuerte,
): PantallaMuerte {
  const documento = opciones.contenedor?.ownerDocument ?? document;
  const raiz = documento.createElement('section');
  raiz.className = 'muerte';
  raiz.hidden = true;
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-label', 'Pantalla de muerte');
  raiz.dataset['estado'] = 'oculta';

  const panel = documento.createElement('div');
  panel.className = 'muerte__panel';

  const titulo = documento.createElement('h2');
  titulo.className = 'muerte__titulo';

  const mensaje = documento.createElement('p');
  mensaje.className = 'muerte__mensaje';

  const acciones = documento.createElement('div');
  acciones.className = 'muerte__acciones';

  const botonObservador = documento.createElement('button');
  botonObservador.type = 'button';
  botonObservador.className = 'muerte__boton muerte__boton--observador';

  const botonSalir = documento.createElement('button');
  botonSalir.type = 'button';
  botonSalir.className = 'muerte__boton muerte__boton--salir';

  const manejarObservador = (): void => {
    opciones.alSeguirComoObservador?.();
  };
  const manejarSalir = (): void => {
    opciones.alSalir?.();
  };
  botonObservador.addEventListener('click', manejarObservador);
  botonSalir.addEventListener('click', manejarSalir);

  acciones.append(botonObservador, botonSalir);
  panel.append(titulo, mensaje, acciones);
  raiz.appendChild(panel);
  (opciones.contenedor ?? documento.body).appendChild(raiz);

  return {
    elemento: raiz,
    mostrar(estado: EstadoPartida): void {
      const vista = crearVistaMuerte(estado, opciones);
      if (!vista.visible) {
        this.ocultar();
        return;
      }

      raiz.dataset['estado'] = vista.estado;
      titulo.textContent = vista.titulo;
      mensaje.textContent = vista.mensaje;
      botonObservador.textContent = vista.textoObservador;
      botonSalir.textContent = vista.textoSalir;
      raiz.hidden = false;
      botonObservador.focus();
    },
    ocultar(): void {
      raiz.hidden = true;
      raiz.dataset['estado'] = 'oculta';
      botonObservador.blur();
      botonSalir.blur();
    },
    destruir(): void {
      botonObservador.removeEventListener('click', manejarObservador);
      botonSalir.removeEventListener('click', manejarSalir);
      raiz.remove();
    },
  };
}
