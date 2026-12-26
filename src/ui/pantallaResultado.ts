import type {
  EstadoPartida,
  IdParticipante,
  Participante,
  TipoParticipante,
} from '../reglas/partida';

/*
 * Pantalla de resultados de Epic Survival.
 *
 * El módulo sigue el mismo patrón que el HUD (src/ui/hud.ts) y separa dos
 * responsabilidades:
 *
 * - `crearVistaResultado` es LÓGICA PURA: transforma el estado real de las
 *   reglas en los datos que debe presentar la pantalla. No conoce Three.js
 *   ni el DOM y se puede probar directamente en Node.
 * - `crearPantallaResultado` es la capa DOM: monta una capa superpuesta al
 *   lienzo, la rellena con la vista pura y avisa al llamador cuando se
 *   pulsa «Volver a jugar».
 *
 * Estados de la vista:
 * - `oculta`: la partida sigue en juego; no se muestra nada.
 * - `victoria`: la partida terminó con ganador (jugador humano o CPU).
 * - `sin-ganador`: la partida terminó sin nadie con vida (p. ej. todos
 *   eliminados en el mismo paso).
 */

/** Estado visible de la pantalla de resultados. */
export type EstadoVistaResultado = 'oculta' | 'victoria' | 'sin-ganador';

/** Opciones de construcción de la vista pura de resultados. */
export interface OpcionesVistaResultado {
  /** Identificador del participante controlado por el usuario. */
  readonly idJugador: IdParticipante;
  /**
   * Nombres visibles de los participantes por identificador. Si falta
   * uno se usa un nombre de respaldo derivado del tipo y del orden.
   */
  readonly nombres?: Readonly<Record<IdParticipante, string>>;
  /**
   * Nombre del personaje (configuración visual) de cada participante.
   * Si falta uno se usa el nombre visible del participante.
   */
  readonly personajes?: Readonly<Record<IdParticipante, string>>;
}

/** Datos del ganador listos para presentar. */
export interface GanadorResultado {
  /** Identificador real del participante en la partida. */
  readonly id: IdParticipante;
  /** Nombre visible del participante (configurado o de respaldo). */
  readonly nombre: string;
  /** Nombre del personaje que encarna, o el nombre si no se configuró. */
  readonly personaje: string;
  /** Quién lo controla según las reglas. */
  readonly tipo: TipoParticipante;
  /** true solo si lo controla el usuario local. */
  readonly esJugador: boolean;
  /** Insignia de rol: TÚ, CPU o JUGADOR. */
  readonly rol: 'TÚ' | 'CPU' | 'JUGADOR';
  /** Texto accesible de la victoria. */
  readonly descripcion: string;
}

/** Modelo de vista completo de la pantalla de resultados. */
export interface VistaResultado {
  /** Estado visible de la pantalla. */
  readonly estado: EstadoVistaResultado;
  /** true si la pantalla debe mostrarse (victoria o sin ganador). */
  readonly visible: boolean;
  /** Título principal de la pantalla (vacío si está oculta). */
  readonly titulo: string;
  /** Mensaje explicativo de la pantalla (vacío si está oculta). */
  readonly mensaje: string;
  /** Datos del ganador, o null si está oculta o no hay ganador. */
  readonly ganador: GanadorResultado | null;
  /** Texto fijo del botón para empezar una partida nueva. */
  readonly textoBoton: string;
}

/** Opciones de creación de la pantalla DOM de resultados. */
export interface OpcionesPantallaResultado extends OpcionesVistaResultado {
  /** Contenedor donde montar la pantalla (por defecto `document.body`). */
  readonly contenedor?: HTMLElement;
  /** Acción que se ejecuta al pulsar «Volver a jugar». */
  readonly alVolverAJugar?: () => void;
}

