import { CONFIG } from '../config';
import type { Suceso } from '../reglas/partida';
import {
  DirectorPeligros,
  type EventoDirector,
  type OpcionesDirectorPeligros,
} from './director';
import {
  elegirObjetivoSerpiente,
  victimaSerpiente,
} from './serpiente';
import { Terremoto } from './terremoto';
import {
  damnificadosTsunami,
  sortearZonaTsunami,
  type OpcionesTsunami,
  type ZonaTsunami,
} from './tsunami';
import type {
  ArbolCaidiblePeligro,
  IslaPeligro,
  ParticipantePeligro,
  Punto3D,
  PuntoXZ,
  TipoPeligro,
} from './tipos';

/*
 * Controlador puro de peligros y catástrofes de Epic Survival
 * (docs/diseno.md §3.5).
 *
 * Coordina el director (selección equiprobable, avisos decrecientes y
 * esperas aleatorias decrecientes) con la resolución concreta de cada
 * fenómeno:
 *
 * - Terremoto: `Terremoto` decide el colapso único del puente, el árbol
 *   caíble y la dirección de caída; los alcanzados reciben `arbol`.
 * - Tsunami: la zona sectorial se sortea al INICIAR EL AVISO (para que
 *   la retirada del agua y la ola miren al mismo sector) y al impactar
 *   se comprueba quién está dentro; los alcanzados reciben `tsunami`.
 * - Serpiente: el objetivo y la sombra se fijan al iniciar el aviso; al
 *   impactar se elige la víctima más cercana dentro del radio de ataque;
 *   como máximo una víctima recibe `serpiente`.
 *
 * Cada paso devuelve:
 *
 * - `eventos`: datos para las vistas (aviso con su duración/zona/sombra
 *   e impacto con lo que debe representarse).
 * - `sucesos`: sucesos `peligro` para `actualizarPartida` (las reglas
 *   aplican vidas y protectores; el módulo no conoce el estado de la
 *   partida ni el HUD).
 *
 * Es lógica pura: no importa Three.js, Rapier ni DOM. El azar se inyecta
 * y lo comparte con el director y los sorteos concretos.
 */

/** Opciones de creación del controlador de peligros. */
export interface OpcionesControlPeligros extends OpcionesDirectorPeligros {
  /** Isla medida sobre la geometría real (centro y radio de tierra). */
  readonly isla: IslaPeligro;
  /** Árboles caíbles reales del escenario. */
  readonly arboles: readonly ArbolCaidiblePeligro[];
  /** Radio horizontal de impacto de la caída de un árbol, en m. */
  readonly radioImpactoArbol?: number;
  /** Apertura angular del sector del tsunami, en rad. */
  readonly anguloSector?: number;
  /** Margen exterior sobre el radio de la isla para la zona del tsunami, en m. */
  readonly margenRadio?: number;
  /** Radio horizontal de engullimiento de la serpiente, en m. */
  readonly radioAtaque?: number;
}

/** Evento de aviso previo de terremoto (temblor de cámara). */
export interface AvisoTerremoto {
  readonly tipo: 'aviso';
  readonly peligro: 'terremoto';
  readonly aparicion: number;
  readonly duracion: number;
}

/** Evento de aviso previo de tsunami (retirada del agua en el sector). */
export interface AvisoTsunami {
  readonly tipo: 'aviso';
  readonly peligro: 'tsunami';
  readonly aparicion: number;
  readonly duracion: number;
  readonly zona: ZonaTsunami;
}

/** Evento de aviso previo de serpiente (sombra en el punto de aparición). */
export interface AvisoSerpiente {
  readonly tipo: 'aviso';
  readonly peligro: 'serpiente';
  readonly aparicion: number;
  readonly duracion: number;
  /** Punto donde se fija la sombra; null si no había participantes activos. */
  readonly sombra: Punto3D | null;
}

/** Evento de impacto del terremoto (colapso del puente y caída de árbol). */
export interface ImpactoTerremoto {
  readonly tipo: 'impacto';
  readonly peligro: 'terremoto';
  readonly aparicion: number;
  /** true solo si esta aparición ha destruido el puente. */
  readonly puenteDestruido: boolean;
  /** Árbol tirado en esta aparición, o null si ya no quedaba ninguno. */
  readonly arbol: ArbolCaidiblePeligro | null;
  /** Dirección horizontal unitaria de la caída, o null sin árbol. */
  readonly direccionCaida: PuntoXZ | null;
  /** Alcanzados por la caída (reciben el peligro `arbol`). */
  readonly damnificados: readonly string[];
}

