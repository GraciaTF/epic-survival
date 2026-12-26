import * as THREE from 'three';
import { CONFIG } from '../config';
import type { MundoFisico } from '../fisica/mundo';
import type { SacudidaCamara } from '../nucleo/camara';
import type { EscenarioPeligros } from './escenarioPeligros';
import type { ArbolCaidiblePeligro, PuntoXZ } from './tipos';

/*
 * Vista Three.js del terremoto de Epic Survival (docs/diseno.md §3.5).
 *
 * - AVISO: comunica a la cámara la sacudida (`aplicarTemblor`) con la
 *   amplitud, frecuencia y balanceo de CONFIG.peligros.terremoto. La
 *   intensidad crece ligeramente durante el aviso; al impactar se
 *   detiene.
 * - IMPACTO: si es la primera aparición, retira la colisión de todas
 *   las piezas del puente (`MundoFisico.piezasPuente`) y las hace
 *   colapsar visualmente (giro y caída, con pequeños retardos). Si cae
 *   un árbol, retira su cuerpo físico y lo abate alrededor de su base
 *   real en la dirección sorteada, hasta quedar tumbado.
 * - REINICIO: restituye matrices, visibilidad y colisiones originales.
 *
 * Los objetos del GLB tienen la geometría en coordenadas de mundo y
 * transformada identidad; la caída se aplica con una matriz que gira
 * alrededor de la base o del centro de cada pieza, sin cambiar el
 * modelo ni tocar las demás piezas del escenario.
 *
 * `actualizar(dt)` se llama una vez por fotograma (presentación).
 */

/** Destino mínimo de la sacudida (lo cumple `CamaraTerceraPersona`). */
export interface DestinoSacudidaTerremoto {
  fijarSacudida(sacudida: SacudidaCamara | null): void;
}

/** Opciones de creación de la vista del terremoto. */
export interface OpcionesVistaTerremoto {
  /** Datos geométricos reales de peligros. */
  readonly datos: EscenarioPeligros;
  /** Mundo físico para retirar/restituir las colisiones. */
  readonly fisica: Pick<
    MundoFisico,
    'piezasPuente' | 'arbolCaidible'
  >;
  /** Cámara a la que aplicar la sacudida (opcional en pruebas). */
  readonly camara?: DestinoSacudidaTerremoto;
}

/** Datos del impacto que necesita la vista (los emite ControlPeligros). */
export interface DatosImpactoTerremotoVista {
  readonly puenteDestruido: boolean;
  readonly arbol: ArbolCaidiblePeligro | null;
  readonly direccionCaida: PuntoXZ | null;
}

interface PiezaPuenteAnimada {
  readonly objeto: THREE.Object3D;
  readonly centro: THREE.Vector3;
  readonly eje: THREE.Vector3;
  readonly sentido: number;
  readonly retardo: number;
  readonly matrizOriginal: THREE.Matrix4;
  readonly matrixAutoUpdateOriginal: boolean;
  readonly visibleOriginal: boolean;
  colapsando: boolean;
  progreso: number;
}

interface ArbolAnimado {
  readonly datos: ArbolCaidiblePeligro;
  readonly objeto: THREE.Object3D;
  readonly base: THREE.Vector3;
  readonly matrizOriginal: THREE.Matrix4;
  readonly matrixAutoUpdateOriginal: boolean;
  readonly visibleOriginal: boolean;
  cayendo: boolean;
  progreso: number;
  direccion: PuntoXZ | null;
}

const ANGULO_CAIDA_ARBOL = Math.PI / 2;

/** Matriz de giro alrededor de un pivote del mundo, aplicada a la original. */
function matrizGiroAlrededor(
  pivote: THREE.Vector3,
  eje: THREE.Vector3,
  angulo: number,
  original: THREE.Matrix4,
  destino: THREE.Matrix4,
): THREE.Matrix4 {
  const giro = new THREE.Matrix4().makeRotationAxis(eje, angulo);
  const traslacion = new THREE.Matrix4().makeTranslation(pivote.x, pivote.y, pivote.z);
  const traslacionInversa = new THREE.Matrix4().makeTranslation(
    -pivote.x,
    -pivote.y,
    -pivote.z,
  );
  return destino
    .copy(traslacion)
    .multiply(giro)
    .multiply(traslacionInversa)
    .multiply(original);
}

export class VistaTerremoto {
  private readonly camara: DestinoSacudidaTerremoto | undefined;
  private readonly fisica: OpcionesVistaTerremoto['fisica'];
  private readonly piezasPuente: PiezaPuenteAnimada[] = [];
  private readonly arboles: ArbolAnimado[] = [];
  private readonly arbolesPorId = new Map<string, ArbolAnimado>();