/** Pantalla de resultados montada en el DOM. */
export interface PantallaResultado {
  /** Elemento raíz de la pantalla (útil para depuración o pruebas DOM). */
  readonly elemento: HTMLElement;
  /** Muestra los resultados del estado o la oculta si la partida sigue. */
  mostrar(estado: EstadoPartida): void;
  /** Oculta la pantalla sin destruirla. */
  ocultar(): void;
  /** Retira la pantalla del DOM y suelta su botón. */
  destruir(): void;
}

const TEXTO_BOTON = 'Volver a jugar';
const MENSAJE_SIN_GANADOR = 'No hay ganador: todos los participantes han sido eliminados.';

/** Nombres de respaldo para participantes sin nombre configurado. */
function nombreRespaldo(
  participante: Participante,
  esJugador: boolean,
  numeroCpu: number,
  numeroHumano: number,
): string {
  if (participante.tipo === 'cpu') {
    return `CPU ${numeroCpu}`;
  }
  return esJugador ? 'Jugador' : `Jugador ${numeroHumano}`;
}

/**
 * Construye la vista de la pantalla de resultados a partir del estado real
 * de la partida. Función pura: no modifica `estado` ni guarda estado.
 *
 * @param estado Estado actual de las reglas de la partida.
 * @param opciones Identificador del jugador y nombres opcionales.
 * @returns Estado visible, título, mensaje y ganador listos para pintar.
 */
export function crearVistaResultado(
  estado: EstadoPartida,
  opciones: OpcionesVistaResultado,
): VistaResultado {
  if (estado.fase !== 'finalizada') {
    return {
      estado: 'oculta',
      visible: false,
      titulo: '',
      mensaje: '',
      ganador: null,
      textoBoton: TEXTO_BOTON,
    };
  }

  const idGanador = estado.ganador;
  if (idGanador === null) {
    return {
      estado: 'sin-ganador',
      visible: true,
      titulo: 'Fin de la partida',
      mensaje: MENSAJE_SIN_GANADOR,
      ganador: null,
      textoBoton: TEXTO_BOTON,
    };
  }

  let numeroCpu = 0;
  let numeroHumano = 0;
  for (const participante of estado.participantes) {
    if (participante.tipo === 'cpu') {
      numeroCpu++;
    } else {
      numeroHumano++;
    }
    if (participante.id !== idGanador) {
      continue;
    }

    const esJugador = participante.id === opciones.idJugador;
    const rol: GanadorResultado['rol'] = esJugador
      ? 'TÚ'
      : participante.tipo === 'cpu'
        ? 'CPU'
        : 'JUGADOR';
    const nombreConfigurado = opciones.nombres?.[participante.id]?.trim();
    const nombre =
      nombreConfigurado !== undefined && nombreConfigurado.length > 0
        ? nombreConfigurado
        : nombreRespaldo(participante, esJugador, numeroCpu, numeroHumano);
    const personajeConfigurado = opciones.personajes?.[participante.id]?.trim();
    const personaje =
      personajeConfigurado !== undefined && personajeConfigurado.length > 0
        ? personajeConfigurado
        : nombre;
    const titulo = esJugador
      ? '¡Has ganado!'
      : participante.tipo === 'cpu'
        ? '¡Ha ganado la CPU!'
        : '¡Ha ganado otro jugador!';
    const mensaje =
      nombre === personaje
        ? `${nombre} gana la partida.`
        : `${nombre} gana la partida con ${personaje}.`;

    return {
      estado: 'victoria',
      visible: true,
      titulo,
      mensaje,
      ganador: {
        id: participante.id,
        nombre,
        personaje,
        tipo: participante.tipo,
        esJugador,
        rol,
        descripcion: `Ganador: ${nombre} (${rol}), personaje ${personaje}.`,
      },
      textoBoton: TEXTO_BOTON,
    };
  }

  // Estado incoherente (ganador que no está en el plantel): se presenta
  // como final sin ganador en vez de romper la interfaz.
  return {
    estado: 'sin-ganador',
    visible: true,
    titulo: 'Fin de la partida',
    mensaje: MENSAJE_SIN_GANADOR,
    ganador: null,
    textoBoton: TEXTO_BOTON,
  };
}

