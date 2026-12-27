import { CONFIG } from '../config';
import { indiceAleatorio, normalizarAleatorio } from './aleatorio';
import type { TipoPeligro } from './tipos';

/*
 * Director de peligros y catástrofes de Epic Survival: LÓGICA PURA
 * (docs/diseno.md §3.5).
 *
 * Responsabilidades:
 *
 * - Elegir el siguiente fenómeno con la MISMA probabilidad entre los tipos
 *   configurados (terremoto, tsunami y serpiente en el mínimo jugable).
 *   No se evita la repetición: un mismo peligro puede volver a salir.
 * - Temporizar la espera aleatoria entre fenómenos con una horquilla que
 *   se reduce con cada aparición:
 *     · 1.ª aparición: 14–18 s;
 *     · 2.ª aparición: 12–16 s;
 *     · 3.ª aparición: 10–14 s;
 *     · 4.ª aparición: 8–12 s;
 *     · después sigue reduciéndose hasta el suelo configurado (2–5 s).
 * - Avisar con antelación antes de cada impacto. El primer aviso dura
 *   4 s y se reduce 0,5 s por aparición hasta un mínimo de 0,5 s
 *   (CONFIG.peligros).
 *
 * El director no conoce posiciones ni geometría: solo emite DOS eventos
 * por fenómeno, `aviso` al empezar el aviso previo e `impacto` al
 * terminar. `ControlPeligros` (src/peligros/controlPeligros.ts) prepara y
 * resuelve el peligro concreto, y `main.ts` conecta los eventos con sus
 * vistas y con las reglas de la partida.
 *
 * El generador aleatorio es inyectable para que las pruebas sean
 * deterministas. El orden de consumo es estable: cada sorteo de espera
 * consume un valor, cada elección de peligro consume otro y cada plan
 * concreto (sector del tsunami, objetivo de la serpiente, árbol del
 * terremoto) consume los suyos al prepararse o resolverse.
 */

/** Horquilla inclusiva de espera entre fenómenos, en segundos. */
export interface HorquillaIntervalo {
  readonly min: number;
  readonly max: number;
}

/** Opciones de creación y ajustes sobrescribibles del director. */
export interface OpcionesDirectorPeligros {
  /** Generador aleatorio en [0, 1) (por defecto Math.random). */
  readonly aleatorio?: () => number;
  /** Tipos equiprobables; por defecto los tres del mínimo jugable. */
  readonly tipos?: readonly TipoPeligro[];
  /** Duración del aviso de la primera aparición, en s (4). */
  readonly avisoInicial?: number;
  /** Duración mínima del aviso tras las repeticiones, en s (0,5). */
  readonly avisoMinimo?: number;
  /** Reducción del aviso por aparición adicional, en s (0,5). */
  readonly reduccionAviso?: number;
  /** Horquilla de espera de la primera aparición, en s (14–18). */
  readonly intervaloInicial?: HorquillaIntervalo;
  /** Reducción de ambos extremos por aparición, en s (2). */
  readonly reduccionIntervalo?: number;
  /** Suelo de la horquilla cuando ya no se reduce más, en s (2–5). */
  readonly intervaloMinimo?: HorquillaIntervalo;
}

/** Estado del director entre pasos de lógica. */
export type EstadoDirector = 'esperando' | 'avisando';

/** Evento emitido al comenzar el aviso previo de un peligro. */
export interface EventoDirectorAviso {
  readonly tipo: 'aviso';
  readonly peligro: TipoPeligro;
  /** Índice de la aparición (0 = primera, 1 = segunda...). */
  readonly aparicion: number;
  /** Duración del aviso previo, en s. */
  readonly duracion: number;
}

/** Evento emitido al terminar el aviso: es el momento del impacto. */
export interface EventoDirectorImpacto {
  readonly tipo: 'impacto';
  readonly peligro: TipoPeligro;
  /** Índice de la aparición que impacta (0 = primera, 1 = segunda...). */
  readonly aparicion: number;
}

/** Eventos que produce un paso de lógica del director. */
export type EventoDirector = EventoDirectorAviso | EventoDirectorImpacto;

/** Ajustes ya resueltos y validados del director. */
interface AjustesDirector {
  readonly tipos: readonly TipoPeligro[];
  readonly avisoInicial: number;
  readonly avisoMinimo: number;
  readonly reduccionAviso: number;
  readonly intervaloInicial: HorquillaIntervalo;
  readonly reduccionIntervalo: number;
  readonly intervaloMinimo: HorquillaIntervalo;
}

function validarNumeroNoNegativo(nombre: string, valor: number): void {
  if (!Number.isFinite(valor) || valor < 0) {
    throw new Error(`${nombre} debe ser un número finito >= 0 (recibido: ${valor}).`);
  }
}