  private avisando = false;
  private duracionAviso = 0;
  private tiempoAviso = 0;
  private puenteDestruidoActual = false;
  private readonly scratch = new THREE.Matrix4();

  constructor(opciones: OpcionesVistaTerremoto) {
    this.camara = opciones.camara;
    this.fisica = opciones.fisica;
    // Asegura que las cajas de las piezas ya están en coordenadas de mundo.
    for (const pieza of opciones.datos.piezasPuente) {
      pieza.objeto.updateMatrixWorld(true);
    }
    for (const arbol of opciones.datos.arbolesEscenario) {
      arbol.objeto.updateMatrixWorld(true);
    }

    opciones.datos.piezasPuente.forEach((elemento, indice) => {
      const objeto = elemento.objeto;
      const caja = new THREE.Box3().setFromObject(objeto);
      const centro = caja.getCenter(new THREE.Vector3());
      const eje =
        indice % 2 === 0
          ? new THREE.Vector3(1, 0, 0.35).normalize()
          : new THREE.Vector3(0.25, 0, 1).normalize();
      this.piezasPuente.push({
        objeto,
        centro,
        eje,
        sentido: indice % 2 === 0 ? 1 : -1,
        retardo: indice * 0.035,
        matrizOriginal: objeto.matrix.clone(),
        matrixAutoUpdateOriginal: objeto.matrixAutoUpdate,
        visibleOriginal: objeto.visible,
        colapsando: false,
        progreso: 0,
      });
    });

    for (const arbol of opciones.datos.arbolesEscenario) {
      const datos = arbol.datos;
      const base = new THREE.Vector3(datos.x, datos.y, datos.z);
      // Si el objeto tuviera transformada propia, la base se ajusta a su
      // espacio local; en el GLB real es identidad y coincide con el mundo.
      arbol.objeto.worldToLocal(base);
      const animado: ArbolAnimado = {
        datos,
        objeto: arbol.objeto,
        base,
        matrizOriginal: arbol.objeto.matrix.clone(),
        matrixAutoUpdateOriginal: arbol.objeto.matrixAutoUpdate,
        visibleOriginal: arbol.objeto.visible,
        cayendo: false,
        progreso: 0,
        direccion: null,
      };
      this.arboles.push(animado);
      this.arbolesPorId.set(datos.id, animado);
    }
  }

  /** true durante el aviso previo (temblor de cámara activo). */
  get temblorActivo(): boolean {
    return this.avisando;
  }

  /** true desde el primer impacto que derriba el puente hasta reiniciar. */
  get puenteDestruido(): boolean {
    return this.puenteDestruidoActual;
  }

  /** Identificadores de los árboles ya tirados (en caída o caídos). */
  get arbolesCaidos(): readonly string[] {
    return this.arboles.filter((arbol) => arbol.cayendo).map((arbol) => arbol.datos.id);
  }

  /** Progreso de caída de un árbol (0..1), o null si no existe. */
  progresoCaidaArbol(id: string): number | null {
    const arbol = this.arbolesPorId.get(id);
    return arbol === undefined ? null : arbol.progreso;
  }

  /**
   * Comienza el aviso previo de terremoto: activa la sacudida durante
   * `duracion` segundos. No modifica el puente ni los árboles.
   */
  iniciarAviso(duracion: number): void {
    this.avisando = true;
    this.duracionAviso = Number.isFinite(duracion) && duracion > 0 ? duracion : 0;
    this.tiempoAviso = 0;
    this.aplicarTemblor(1);
  }

  /** Detiene el temblor (fin del aviso o cancelación de la partida). */
  detenerAviso(): void {
    this.avisando = false;
    this.tiempoAviso = 0;
    this.aplicarTemblor(0);
  }

  /**
   * Aplica la sacudida de cámara con una intensidad 0..1. La intensidad
   * se multiplica por los valores de CONFIG; con 0 o sin aviso activo
   * retira la sacudida.
   */
  aplicarTemblor(intensidad = 1): void {
    if (this.camara === undefined) {
      return;
    }
    if (!this.avisando || !(intensidad > 0)) {
      this.camara.fijarSacudida(null);
      return;
    }
    const factor = Math.min(1, intensidad);
    const config = CONFIG.peligros.terremoto;
    this.camara.fijarSacudida({
      amplitud: config.amplitudTemblor * factor,
      frecuencia: config.frecuenciaTemblor,
      giro: config.giroTemblor * factor,
    });
  }

