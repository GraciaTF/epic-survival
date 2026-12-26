import { CONFIG } from '../config';
import type {
  EstadoPartida,
  IdParticipante,
  Participante,
  TipoParticipante,
} from '../reglas/partida';
import { crearVistaInventarioPrivado } from './inventarioPrivado';

export { ETIQUETAS_PROTECTOR } from './inventarioPrivado';

/*
 * Marcador de vidas e inventario (HUD) de Epic Survival.
 *
 * El módulo separa dos responsabilidades y dos niveles de privacidad:
 *
 * - `crearVistaHud` es LÓGICA PURA del marcador PÚBLICO de vidas:
 *   transforma el `EstadoPartida` real en las tarjetas de todos los
 *   participantes (humanos y CPU, incluidos los eliminados). No incluye
 *   inventarios ni protectores: el HUD público nunca revela qué objetos
 *   llevan los demás jugadores o bots.
 * - `crearVistaInventarioPrivado` (src/ui/inventarioPrivado.ts) es la
 *   lógica pura del inventario PRIVADO: muestra exclusivamente los
 *   objetos del jugador local (`idJugador`).
 * - `crearHud` es la capa DOM: monta el marcador HTML superpuesto al
 *   lienzo de Three.js y repinta las tarjetas públicas junto con la
 *   sección de inventario privado del jugador local. Todo el marcador
 *   tiene `pointer-events: none` (estilos en src/style.css).
 *
 * Presentación pública:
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
 *
 * Presentación privada:
 * - Debajo de las tarjetas hay un pequeño marcador con los objetos del
 *   jugador local y nada más. Si no lleva ninguno muestra "Sin objetos".
 *   Al consumirse el casco o perderse un objeto desaparece de esa lista.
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

/** Datos públicos ya preparados para pintar la tarjeta de un participante. */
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

/** Modelo de vista completo del marcador público de vidas. */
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
 * Construye la vista pública del HUD a partir del estado real de la
 * partida. Es una función pura: no modifica `estado`, no guarda estado
 * propio y no incluye inventarios ni protectores de ningún participante.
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
    const descripcion = `${nombre} (${rol}): ${estadoVida}`;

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
      descripcion,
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

/** Crea la tarjeta HTML pública de un participante (sin inventario). */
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

/** Crea un elemento de la lista privada para un objeto del jugador local. */
function crearElementoInventario(
  protector: string,
  etiqueta: string,
  documento: Document,
): HTMLLIElement {
  const elemento = documento.createElement('li');
  elemento.className = 'hud-inventario__objeto';
  elemento.dataset['objeto'] = protector;

  const insignia = documento.createElement('span');
  insignia.className = `hud-objeto hud-objeto--${protector}`;
  insignia.textContent = etiqueta;
  elemento.appendChild(insignia);
  return elemento;
}

/**
 * Crea y monta el marcador HTML de vidas públicas e inventario privado
 * sobre el lienzo del juego.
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
  raiz.setAttribute('aria-label', 'Marcador de vidas e inventario privado');

  const titulo = documento.createElement('h2');
  titulo.className = 'hud__titulo';
  titulo.textContent = 'Supervivientes';

  const lista = documento.createElement('ul');
  lista.className = 'hud__lista';
  lista.setAttribute('aria-label', 'Participantes');

  // Marcador privado: solo se construye desde el modelo del jugador local.
  const tablero = documento.createElement('section');
  tablero.className = 'hud-inventario hud-inventario--privado';
  tablero.dataset['inventarioPrivado'] = 'true';

  const tituloInventario = documento.createElement('h3');
  tituloInventario.className = 'hud-inventario__titulo';
  tituloInventario.textContent = 'Tu inventario';

  const listaInventario = documento.createElement('ul');
  listaInventario.className = 'hud-inventario__lista';
  listaInventario.setAttribute('aria-label', 'Objetos del jugador local');

  tablero.append(tituloInventario, listaInventario);
  raiz.append(titulo, lista, tablero);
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
      const inventario = crearVistaInventarioPrivado(estado, opciones);

      lista.replaceChildren(
        ...vista.participantes.map((participante) => crearTarjeta(participante, documento)),
      );

      tablero.dataset['jugador'] = inventario.idJugador;
      tablero.setAttribute('aria-label', `Inventario privado de ${inventario.nombre}`);
      tituloInventario.textContent = `Inventario de ${inventario.nombre}`;
      if (inventario.vacio) {
        const vacio = documento.createElement('li');
        vacio.className = 'hud-inventario__vacio';
        vacio.textContent = 'Sin objetos';
        listaInventario.replaceChildren(vacio);
      } else {
        const elementos: HTMLLIElement[] = [];
        for (const [indice, protector] of inventario.objetos.entries()) {
          const etiqueta = inventario.etiquetas[indice];
          if (etiqueta !== undefined) {
            elementos.push(crearElementoInventario(protector, etiqueta, documento));
          }
        }
        listaInventario.replaceChildren(...elementos);
      }
    },
    destruir(): void {
      raiz.remove();
    },
  };
}
