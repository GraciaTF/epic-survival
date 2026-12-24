import { CONFIG } from '../config';

/*
 * Reglas de partida de Epic Survival (paso 3): LÓGICA PURA.
 *
 * Qué es este módulo: las decisiones de juego — vidas, protectores,
 * eliminación y victoria — expresadas como tipos de datos y funciones
 * sin efectos secundarios. No importa Three.js, Rapier ni DOM: solo
 * tipos y `src/config.ts` (que tampoco importa nada). Eso permite
 * probarlo con Vitest en Node y, más adelante, ejecutar la misma
 * lógica en el cliente y en el servidor (diseno.md §5.2, red).
 *
 * Cómo se comunica con el resto (patrón "sucesos → estado + efectos"):
 *
 * - ENTRADA: `sucesos`, una lista de DATOS producida por los sistemas
 *   del mundo (física, peligros, recogidas…). Este paso no produce
 *   ninguno: los peligros y las trampas llegan en pasos posteriores.
 * - SALIDA: el estado NUEVO (nuevos objetos; el recibido no se muta)
 *   y los `efectos` producidos, que main.ts consumirá: las animaciones
 *   (Death01), el HUD y las pantallas son futuras presentación de
 *   estos efectos, no decisión de este módulo.
 *
 * Reglas aplicadas (docs/diseno.md, decisiones confirmadas):
 *
 * - Cada participante empieza con `CONFIG.reglas.vidasIniciales` (3).
 * - TODOS los peligros restan UNA vida; ninguno elimina directamente.
 *   Al llegar a 0 vidas el participante queda `eliminado`.
 * - Tres protectores iniciales, compatibles entre sí (se pueden llevar
 *   todos a la vez):
 *     · botas: no protege de peligros; reduce la espera del esprint
 *       de 5 a 3 s (diseno.md §3.4). Aquí solo se registra quién las
 *       tiene: los temporizadores son de src/nucleo/entrada.ts, que
 *       recibe el cambio por efecto desde main.ts.
 *     · salvavidas: protege de `tsunami` y `rio` (no se consume).
 *     · casco: protege UNA vez de `arbol` y después se consume.
 * - La partida termina cuando queda UN ÚNICO participante con vida:
 *   `fase: 'finalizada'` y `ganador` registrado. Si murieran todos en
 *   el mismo paso, termina sin ganador (la presentación decidirá qué
 *   mostrar; con estas reglas no puede ocurrir salvo vidas iniciales
 *   personalizadas).
 * - El plantel: de 3 a 8 participantes; si se facilitan menos de 3,
 *   la máquina completa el plantel con CPU hasta llegar a 3.
 *
 * Qué queda FUERA de este paso (requisito del paso): trampas,
 * simulación física de peligros, inteligencia artificial de la CPU,
 * pantallas e interfaz. Tampoco decide adónde mira la cámara ni
 * cómo se mueve: eso sigue siendo de entrada/movimiento.
 *
 * Orden de los efectos de un mismo paso (determinista):
 * `adquirido`/`protegido`/`consumir`/`perderVida`/`eliminar` en el
 * orden de los sucesos y, al final, `victoria`.
 */

/** Identificador único de un participante dentro de la partida. */
export type IdParticipante = string;

/** Quién controla un participante: persona o máquina. */
export type TipoParticipante = 'humano' | 'cpu';

/** Protectores iniciales (diseno.md §3.4: los tres del mínimo jugable). */
export type Protector = 'botas' | 'salvavidas' | 'casco';

/**
 * Peligros que conocen las reglas. Todos restan una vida; solo
 * `tsunami`, `rio` y `arbol` tienen protector asociado por ahora.
 */
export type Peligro = 'arbol' | 'rio' | 'tsunami' | 'terremoto' | 'tornado' | 'fuego' | 'serpiente';

/** Fase de la partida. `preparacion` se añadirá cuando se defina su duración. */
export type FasePartida = 'jugando' | 'finalizada';

/** Estado de un participante. Objeto inmutable: se sustituye, no se muta. */
export interface Participante {
  /** Identificador único (lo usan sucesos y efectos). */
  readonly id: IdParticipante;
  /** Quién lo controla. */
  readonly tipo: TipoParticipante;
  /** Vidas restantes (≥ 0). */
  readonly vidas: number;
  /** true cuando agotó sus vidas: queda fuera de la partida. */
  readonly eliminado: boolean;
  /** Protectores que posee (sin duplicados; compatibles entre sí). */
  readonly protectores: readonly Protector[];
}

/** Estado completo de la partida. Inmutable: se sustituye, no se muta. */
export interface EstadoPartida {
  /** Fase actual. */
  readonly fase: FasePartida;
  /** Todos los participantes, incluidos los eliminados. */
  readonly participantes: readonly Participante[];
  /** Ganador cuando `fase` es `finalizada`; null en caso contrario. */
  readonly ganador: IdParticipante | null;
}

/**
 * Sucesos que las reglas saben interpretar (datos puros, producidos
 * por el mundo: peligros, recogidas…).
 */