function validarHorquilla(
  nombre: string,
  horquilla: HorquillaIntervalo,
): HorquillaIntervalo {
  validarNumeroNoNegativo(`${nombre}.min`, horquilla.min);
  validarNumeroNoNegativo(`${nombre}.max`, horquilla.max);
  if (horquilla.max < horquilla.min) {
    throw new Error(
      `${nombre}.max (${horquilla.max}) no puede ser menor que ${nombre}.min (${horquilla.min}).`,
    );
  }
  return { min: horquilla.min, max: horquilla.max };
}

/** Resuelve y valida los ajustes con los valores por defecto de CONFIG. */
function resolverAjustes(opciones: OpcionesDirectorPeligros): AjustesDirector {
  const config = CONFIG.peligros;
  const tipos = opciones.tipos ?? config.tipos;
  if (tipos.length === 0) {
    throw new Error('Debe haber al menos un tipo de peligro.');
  }
  if (new Set(tipos).size !== tipos.length) {
    throw new Error('Los tipos de peligro no pueden repetirse.');
  }

  const avisoInicial = opciones.avisoInicial ?? config.avisoInicial;
  const avisoMinimo = opciones.avisoMinimo ?? config.avisoMinimo;
  const reduccionAviso = opciones.reduccionAviso ?? config.reduccionAviso;
  validarNumeroNoNegativo('avisoInicial', avisoInicial);
  validarNumeroNoNegativo('avisoMinimo', avisoMinimo);
  validarNumeroNoNegativo('reduccionAviso', reduccionAviso);
  if (avisoMinimo > avisoInicial) {
    throw new Error(
      `avisoMinimo (${avisoMinimo}) no puede superar a avisoInicial (${avisoInicial}).`,
    );
  }

  const intervaloInicial = validarHorquilla(
    'intervaloInicial',
    opciones.intervaloInicial ?? config.intervaloInicial,
  );
  const intervaloMinimo = validarHorquilla(
    'intervaloMinimo',
    opciones.intervaloMinimo ?? config.intervaloMinimo,
  );
  const reduccionIntervalo = opciones.reduccionIntervalo ?? config.reduccionIntervalo;
  validarNumeroNoNegativo('reduccionIntervalo', reduccionIntervalo);

  return {
    tipos,
    avisoInicial,
    avisoMinimo,
    reduccionAviso,
    intervaloInicial,
    reduccionIntervalo,
    intervaloMinimo,
  };
}

/**
 * Elige un tipo de peligro equiprobablemente.
 *
 * El intervalo [0, 1) se reparte en tantas franjas iguales como tipos, de
 * modo que cada peligro tiene exactamente probabilidad 1 / tipos.length.
 */
export function elegirTipoPeligro(
  aleatorio: () => number,
  tipos: readonly TipoPeligro[] = CONFIG.peligros.tipos,
): TipoPeligro {
  if (tipos.length === 0) {
    throw new Error('Debe haber al menos un tipo de peligro.');
  }
  const indice = indiceAleatorio(aleatorio, tipos.length);
  const elegido = tipos[indice];
  if (elegido === undefined) {
    throw new Error(`Índice de peligro fuera de rango: ${indice}.`);
  }
  return elegido;
}

/** Duración del aviso previo para la aparición `aparicion` (0 = primera). */
export function duracionAvisoPeligro(
  aparicion: number,
  opciones: OpcionesDirectorPeligros = {},
): number {
  const ajustes = resolverAjustes(opciones);
  const indice = Math.max(0, Math.floor(aparicion));
  const duracion = ajustes.avisoInicial - indice * ajustes.reduccionAviso;
  return Math.max(ajustes.avisoMinimo, duracion);
}

/**
 * Horquilla de espera que precede a la aparición `aparicion` (0 = primera).
 *
 * Cada aparición resta `reduccionIntervalo` a ambos extremos hasta que
 * cada uno alcanza su suelo en `intervaloMinimo`.
 */
export function horquillaIntervaloPeligro(
  aparicion: number,
  opciones: OpcionesDirectorPeligros = {},
): HorquillaIntervalo {
  const ajustes = resolverAjustes(opciones);
  const indice = Math.max(0, Math.floor(aparicion));
  const reduccion = indice * ajustes.reduccionIntervalo;
  const min = Math.max(
    ajustes.intervaloMinimo.min,
    ajustes.intervaloInicial.min - reduccion,
  );
  const max = Math.max(
    ajustes.intervaloMinimo.max,
    ajustes.intervaloInicial.max - reduccion,
  );
  return { min, max: Math.max(min, max) };
}

/** Sortea una espera uniforme dentro de una horquilla. */
export function sortearIntervaloPeligro(
  horquilla: HorquillaIntervalo,
  aleatorio: () => number,
): number {
  const r = normalizarAleatorio(aleatorio);
  return horquilla.min + r * (horquilla.max - horquilla.min);
}