/**
 * Crea y monta la pantalla de resultados superpuesta al lienzo. Permanece
 * oculta hasta que `mostrar` recibe una partida finalizada.
 *
 * @param opciones Jugador local, nombres, contenedor y acción del botón.
 * @returns Instancia con `elemento`, `mostrar`, `ocultar` y `destruir`.
 */
export function crearPantallaResultado(
  opciones: OpcionesPantallaResultado,
): PantallaResultado {
  const documento = opciones.contenedor?.ownerDocument ?? document;
  const raiz = documento.createElement('section');
  raiz.className = 'resultado';
  raiz.hidden = true;
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-label', 'Resultados de la partida');
  raiz.dataset['estado'] = 'oculta';

  const panel = documento.createElement('div');
  panel.className = 'resultado__panel';

  const titulo = documento.createElement('h2');
  titulo.className = 'resultado__titulo';

  const mensaje = documento.createElement('p');
  mensaje.className = 'resultado__mensaje';

  const bloqueGanador = documento.createElement('div');
  bloqueGanador.className = 'resultado__ganador';
  bloqueGanador.hidden = true;

  const filaNombre = documento.createElement('p');
  filaNombre.className = 'resultado__dato';
  const etiquetaNombre = documento.createElement('span');
  etiquetaNombre.className = 'resultado__etiqueta';
  etiquetaNombre.textContent = 'Nombre';
  const valorNombre = documento.createElement('span');
  valorNombre.className = 'resultado__valor resultado__nombre';
  filaNombre.append(etiquetaNombre, valorNombre);

  const filaPersonaje = documento.createElement('p');
  filaPersonaje.className = 'resultado__dato';
  const etiquetaPersonaje = documento.createElement('span');
  etiquetaPersonaje.className = 'resultado__etiqueta';
  etiquetaPersonaje.textContent = 'Personaje';
  const valorPersonaje = documento.createElement('span');
  valorPersonaje.className = 'resultado__valor resultado__personaje';
  filaPersonaje.append(etiquetaPersonaje, valorPersonaje);

  const rol = documento.createElement('span');
  rol.className = 'resultado__rol';

  bloqueGanador.append(rol, filaNombre, filaPersonaje);

  const boton = documento.createElement('button');
  boton.type = 'button';
  boton.className = 'resultado__boton';
  boton.textContent = TEXTO_BOTON;

  const manejarClick = (): void => {
    opciones.alVolverAJugar?.();
  };
  boton.addEventListener('click', manejarClick);

  panel.append(titulo, mensaje, bloqueGanador, boton);
  raiz.appendChild(panel);
  (opciones.contenedor ?? documento.body).appendChild(raiz);

  return {
    elemento: raiz,
    mostrar(estado: EstadoPartida): void {
      const vista = crearVistaResultado(estado, opciones);
      if (!vista.visible) {
        this.ocultar();
        return;
      }

      raiz.dataset['estado'] = vista.estado;
      raiz.setAttribute('aria-label', 'Resultados de la partida');
      titulo.textContent = vista.titulo;
      mensaje.textContent = vista.mensaje;
      boton.textContent = vista.textoBoton;

      if (vista.ganador !== null) {
        bloqueGanador.hidden = false;
        raiz.dataset['ganador'] = vista.ganador.id;
        raiz.setAttribute('aria-label', vista.ganador.descripcion);
        rol.textContent = vista.ganador.rol;
        valorNombre.textContent = vista.ganador.nombre;
        valorPersonaje.textContent = vista.ganador.personaje;
      } else {
        bloqueGanador.hidden = true;
        delete raiz.dataset['ganador'];
        rol.textContent = '';
        valorNombre.textContent = '';
        valorPersonaje.textContent = '';
      }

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