/** Evento de impacto del tsunami (la ola llega al sector sorteado). */
export interface ImpactoTsunami {
  readonly tipo: 'impacto';
  readonly peligro: 'tsunami';
  readonly aparicion: number;
  readonly zona: ZonaTsunami;
  /** Participantes dentro del sector (reciben `tsunami`). */
  readonly damnificados: readonly string[];
}

/** Evento de impacto de la serpiente (emerge y engulle como máximo a uno). */
export interface ImpactoSerpiente {
  readonly tipo: 'impacto';
  readonly peligro: 'serpiente';
  readonly aparicion: number;
  /** Punto de sombra fijado en el aviso, o null si no había objetivo. */
  readonly sombra: Punto3D | null;
  /** Víctima engullida, o null si nadie quedó dentro del radio. */
  readonly victima: string | null;
  /** Damnificados (vacío o con la única víctima). */
  readonly damnificados: readonly string[];
}

/** Eventos que el controlador envía a las vistas. */
export type EventoControlPeligros =
  | AvisoTerremoto
  | AvisoTsunami
  | AvisoSerpiente
  | ImpactoTerremoto
  | ImpactoTsunami
  | ImpactoSerpiente;

/** Resultado de un paso de lógica de peligros. */
export interface PasoPeligros {
  readonly eventos: readonly EventoControlPeligros[];
  readonly sucesos: readonly Suceso[];
}

/** Aviso actualmente en curso con los datos fijados al comenzarlo. */
type AvisoActivo =
  | { readonly peligro: 'terremoto'; readonly aparicion: number }
  | { readonly peligro: 'tsunami'; readonly aparicion: number; readonly zona: ZonaTsunami }
  | { readonly peligro: 'serpiente'; readonly aparicion: number; readonly sombra: Punto3D | null };

/** Controlador puro de peligros de una partida. */
export class ControlPeligros {
  private readonly aleatorio: () => number;
  private readonly director: DirectorPeligros;
  private readonly terremoto: Terremoto;
  private readonly isla: IslaPeligro;
  private readonly opcionesTsunami: OpcionesTsunami;
  private readonly radioAtaque: number;
  private avisoActivo: AvisoActivo | null = null;
  private cancelado = false;

  constructor(opciones: OpcionesControlPeligros) {
    this.aleatorio = opciones.aleatorio ?? Math.random;
    this.director = new DirectorPeligros({ ...opciones, aleatorio: this.aleatorio });
    this.terremoto = new Terremoto({
      arboles: opciones.arboles,
      aleatorio: this.aleatorio,
      ...(opciones.radioImpactoArbol !== undefined
        ? { radioImpactoArbol: opciones.radioImpactoArbol }
        : {}),
    });
    this.isla = {
      centro: { x: opciones.isla.centro.x, z: opciones.isla.centro.z },
      radio: opciones.isla.radio,
    };
    this.opcionesTsunami = {
      aleatorio: this.aleatorio,
      ...(opciones.anguloSector !== undefined ? { anguloSector: opciones.anguloSector } : {}),
      ...(opciones.margenRadio !== undefined ? { margenRadio: opciones.margenRadio } : {}),
    };
    const radioAtaque = opciones.radioAtaque ?? CONFIG.peligros.serpiente.radioAtaque;
    if (!Number.isFinite(radioAtaque) || radioAtaque < 0) {
      throw new Error(`radioAtaque debe ser un número finito >= 0 (recibido: ${radioAtaque}).`);
    }
    this.radioAtaque = radioAtaque;
  }

  /** Peligro cuyo aviso está en curso, o null si se está esperando. */
  get peligroEnAviso(): TipoPeligro | null {
    return this.avisoActivo?.peligro ?? null;
  }

  /** true si se han cancelado los avisos (partida finalizada). */
  get canceladoActual(): boolean {
    return this.cancelado;
  }

  /** Segundos restantes hasta el siguiente aviso o impacto. */
  get restante(): number {
    return this.director.restante;
  }

