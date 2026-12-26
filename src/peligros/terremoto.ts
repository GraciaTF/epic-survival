import { CONFIG } from '../config';
import { indiceAleatorio, normalizarAleatorio } from './aleatorio';
import type { ArbolCaidiblePeligro, ParticipantePeligro, PuntoXZ } from './tipos';

/*
 * Terremoto de Epic Survival (docs/diseno.md §3.5): LÓGICA PURA.
 *
 * - La PRIMERA aparición destruye el puente completo y tira un árbol
 *   aleatorio que aún esté en pie.
 * - Las apariciones siguientes ya NO destruyen el puente (el estado se
 *   conserva durante la partida) y tiran otro árbol aleatorio de los que
 *   queden en pie.
 * - El árbol cae desde su base en una dirección horizontal sorteada; su
 *   copa barre un segmento de longitud igual a la altura real del árbol.
 *   Un participante resulta alcanzado si su posición horizontal está a
 *   distancia `radioImpactoArbol` o menos de ese segmento.
 * - El terremoto no quita vidas por sí mismo: el daño lo produce la
 *   caída del árbol (peligro `'arbol'`, que el casco puede absorber una
 *   vez). El colapso del puente es físico/visual y lo aplican las vistas.
 *
 * `reiniciar()` devuelve el estado a una partida nueva: puente en pie y
 * todos los árboles disponibles otra vez.
 *
 * Sin Three.js, Rapier ni DOM: el azar se inyecta y el resultado son
 * datos que `ControlPeligros` convierte en sucesos y eventos de vista.
 */

/** Opciones de creación del terremoto. */
export interface OpcionesTerremoto {
  /** Árboles caíbles reales del escenario. */
  readonly arboles: readonly ArbolCaidiblePeligro[];
  /** Radio horizontal de impacto de la caída, en m (CONFIG.peligros.terremoto). */
  readonly radioImpactoArbol?: number;
  /** Generador aleatorio en [0, 1) (por defecto Math.random). */
  readonly aleatorio?: () => number;
}

/** Resultado de resolver el impacto de una aparición del terremoto. */
export interface ResolucionTerremoto {
  /** Índice de la aparición (0 = primera). */
  readonly aparicion: number;
  /** true solo si esta aparición ha destruido el puente. */
  readonly puenteDestruido: boolean;
  /** Árbol tirado en esta aparición, o null si ya no queda ninguno en pie. */
  readonly arbol: ArbolCaidiblePeligro | null;
  /** Dirección horizontal unitaria de caída, o null si no cayó ningún árbol. */
  readonly direccionCaida: PuntoXZ | null;
  /** Identificadores de participantes alcanzados por la caída, en orden. */
  readonly damnificados: readonly string[];
}

/**
 * Distancia horizontal mínima entre el punto (px, pz) y el segmento
 * A–B del plano X/Z, en metros. Si el segmento tiene longitud cero,
 * devuelve la distancia al punto A.
 */
export function distanciaPuntoSegmentoXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const longitudCuadrada = dx * dx + dz * dz;
  if (longitudCuadrada === 0) {
    return Math.hypot(px - ax, pz - az);
  }
  const t = Math.min(
    1,
    Math.max(0, ((px - ax) * dx + (pz - az) * dz) / longitudCuadrada),
  );
  const x = ax + dx * t;
  const z = az + dz * t;
  return Math.hypot(px - x, pz - z);
}

/** Estado puro del terremoto a lo largo de la partida. */
export class Terremoto {
  private readonly arboles: readonly ArbolCaidiblePeligro[];
  private readonly radioImpacto: number;
  private readonly aleatorio: () => number;
  private puenteDestruidoActual = false;
  private readonly caidos = new Set<string>();
  private apariciones = 0;

  constructor(opciones: OpcionesTerremoto) {
    if (opciones.aleatorio !== undefined && typeof opciones.aleatorio !== 'function') {
      throw new Error('aleatorio debe ser una función.');
    }
    const radio = opciones.radioImpactoArbol ?? CONFIG.peligros.terremoto.radioImpactoArbol;
    if (!Number.isFinite(radio) || radio < 0) {
      throw new Error(`radioImpactoArbol debe ser un número finito >= 0 (recibido: ${radio}).`);
    }
    const ids = new Set<string>();
    for (const arbol of opciones.arboles) {
      if (ids.has(arbol.id)) {
        throw new Error(`Árbol caíble repetido: "${arbol.id}".`);
      }
      ids.add(arbol.id);
      if (!Number.isFinite(arbol.altura) || arbol.altura < 0) {
        throw new Error(`Altura no válida para el árbol "${arbol.id}": ${arbol.altura}.`);
      }
    }
    this.arboles = [...opciones.arboles];
    this.radioImpacto = radio;
    this.aleatorio = opciones.aleatorio ?? Math.random;
  }

  /** true a partir del primer terremoto de la partida. */
  get puenteDestruido(): boolean {
    return this.puenteDestruidoActual;
  }

  /** Identificadores de los árboles ya tirados, en orden de caída. */
  get arbolesCaidos(): readonly string[] {
    return [...this.caidos];
  }

  /** Número de terremotos ya resueltos en la partida. */
  get aparicionesResueltas(): number {
    return this.apariciones;
  }

  /**
   * Resuelve una aparición del terremoto con los participantes activos
   * y sus posiciones actuales (pies). Consume azar solo si queda algún
   * árbol por tirar: primero el árbol y después la dirección de caída.
   */
  resolver(participantes: readonly ParticipantePeligro[]): ResolucionTerremoto {
    const aparicion = this.apariciones;
    this.apariciones++;

    const destruyePuente = !this.puenteDestruidoActual;
    if (destruyePuente) {
      this.puenteDestruidoActual = true;
    }

    const disponibles = this.arboles.filter((arbol) => !this.caidos.has(arbol.id));
    let arbol: ArbolCaidiblePeligro | null = null;
    let direccionCaida: PuntoXZ | null = null;
    const damnificados: string[] = [];

    if (disponibles.length > 0) {
      const elegido = disponibles[indiceAleatorio(this.aleatorio, disponibles.length)];
      if (elegido === undefined) {
        throw new Error('No se pudo elegir un árbol caíble.');
      }
      arbol = elegido;
      this.caidos.add(elegido.id);

      const angulo = normalizarAleatorio(this.aleatorio) * Math.PI * 2;
      direccionCaida = { x: Math.cos(angulo), z: Math.sin(angulo) };

      const finX = elegido.x + direccionCaida.x * elegido.altura;
      const finZ = elegido.z + direccionCaida.z * elegido.altura;
      for (const participante of participantes) {
        const distancia = distanciaPuntoSegmentoXZ(
          participante.x,
          participante.z,
          elegido.x,
          elegido.z,
          finX,
          finZ,
        );
        if (distancia <= this.radioImpacto) {
          damnificados.push(participante.id);
        }
      }
    }

    return {
      aparicion,
      puenteDestruido: destruyePuente,
      arbol,
      direccionCaida,
      damnificados,
    };
  }

  /** Reinicia el estado para una partida nueva. */
  reiniciar(): void {
    this.puenteDestruidoActual = false;
    this.caidos.clear();
    this.apariciones = 0;
  }
}
