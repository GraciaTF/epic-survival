import type {
  EstadoPartida,
  IdParticipante,
  Participante,
  Protector,
} from '../reglas/partida';

/*
 * Marcador privado de inventario de Epic Survival: LÓGICA PURA.
 *
 * Deriva la vista exclusivamente del participante local
 * (`opciones.idJugador`) dentro del estado real de las reglas. Nunca
 * incluye protectores, nombres ni identificadores de otros participantes
 * o bots, de modo que el HUD público de vidas no pueda revelar el
 * inventario ajeno ni siquiera a través de su modelo de presentación.
 *
 * Al igual que `crearVistaHud`, no toca el DOM ni guarda estado propio:
 * cada llamada parte del `EstadoPartida` de las reglas, que sigue siendo
 * la única fuente de verdad del inventario.
 */

/** Etiqueta visible de cada objeto protector en la interfaz. */
export const ETIQUETAS_PROTECTOR: Readonly<Record<Protector, string>> = {
  botas: 'Botas',
  salvavidas: 'Salvavidas',
  casco: 'Casco',
};

/** Opciones de creación de la vista privada de inventario. */
export interface OpcionesVistaInventarioPrivado {
  /** Identificador del jugador local, único participante visible. */
  readonly idJugador: IdParticipante;
  /** Nombres visibles opcionales por identificador. */
  readonly nombres?: Readonly<Record<IdParticipante, string>>;
}

/** Datos listos para pintar el marcador privado del jugador local. */
export interface VistaInventarioPrivado {
  /** Identificador del jugador local. */
  readonly idJugador: IdParticipante;
  /** Nombre visible del jugador local. */
  readonly nombre: string;
  /** Protectores del jugador local, en el orden en que los adquirió. */
  readonly objetos: readonly Protector[];
  /** Etiquetas visibles de esos objetos, en el mismo orden. */
  readonly etiquetas: readonly string[];
  /** true si el jugador local no lleva ningún objeto. */
  readonly vacio: boolean;
  /** Texto accesible del marcador privado. */
  readonly descripcion: string;
}

/** Nombre visible del jugador local (configurado o de respaldo). */
function nombreJugadorLocal(
  participante: Participante,
  nombres: Readonly<Record<IdParticipante, string>> | undefined,
): string {
  const configurado = nombres?.[participante.id]?.trim();
  if (configurado !== undefined && configurado.length > 0) {
    return configurado;
  }
  return participante.tipo === 'cpu' ? 'CPU' : 'Jugador';
}

/**
 * Construye el inventario privado del jugador local a partir del estado
 * real de las reglas.
 *
 * @param estado Estado actual de la partida.
 * @param opciones Identificador del jugador local y nombres opcionales.
 * @returns Solo los objetos del participante local.
 * @throws Si el identificador del jugador local no existe en la partida.
 */
export function crearVistaInventarioPrivado(
  estado: EstadoPartida,
  opciones: OpcionesVistaInventarioPrivado,
): VistaInventarioPrivado {
  const jugador = estado.participantes.find(
    (participante) => participante.id === opciones.idJugador,
  );
  if (jugador === undefined) {
    throw new Error(
      `No se encontró al jugador local "${opciones.idJugador}" en la partida.`,
    );
  }

  const nombre = nombreJugadorLocal(jugador, opciones.nombres);
  const objetos = [...jugador.protectores];
  const etiquetas = objetos.map((protector) => ETIQUETAS_PROTECTOR[protector]);
  const vacio = objetos.length === 0;
  const descripcion = `Inventario de ${nombre}: ${
    vacio ? 'sin objetos' : etiquetas.join(', ')
  }.`;

  return {
    idJugador: jugador.id,
    nombre,
    objetos,
    etiquetas,
    vacio,
    descripcion,
  };
}
