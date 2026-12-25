import { CONFIG } from '../config';
import type {
  EstadoPartida,
  IdParticipante,
  Participante,
  TipoParticipante,
} from '../reglas/partida';

/*
 * Marcador de vidas (HUD) de Epic Survival: Paso 6.
 *
 * El módulo separa dos responsabilidades:
 *
 * - `crearVistaHud` es LÓGICA PURA: transforma el `EstadoPartida` real
 *   (participantes, vidas y eliminados) en la vista que debe mostrar el
 *   marcador. No toca el DOM ni mantiene contadores propios: cada vez
 *   que se llama parte del estado de las reglas, de modo que no hay
 *   vidas duplicadas ni inventadas. Se puede probar en Node.
 * - `crearHud` es la capa DOM: crea el marcador HTML superpuesto al
 *   lienzo de Three.js y lo repinta cuando cambia el estado recibido.
 *   El marcador entero tiene `pointer-events: none` (estilos en
 *   src/style.css), así que no intercepta ratón, teclado ni táctil.
 *
 * Presentación:
 * - Muestra a TODOS los participantes en el orden del estado, tanto
 *   jugadores como CPU, incluidos los eliminados.
 * - Cada tarjeta tiene tres corazones (CONFIG.reglas.vidasIniciales):
 *   llenos hasta sus vidas actuales y vacíos para las perdidas.
 * - El participante controlado por el usuario (`idJugador`) recibe la
 *   clase `hud-participante--jugador`, la insignia "TÚ" y un marco
 *   dorado que lo distingue de las CPU.
 * - Un participante eliminado recibe `hud-participante--eliminado` y
 *   una banda "Eliminado"; sus corazones quedan vacíos si sus vidas son
 *   0. No se presentan pantallas de victoria ni de derrota.
 */

/** Opciones del modelo de vista del HUD. */
export interface OpcionesVistaHud {
  /** Identificador del participante controlado por el usuario. */
  readonly idJugador: IdParticipante;
  /**
   * Nombres visibles opcionales por identificador (p. ej. el nombre del
   * personaje configurado). Si falta uno se usa un nombre de respaldo
   * derivado del tipo y del orden del participante.
   */
  readonly nombres?: Readonly<Record<IdParticipante, string>>;
}

/** Etiqueta visual del rol de un participante en el marcador. */
export type RolHud = 'TÚ' | 'CPU' | 'JUGADOR';

/** Datos ya preparados para pintar la tarjeta de un participante. */
export interface ParticipanteHud {
  /** Identificador real del participante en la partida. */
  readonly id: IdParticipante;
  /** Nombre visible (configurado o de respaldo). */
  readonly nombre: string;
  /** Quién controla al participante según las reglas. */
  readonly tipo: TipoParticipante;
  /** true solo para el personaje controlado por el usuario. */
  readonly esJugador: boolean;
  /** Insignia de rol que se muestra en la tarjeta. */
  readonly rol: RolHud;
  /** Vidas reales del participante en el estado de reglas. */
  readonly vidas: number;
  /** Número total de corazones dibujados (al menos las iniciales). */
  readonly totalVidas: number;
  /** true si las reglas lo dan por eliminado. */
  readonly eliminado: boolean;
  /** Un elemento por corazón: true = lleno, false = vacío. */
  readonly corazones: readonly boolean[];
  /** Texto accesible de la tarjeta (aria-label). */
  readonly descripcion: string;
}

/** Modelo de vista completo del marcador. */
export interface VistaHud {
  /** Todos los participantes, en el mismo orden que el estado. */
  readonly participantes: readonly ParticipanteHud[];
}

/** Opciones de creación del HUD DOM. */
export interface OpcionesHud extends OpcionesVistaHud {
  /** Contenedor donde montar el marcador (por defecto `document.body`). */
  readonly contenedor?: HTMLElement;
}

/** Instancia del marcador montado en el DOM. */
export interface Hud {
  /** Elemento raíz del marcador (útil para depuración o pruebas DOM). */
  readonly elemento: HTMLElement;
  /** Repinta el marcador a partir del estado real de las reglas. */
  actualizar(estado: EstadoPartida): void;
  /** Retira el marcador del DOM. */
  destruir(): void;
}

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
 * Construye la vista del HUD a partir del estado real de la partida.
 *
 * Es una función pura: no modifica `estado` y no guarda estado propio.
 * No filtra participantes (también aparecen los eliminados) y obtiene
 * vidas y eliminación directamente de `estado.participantes`.
 *
 * @param estado Estado actual de las reglas de la partida.
 * @param opciones Identificador del jugador controlado y nombres opcionales.
 * @returns Participantes con corazones, rol y estado listos para pintar.
 */