export type Suceso =
  /** Un peligro alcanza a un participante (física/peligros → reglas). */
  | { readonly tipo: 'peligro'; readonly participante: IdParticipante; readonly peligro: Peligro }
  /** Un participante adquiere un protector (recogida → reglas). */
  | { readonly tipo: 'adquirido'; readonly participante: IdParticipante; readonly objeto: Protector };

/**
 * Consecuencias producidas por un paso de reglas. main.ts las
 * consumirá: las de estado (perderVida, eliminar, victoria…) las
 * presentará el futuro sistema de interfaz y animación; `adquirido`
 * con botas, además, cambia la espera del esprint en la entrada.
 */
export type Efecto =
  /** Protector adquirido (HUD e integración de botas). */
  | { readonly tipo: 'adquirido'; readonly participante: IdParticipante; readonly objeto: Protector }
  /** Un protector absorbió el peligro: no se pierde vida. */
  | { readonly tipo: 'protegido'; readonly participante: IdParticipante; readonly por: Protector; readonly peligro: Peligro }
  /** Un protector de uso único se ha consumido (casco). */
  | { readonly tipo: 'consumir'; readonly participante: IdParticipante; readonly objeto: Protector }
  /** Se pierde una vida (futura presentación: HUD/animación). */
  | { readonly tipo: 'perderVida'; readonly participante: IdParticipante; readonly peligro: Peligro; readonly vidasRestantes: number }
  /** Participante sin vidas: eliminado de la partida (futura Death01). */
  | { readonly tipo: 'eliminar'; readonly participante: IdParticipante }
  /** Queda un único participante con vida: fin de partida. */
  | { readonly tipo: 'victoria'; readonly participante: IdParticipante };

/** Resultado de un paso de reglas: estado nuevo + efectos producidos. */
export interface ResultadoPartida {
  /** Estado tras aplicar los sucesos (el anterior no se modifica). */
  readonly estado: EstadoPartida;
  /** Efectos producidos, en orden de presentación. */
  readonly efectos: readonly Efecto[];
}

/** Descripción de un participante al crear la partida. */
export interface CreadorParticipante {
  /** Identificador (opcional: si falta, se genera `participante-N`). */
  readonly id?: IdParticipante;
  /** Quién lo controla. */
  readonly tipo: TipoParticipante;
}

/** Ajustes opcionales de `crearPartida`. */
export interface OpcionesPartida {
  /** Participantes iniciales; la máquina completa hasta el mínimo. */
  readonly participantes?: readonly CreadorParticipante[];
  /** Vidas de cada uno (CONFIG.reglas.vidasIniciales). */
  readonly vidasIniciales?: number;
  /** Mínimo del plantel (CONFIG.reglas.minParticipantes). */
  readonly minParticipantes?: number;
  /** Máximo del plantel (CONFIG.reglas.maxParticipantes). */
  readonly maxParticipantes?: number;
}

/**
 * Protector que absorbería un peligro, o null si no protege.
 *
 * - salvavidas: agua (tsunami y caída al río), no se consume.
 * - casco: caída de árbol, UNA vez (lo retira quien llama).
 * - botas: no protege de ningún peligro (su efecto es en el esprint).
 */
function proteccionContra(peligro: Peligro, protectores: readonly Protector[]): Protector | null {
  if ((peligro === 'tsunami' || peligro === 'rio') && protectores.includes('salvavidas')) {
    return 'salvavidas';
  }
  if (peligro === 'arbol' && protectores.includes('casco')) {
    return 'casco';
  }
  return null;
}

/**
 * Crea el estado inicial de una partida.
 *
 * El plantel va de `minParticipantes` (3) a `maxParticipantes` (8):
 * si se facilitan menos del mínimo, la máquina completa el plantel con
 * participantes CPU; si se facilitan más del máximo, es un error.
 *
 * @param opciones Ajustes (participantes iniciales y parámetros).
 * @returns Estado en fase `jugando`, con todos a 3 vidas y sin ganador.
 * @throws Si el plantel supera el máximo, se repiten identificadores o
 *         las vidas iniciales son menores que 1.
 */