  /** Fin del aviso: colapso del puente (si procede) y caída del árbol. */
  impacto(impacto: DatosImpactoTerremotoVista): void {
    this.detenerAviso();

    if (impacto.puenteDestruido && !this.puenteDestruidoActual) {
      this.puenteDestruidoActual = true;
      for (const pieza of this.fisica.piezasPuente) {
        pieza.desactivar();
      }
      for (const pieza of this.piezasPuente) {
        pieza.colapsando = true;
        pieza.progreso = 0;
        pieza.objeto.matrixAutoUpdate = false;
      }
    }

    const arbol = impacto.arbol;
    const direccion = impacto.direccionCaida;
    if (arbol !== null && direccion !== null) {
      const animado = this.arbolesPorId.get(arbol.id);
      if (animado !== undefined && !animado.cayendo) {
        animado.cayendo = true;
        animado.progreso = 0;
        animado.direccion = { x: direccion.x, z: direccion.z };
        animado.objeto.matrixAutoUpdate = false;
        this.fisica.arbolCaidible(arbol.id)?.desactivar();
      }
    }
  }

  /** Avanza las animaciones de temblor, colapso del puente y caída de árboles. */
  actualizar(dt: number): void {
    if (!(dt > 0)) {
      return;
    }

    if (this.avisando) {
      this.tiempoAviso += dt;
      const rampa =
        this.duracionAviso > 0 ? Math.min(1, this.tiempoAviso / this.duracionAviso) : 1;
      this.aplicarTemblor(0.65 + 0.35 * rampa);
    }

    const duracionColapso = Math.max(0.001, CONFIG.peligros.terremoto.duracionColapsoPuente);
    for (const pieza of this.piezasPuente) {
      if (!pieza.colapsando || pieza.progreso >= 1) {
        continue;
      }
      const avance = dt / duracionColapso;
      const local = Math.min(
        1,
        Math.max(0, (pieza.progreso + avance - pieza.retardo) / (1 - pieza.retardo)),
      );
      pieza.progreso = Math.min(1, pieza.progreso + avance);
      const suave = local * local;
      const angulo = suave * (0.75 + (pieza.sentido > 0 ? 0.35 : 0.15)) * pieza.sentido;
      const caidaY = -suave * 7.5;
      const giro = matrizGiroAlrededor(
        pieza.centro,
        pieza.eje,
        angulo,
        pieza.matrizOriginal,
        this.scratch,
      );
      // Caída vertical adicional en el espacio del mundo.
      const traslacion = new THREE.Matrix4().makeTranslation(0, caidaY, 0);
      pieza.objeto.matrix.copy(traslacion.multiply(giro));
      pieza.objeto.matrixWorldNeedsUpdate = true;
      pieza.objeto.visible = pieza.progreso < 1;
    }

    const duracionArbol = Math.max(0.001, CONFIG.peligros.terremoto.duracionCaidaArbol);
    for (const arbol of this.arboles) {
      if (!arbol.cayendo || arbol.direccion === null || arbol.progreso >= 1) {
        continue;
      }
      // Avance con una leve aceleración inicial: la copa tarda en vencer
      // la inercia y luego cae de golpe, como un árbol talado.
      const avance = dt / duracionArbol;
      arbol.progreso = Math.min(1, arbol.progreso + avance);
      const suave = arbol.progreso * arbol.progreso * (3 - 2 * arbol.progreso);
      const angulo = suave * ANGULO_CAIDA_ARBOL;
      const eje = new THREE.Vector3(
        arbol.direccion.z,
        0,
        -arbol.direccion.x,
      ).normalize();
      const matriz = matrizGiroAlrededor(
        arbol.base,
        eje,
        angulo,
        arbol.matrizOriginal,
        this.scratch,
      );
      arbol.objeto.matrix.copy(matriz);
      arbol.objeto.matrixWorldNeedsUpdate = true;
    }
  }

  /** Restituye el escenario (puente y árboles en pie) para una partida nueva. */
  reiniciar(): void {
    this.detenerAviso();
    this.puenteDestruidoActual = false;

    for (const pieza of this.fisica.piezasPuente) {
      pieza.activar();
    }
    for (const pieza of this.piezasPuente) {
      pieza.colapsando = false;
      pieza.progreso = 0;
      pieza.objeto.matrix.copy(pieza.matrizOriginal);
      pieza.objeto.matrixAutoUpdate = pieza.matrixAutoUpdateOriginal;
      pieza.objeto.visible = pieza.visibleOriginal;
      pieza.objeto.matrixWorldNeedsUpdate = true;
    }
    for (const arbol of this.arboles) {
      arbol.cayendo = false;
      arbol.progreso = 0;
      arbol.direccion = null;
      arbol.objeto.matrix.copy(arbol.matrizOriginal);
      arbol.objeto.matrixAutoUpdate = arbol.matrixAutoUpdateOriginal;
      arbol.objeto.visible = arbol.visibleOriginal;
      arbol.objeto.matrixWorldNeedsUpdate = true;
      this.fisica.arbolCaidible(arbol.datos.id)?.activar();
    }
  }
}