/**
 * Director puro de selección, aviso previo y repetición de peligros.
 *
 * Uso desde el bucle de lógica: llamar a `actualizar(paso)` una vez por
 * paso fijo y procesar los eventos devueltos. El primer evento `aviso`
 * llega cuando se agota la espera inicial; el `impacto` correspondiente
 * llega cuando se agota su duración de aviso; justo después se sortea la
 * espera de la siguiente aparición.
 */
export class DirectorPeligros {
  private readonly ajustes: AjustesDirector;
  private readonly aleatorio: () => number;

  private estadoInterno: EstadoDirector = 'esperando';
  /** Índice de la próxima aparición que empezará (0 = primera). */
  private indiceSiguiente = 0;
  /** Aparición cuyo aviso está en curso (null si se está esperando). */
  private aparicionEnCurso: number | null = null;
  private peligroEnCurso: TipoPeligro | null = null;
  private restanteActual: number;

  constructor(opciones: OpcionesDirectorPeligros = {}) {
    if (opciones.aleatorio !== undefined && typeof opciones.aleatorio !== 'function') {
      throw new Error('aleatorio debe ser una función.');
    }
    this.aleatorio = opciones.aleatorio ?? Math.random;
    this.ajustes = resolverAjustes(opciones);
    this.restanteActual = this.sortearEspera(0);
  }

  /** `esperando` (cuenta atrás a la próxima aparición) o `avisando`. */
  get estado(): EstadoDirector {
    return this.estadoInterno;
  }

  /** Segundos que faltan para el siguiente evento (`aviso` o `impacto`). */
  get restante(): number {
    return this.restanteActual;
  }

  /** Peligro cuyo aviso está en curso, o null si se está esperando. */
  get peligroActual(): TipoPeligro | null {
    return this.peligroEnCurso;
  }

  /** Índice de la aparición en aviso (0 = primera), o null en espera. */
  get aparicionActual(): number | null {
    return this.aparicionEnCurso;
  }

  /** Número de apariciones cuyo aviso ya ha comenzado. */
  get apariciones(): number {
    return this.indiceSiguiente;
  }

  /**
   * Avanza el director un paso fijo y devuelve los eventos producidos
   * (como máximo uno por paso en el uso normal del bucle).
   */
  actualizar(paso: number): readonly EventoDirector[] {
    if (!Number.isFinite(paso) || paso < 0) {
      throw new Error(`El paso de lógica debe ser finito y >= 0 (recibido: ${paso}).`);
    }
    if (paso === 0) {
      return [];
    }

    this.restanteActual -= paso;
    if (this.restanteActual > 0) {
      return [];
    }

    if (this.estadoInterno === 'esperando') {
      return [this.comenzarAviso()];
    }
    return [this.terminarAviso()];
  }

  /** Reinicia el director como al comienzo de una partida nueva. */
  reiniciar(): void {
    this.estadoInterno = 'esperando';
    this.indiceSiguiente = 0;
    this.aparicionEnCurso = null;
    this.peligroEnCurso = null;
    this.restanteActual = this.sortearEspera(0);
  }

  private comenzarAviso(): EventoDirectorAviso {
    const aparicion = this.indiceSiguiente;
    const peligro = elegirTipoPeligro(this.aleatorio, this.ajustes.tipos);
    const duracion = Math.max(
      this.ajustes.avisoMinimo,
      this.ajustes.avisoInicial - aparicion * this.ajustes.reduccionAviso,
    );
    this.estadoInterno = 'avisando';
    this.aparicionEnCurso = aparicion;
    this.peligroEnCurso = peligro;
    this.restanteActual = duracion;
    this.indiceSiguiente = aparicion + 1;
    return { tipo: 'aviso', peligro, aparicion, duracion };
  }

  private terminarAviso(): EventoDirectorImpacto {
    const peligro = this.peligroEnCurso;
    const aparicion = this.aparicionEnCurso;
    if (peligro === null || aparicion === null) {
      throw new Error('Estado interno inconsistente del director de peligros.');
    }
    this.estadoInterno = 'esperando';
    this.peligroEnCurso = null;
    this.aparicionEnCurso = null;
    this.restanteActual = this.sortearEspera(this.indiceSiguiente);
    return { tipo: 'impacto', peligro, aparicion };
  }

  private sortearEspera(aparicion: number): number {
    const reduccion = aparicion * this.ajustes.reduccionIntervalo;
    const min = Math.max(
      this.ajustes.intervaloMinimo.min,
      this.ajustes.intervaloInicial.min - reduccion,
    );
    const max = Math.max(
      this.ajustes.intervaloMinimo.max,
      this.ajustes.intervaloInicial.max - reduccion,
    );
    return sortearIntervaloPeligro({ min, max: Math.max(min, max) }, this.aleatorio);
  }
}