  /**
   * Avanza los peligros un paso fijo con los participantes activos y
   * devuelve los eventos para las vistas y los sucesos para las reglas.
   */
  actualizar(
    paso: number,
    participantes: readonly ParticipantePeligro[],
  ): PasoPeligros {
    if (this.cancelado) {
      return { eventos: [], sucesos: [] };
    }
    const delDirector: readonly EventoDirector[] = this.director.actualizar(paso);
    const eventos: EventoControlPeligros[] = [];
    const sucesos: Suceso[] = [];

    for (const evento of delDirector) {
      if (evento.tipo === 'aviso') {
        eventos.push(this.prepararAviso(evento, participantes));
      } else {
        const impacto = this.resolverImpacto(evento, participantes);
        eventos.push(impacto.evento);
        sucesos.push(...impacto.sucesos);
      }
    }
    return { eventos, sucesos };
  }

  /** Cancela avisos e impactos pendientes (al finalizar la partida). */
  cancelar(): void {
    this.cancelado = true;
    this.avisoActivo = null;
  }

  /** Reinicia todo para una partida nueva. */
  reiniciar(): void {
    this.cancelado = false;
    this.avisoActivo = null;
    this.director.reiniciar();
    this.terremoto.reiniciar();
  }

  private prepararAviso(
    evento: Extract<EventoDirector, { tipo: 'aviso' }>,
    participantes: readonly ParticipantePeligro[],
  ): EventoControlPeligros {
    const { peligro, aparicion, duracion } = evento;
    if (peligro === 'terremoto') {
      this.avisoActivo = { peligro, aparicion };
      return { tipo: 'aviso', peligro, aparicion, duracion };
    }
    if (peligro === 'tsunami') {
      const zona = sortearZonaTsunami(this.isla, this.opcionesTsunami);
      this.avisoActivo = { peligro, aparicion, zona };
      return { tipo: 'aviso', peligro, aparicion, duracion, zona };
    }
    const objetivo = elegirObjetivoSerpiente(participantes, this.aleatorio);
    const sombra: Punto3D | null =
      objetivo === null ? null : { x: objetivo.x, y: objetivo.y, z: objetivo.z };
    this.avisoActivo = { peligro: 'serpiente', aparicion, sombra };
    return { tipo: 'aviso', peligro: 'serpiente', aparicion, duracion, sombra };
  }

  private resolverImpacto(
    evento: Extract<EventoDirector, { tipo: 'impacto' }>,
    participantes: readonly ParticipantePeligro[],
  ): { evento: EventoControlPeligros; sucesos: readonly Suceso[] } {
    const { peligro, aparicion } = evento;
    const activo = this.avisoActivo;
    if (activo === null || activo.peligro !== peligro || activo.aparicion !== aparicion) {
      throw new Error(
        `Impacto de "${peligro}" sin aviso activo correspondiente (aparición ${aparicion}).`,
      );
    }
    this.avisoActivo = null;

    if (activo.peligro === 'terremoto') {
      const resolucion = this.terremoto.resolver(participantes);
      const sucesos: Suceso[] = resolucion.damnificados.map((participante) => ({
        tipo: 'peligro',
        participante,
        peligro: 'arbol',
      }));
      return {
        evento: {
          tipo: 'impacto',
          peligro: 'terremoto',
          aparicion,
          puenteDestruido: resolucion.puenteDestruido,
          arbol: resolucion.arbol,
          direccionCaida: resolucion.direccionCaida,
          damnificados: resolucion.damnificados,
        },
        sucesos,
      };
    }

    if (activo.peligro === 'tsunami') {
      const alcanzados = damnificadosTsunami(activo.zona, participantes).map(
        (participante) => participante.id,
      );
      const sucesos: Suceso[] = alcanzados.map((participante) => ({
        tipo: 'peligro',
        participante,
        peligro: 'tsunami',
      }));
      return {
        evento: {
          tipo: 'impacto',
          peligro: 'tsunami',
          aparicion,
          zona: activo.zona,
          damnificados: alcanzados,
        },
        sucesos,
      };
    }

    const victima =
      activo.sombra === null
        ? null
        : victimaSerpiente(activo.sombra, participantes, this.radioAtaque);
    const damnificados = victima === null ? [] : [victima.id];
    const sucesos: Suceso[] = damnificados.map((participante) => ({
      tipo: 'peligro',
      participante,
      peligro: 'serpiente',
    }));
    return {
      evento: {
        tipo: 'impacto',
        peligro: 'serpiente',
        aparicion,
        sombra: activo.sombra,
        victima: victima?.id ?? null,
        damnificados,
      },
      sucesos,
    };
  }
}