export function crearPartida(opciones: OpcionesPartida = {}): EstadoPartida {
  const minimo = opciones.minParticipantes ?? CONFIG.reglas.minParticipantes;
  const maximo = opciones.maxParticipantes ?? CONFIG.reglas.maxParticipantes;
  const vidas = opciones.vidasIniciales ?? CONFIG.reglas.vidasIniciales;
  const facilitados = opciones.participantes ?? [];

  if (!Number.isInteger(vidas) || vidas < 1) {
    throw new Error(`Las vidas iniciales deben ser un entero al menos 1 (recibido: ${vidas}).`);
  }
  if (minimo > maximo) {
    throw new Error(`El mínimo (${minimo}) no puede superar al máximo (${maximo}).`);
  }
  if (facilitados.length > maximo) {
    throw new Error(
      `La partida admite como máximo ${maximo} participantes (recibidos: ${facilitados.length}).`,
    );
  }

  // La máquina completa el plantel con CPU hasta el mínimo.
  const plantel: CreadorParticipante[] = [...facilitados];
  for (let n = plantel.length; n < minimo; n++) {
    plantel.push({ tipo: 'cpu' });
  }

  // Identificador facilitado o generado; únicos en toda la partida.
  // Primero se reservan los facilitados para que un id generado
  // (`participante-N`) no choque con uno explícito.
  const usados = new Set<IdParticipante>();
  for (const creador of plantel) {
    if (creador.id !== undefined) {
      if (usados.has(creador.id)) {
        throw new Error(`Identificador de participante repetido: "${creador.id}".`);
      }
      usados.add(creador.id);
    }
  }

  let siguienteId = 1;
  const participantes = plantel.map((creador): Participante => {
    let id: IdParticipante;
    if (creador.id !== undefined) {
      id = creador.id;
    } else {
      do {
        id = `participante-${siguienteId}`;
        siguienteId++;
      } while (usados.has(id));
      usados.add(id);
    }
    return { id, tipo: creador.tipo, vidas, eliminado: false, protectores: [] };
  });

  return { fase: 'jugando', participantes, ganador: null };
}

/**
 * Aplica una tanda de sucesos y devuelve el estado nuevo con los
 * efectos producidos. Función pura: `estado` y `sucesos` no se mutan
 * (se devuelven nuevos objetos solo donde hay cambios).
 *
 * Reglas: cada peligro resta una vida (los protectores pueden
 * absorberlo); a 0 vidas se elimina; si queda un único participante
 * con vida, la partida finaliza con ganador. Una partida ya
 * `finalizada` ignora los sucesos posteriores.
 *
 * @param estado Estado actual de la partida.
 * @param sucesos Tanda del paso actual (puede estar vacía).
 * @returns Estado nuevo y efectos, en orden.
 * @throws Si un sucesos apunta a un identificador inexistente.
 */
export function actualizarPartida(
  estado: EstadoPartida,
  sucesos: readonly Suceso[],
): ResultadoPartida {
  // Terminada: nada cambia más (los sucesos tardíos se ignoran).
  if (estado.fase === 'finalizada') {
    return { estado, efectos: [] };
  }

  const participantes = [...estado.participantes];
  const efectos: Efecto[] = [];
  let cambiado = false;

  const buscar = (id: IdParticipante): number => {
    const indice = participantes.findIndex((p) => p.id === id);
    if (indice === -1) {
      throw new Error(`Suceso referido a un participante inexistente: "${id}".`);
    }
    return indice;
  };

  for (const suceso of sucesos) {
    const indice = buscar(suceso.participante);
    const anterior = participantes[indice];
    // Inalcanzable: `buscar` garantiza que el índice existe.
    if (anterior === undefined || anterior.eliminado) {
      continue;
    }

    if (suceso.tipo === 'adquirido') {
      // Ya lo tiene: sin cambio ni efecto (idempotente).
      if (anterior.protectores.includes(suceso.objeto)) {
        continue;
      }
      participantes[indice] = {
        ...anterior,
        protectores: [...anterior.protectores, suceso.objeto],
      };
      cambiado = true;
      efectos.push({ tipo: 'adquirido', participante: anterior.id, objeto: suceso.objeto });
      continue;
    }

    // --- peligro ---
    const por = proteccionContra(suceso.peligro, anterior.protectores);
    if (por !== null) {
      efectos.push({ tipo: 'protegido', participante: anterior.id, por, peligro: suceso.peligro });
      if (por === 'casco') {
        // El casco protege una vez y se consume (diseno.md §3.4).
        participantes[indice] = {
          ...anterior,
          protectores: anterior.protectores.filter((protector) => protector !== 'casco'),
        };
        cambiado = true;
        efectos.push({ tipo: 'consumir', participante: anterior.id, objeto: 'casco' });
      }
      continue;
    }

    // Sin protección: todos los peligros restan exactamente una vida.
    const vidas = Math.max(0, anterior.vidas - 1);
    const eliminado = vidas === 0;
    participantes[indice] = { ...anterior, vidas, eliminado };
    cambiado = true;
    efectos.push({
      tipo: 'perderVida',
      participante: anterior.id,
      peligro: suceso.peligro,
      vidasRestantes: vidas,
    });
    if (eliminado) {
      efectos.push({ tipo: 'eliminar', participante: anterior.id });
    }
  }

  // --- Victoria ---
  // Termina cuando queda un único participante con vida. Se comprueba
  // siempre (también con sucesos que no restan vidas, por si el estado
  // inicial se construyera con un solo vivo).
  const vivos = participantes.filter((p) => !p.eliminado);
  if (vivos.length <= 1) {
    const ganador = vivos[0]?.id ?? null;
    if (ganador !== null) {
      efectos.push({ tipo: 'victoria', participante: ganador });
    }
    return {
      estado: { fase: 'finalizada', participantes, ganador },
      efectos,
    };
  }

  if (!cambiado) {
    // Nada cambió: se devuelve el mismo estado (sin copias nuevas).
    return { estado, efectos };
  }
  return {
    estado: { fase: 'jugando', participantes, ganador: null },
    efectos,
  };
}