export function crearVistaHud(estado: EstadoPartida, opciones: OpcionesVistaHud): VistaHud {
  let numeroCpu = 0;
  let numeroHumano = 0;

  const participantes = estado.participantes.map((participante): ParticipanteHud => {
    if (participante.tipo === 'cpu') {
      numeroCpu++;
    } else {
      numeroHumano++;
    }
    const esJugador = participante.id === opciones.idJugador;
    const rol: RolHud = esJugador ? 'TÚ' : participante.tipo === 'cpu' ? 'CPU' : 'JUGADOR';
    const nombreConfigurado = opciones.nombres?.[participante.id]?.trim();
    const nombre =
      nombreConfigurado !== undefined && nombreConfigurado.length > 0
        ? nombreConfigurado
        : nombreRespaldo(participante, esJugador, numeroCpu, numeroHumano);

    // Los corazones reflejan las vidas reales; nunca se dibujan menos de
    // las iniciales ni se ocultan vidas si el estado trae más.
    const totalVidas = Math.max(CONFIG.reglas.vidasIniciales, participante.vidas);
    const corazones = Array.from({ length: totalVidas }, (_, indice) => indice < participante.vidas);
    const estadoVida = participante.eliminado
      ? 'eliminado'
      : `${participante.vidas} de ${totalVidas} vidas`;

    return {
      id: participante.id,
      nombre,
      tipo: participante.tipo,
      esJugador,
      rol,
      vidas: participante.vidas,
      totalVidas,
      eliminado: participante.eliminado,
      corazones,
      descripcion: `${nombre} (${rol}): ${estadoVida}`,
    };
  });

  return { participantes };
}

/** Forma del corazón (viewBox 24×24). */
const FORMA_CORAZON =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 ' +
  '3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 ' +
  '3.78-3.4 6.86-8.55 11.54L12 21.35z';

const ESPACIO_SVG = 'http://www.w3.org/2000/svg';

/** Crea un corazón SVG lleno o vacío. */
function crearCorazon(lleno: boolean, documento: Document): SVGSVGElement {
  const corazon = documento.createElementNS(ESPACIO_SVG, 'svg');
  corazon.setAttribute('viewBox', '0 0 24 24');
  corazon.setAttribute('aria-hidden', 'true');
  corazon.setAttribute('focusable', 'false');
  corazon.classList.add('hud-corazon', lleno ? 'hud-corazon--lleno' : 'hud-corazon--vacio');

  const forma = documento.createElementNS(ESPACIO_SVG, 'path');
  forma.setAttribute('d', FORMA_CORAZON);
  corazon.appendChild(forma);
  return corazon;
}

/** Crea la tarjeta HTML de un participante. */
function crearTarjeta(participante: ParticipanteHud, documento: Document): HTMLLIElement {
  const tarjeta = documento.createElement('li');
  tarjeta.className = 'hud-participante';
  tarjeta.dataset['participante'] = participante.id;
  if (participante.esJugador) {
    tarjeta.classList.add('hud-participante--jugador');
  }
  if (participante.eliminado) {
    tarjeta.classList.add('hud-participante--eliminado');
  }
  tarjeta.setAttribute('aria-label', participante.descripcion);

  const cabecera = documento.createElement('div');
  cabecera.className = 'hud-participante__cabecera';

  const nombre = documento.createElement('span');
  nombre.className = 'hud-participante__nombre';
  nombre.textContent = participante.nombre;

  const rol = documento.createElement('span');
  rol.className = 'hud-participante__rol';
  rol.textContent = participante.rol;

  cabecera.append(nombre, rol);

  const vidas = documento.createElement('div');
  vidas.className = 'hud-participante__vidas';
  vidas.setAttribute('aria-hidden', 'true');
  for (const lleno of participante.corazones) {
    vidas.appendChild(crearCorazon(lleno, documento));
  }

  tarjeta.append(cabecera, vidas);

  if (participante.eliminado) {
    const eliminado = documento.createElement('span');
    eliminado.className = 'hud-participante__eliminado';
    eliminado.textContent = 'Eliminado';
    tarjeta.appendChild(eliminado);
  }

  return tarjeta;
}

/**
 * Crea y monta el marcador HTML de vidas sobre el lienzo del juego.
 *
 * El elemento se añade al contenedor indicado (o a `document.body`) y
 * se actualiza únicamente cuando cambia la referencia del estado de
 * reglas: las reglas devuelven el mismo estado si nada cambió, así que
 * no se repinta en cada paso fijo sin motivo.
 *
 * @param opciones Identificador del jugador, nombres y contenedor.
 * @returns Instancia con `elemento`, `actualizar` y `destruir`.
 */
export function crearHud(opciones: OpcionesHud): Hud {
  const documento = opciones.contenedor?.ownerDocument ?? document;
  const raiz = documento.createElement('aside');
  raiz.className = 'hud';
  raiz.setAttribute('aria-label', 'Marcador de vidas');

  const titulo = documento.createElement('h2');
  titulo.className = 'hud__titulo';
  titulo.textContent = 'Supervivientes';

  const lista = documento.createElement('ul');
  lista.className = 'hud__lista';
  lista.setAttribute('aria-label', 'Participantes');

  raiz.append(titulo, lista);
  (opciones.contenedor ?? documento.body).appendChild(raiz);

  let ultimoEstado: EstadoPartida | null = null;

  return {
    elemento: raiz,
    actualizar(estado: EstadoPartida): void {
      if (estado === ultimoEstado) {
        return;
      }
      ultimoEstado = estado;
      const vista = crearVistaHud(estado, opciones);
      lista.replaceChildren(
        ...vista.participantes.map((participante) => crearTarjeta(participante, documento)),
      );
    },
    destruir(): void {
      raiz.remove();
    },
  };
}
