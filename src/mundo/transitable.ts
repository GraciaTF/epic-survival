import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Escenario, TipoElemento } from './escenario';
import { SONDAS_PUENTE } from './suelo';

/*
 * Sensor de transitabilidad del terreno de Epic Survival.
 *
 * Responde "¿es (x, z) tierra pisable?" a partir de la geometría REAL
 * del escenario cargado (public/modelos/jungla.glb), no de un radio ni
 * de una zona prefijada:
 *
 * - TERRENO: altura de su superficie en (x, z). Fuera de su malla no hay
 *   terreno (null).
 * - PUENTE: altura de la superficie de paso (cubierta y rampas) con las
 *   MISMAS 9 sondas que usa `suelo.ts` (centro + 4 axiales + 4
 *   diagonales a 0,25 m, tomando el menor de los primeros golpes desde
 *   arriba): así se descartan las barandillas más altas y los accesos en
 *   rampa se reconocen igual que la cubierta.
 * - AGUA: altura de la lámina de agua en (x, z), tomando la mayor entre
 *   el mar (tipo `agua`, malla `agua_mar`, plano de Y≈0) y el río (tipo
 *   `rio`, malla `agua_rio`, cinta de Y≈0,10–0,62). Los bots evitan
 *   ambos por igual: el río tiene su propio subtipo semántico para el
 *   peligro de caída, no para dejar de ser agua no transitable.
 *
 * Un punto es transitable si hay superficie (terreno o cubierta de
 * puente) y esa superficie queda al menos `CONFIG.transitable.margenAgua`
 * por encima de la lámina de agua. Así:
 *
 * - el lecho del río (por debajo del río) y el fondo marino (por debajo
 *   del mar) NO son transitables;
 * - la tierra de las orillas y del interior sí lo es, hasta el mismo
 *   borde de la costa;
 * - la cubierta y las rampas del puente sí son transitables, mientras
 *   que cualquier punto del cauce fuera del puente no lo es.
 *
 * --- Índice espacial ---
 * Consultar los 24.200 triángulos del terreno en cada sonda y en cada
 * paso de lógica sería caro. Las mallas de terreno y puente se indexan
 * una sola vez en celdas XZ de 2 m; cada consulta solo recorre los
 * triángulos de su celda (unos pocos). El agua se consulta linealmente
 * sobre sus 124 triángulos (12 del mar + 112 del río): es barato y evita
 * meter los triángulos enormes del plano del mar en miles de celdas.
 *
 * Los vértices se transforman al espacio del mundo con `matrixWorld`
 * (igual que `src/fisica/mundo.ts`), de modo que la consulta coincide
 * con lo que se ve y con lo que colisiona. `updateMatrixWorld(true)` se
 * hace una vez al crear la consulta porque puede llegar antes del primer
 * render.
 */

/** Consulta de transitabilidad: true si (x, z) es tierra pisable. */
export type ConsultaTransitable = (x: number, z: number) => boolean;

/** Lado de la celda del índice espacial XZ, en m. */
const TAMANO_CELDA = 2;
/** Si un triángulo ocupa más celdas que esto se guarda como "grande". */
const MAX_CELDAS_POR_TRIANGULO = 64;
/** Desplazamiento para construir claves enteras no negativas de celda. */
const DESPLAZAMIENTO_CELDA = 32768;

/** Triángulo en coordenadas del mundo. */
interface Triangulo {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
}

/** Conjunto de triángulos con índice por celdas XZ. */
interface IndiceTriangulos {
  readonly triangulos: readonly Triangulo[];
  readonly celdas: ReadonlyMap<number, readonly number[]>;
  readonly grandes: readonly number[];
}

/** Clave entera única de una celda (ix, iz). */
function claveCelda(ix: number, iz: number): number {
  return (ix + DESPLAZAMIENTO_CELDA) * 65536 + (iz + DESPLAZAMIENTO_CELDA);
}

/** Recopila las mallas de un tipo de elemento del escenario. */
function recolectarMallas(escenario: Escenario, tipo: TipoElemento): THREE.Mesh[] {
  const mallas: THREE.Mesh[] = [];
  for (const elemento of escenario.porTipo(tipo)) {
    elemento.objeto.traverse((hijo) => {
      if (hijo instanceof THREE.Mesh) {
        mallas.push(hijo);
      }
    });
  }
  return mallas;
}

/** Vuelca las mallas a triángulos en coordenadas del mundo. */
function extraerTriangulos(mallas: readonly THREE.Mesh[]): Triangulo[] {
  const triangulos: Triangulo[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (const malla of mallas) {
    const posicion = malla.geometry.getAttribute('position');
    if (posicion === undefined) {
      continue;
    }
    const indice = malla.geometry.index;
    const cuenta = indice !== null ? indice.count : posicion.count;

    const copiar = (i: number, destino: THREE.Vector3): void => {
      destino.fromBufferAttribute(posicion, i).applyMatrix4(malla.matrixWorld);
    };

    for (let i = 0; i + 2 < cuenta; i += 3) {
      const ia = indice !== null ? indice.getX(i) : i;
      const ib = indice !== null ? indice.getX(i + 1) : i + 1;
      const ic = indice !== null ? indice.getX(i + 2) : i + 2;
      copiar(ia, a);
      copiar(ib, b);
      copiar(ic, c);
      triangulos.push({
        ax: a.x,
        ay: a.y,
        az: a.z,
        bx: b.x,
        by: b.y,
        bz: b.z,
        cx: c.x,
        cy: c.y,
        cz: c.z,
      });
    }
  }
  return triangulos;
}

/** Crea el índice espacial XZ de un conjunto de triángulos. */
function crearIndice(triangulos: readonly Triangulo[]): IndiceTriangulos {
  const celdas = new Map<number, number[]>();
  const grandes: number[] = [];

  for (let i = 0; i < triangulos.length; i++) {
    const t = triangulos[i];
    if (t === undefined) {
      continue;
    }
    const minX = Math.min(t.ax, t.bx, t.cx);
    const maxX = Math.max(t.ax, t.bx, t.cx);
    const minZ = Math.min(t.az, t.bz, t.cz);
    const maxZ = Math.max(t.az, t.bz, t.cz);
    const ix0 = Math.floor(minX / TAMANO_CELDA);
    const ix1 = Math.floor(maxX / TAMANO_CELDA);
    const iz0 = Math.floor(minZ / TAMANO_CELDA);
    const iz1 = Math.floor(maxZ / TAMANO_CELDA);
    const ancho = ix1 - ix0 + 1;
    const alto = iz1 - iz0 + 1;

    if (ancho * alto > MAX_CELDAS_POR_TRIANGULO) {
      grandes.push(i);
      continue;
    }
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const clave = claveCelda(ix, iz);
        let lista = celdas.get(clave);
        if (lista === undefined) {
          lista = [];
          celdas.set(clave, lista);
        }
        lista.push(i);
      }
    }
  }

  return { triangulos, celdas, grandes };
}

/**
 * Altura de la superficie del triángulo en (x, z), o null si el punto
 * cae fuera de su proyección XZ. La inclusión de bordes con una pequeña
 * tolerancia evita huecos entre triángulos contiguos.
 */
function alturaEnTriangulo(t: Triangulo, x: number, z: number): number | null {
  const { ax, ay, az, bx, by, bz, cx, cy, cz } = t;
  const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(den) < 1e-12) {
    return null;
  }
  const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
  const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
  const w = 1 - u - v;
  if (u < -1e-9 || v < -1e-9 || w < -1e-9) {
    return null;
  }
  return u * ay + v * by + w * cy;
}

/** Mayor altura (primer golpe desde arriba) de un índice en (x, z). */
function alturaMaximaEnIndice(indice: IndiceTriangulos, x: number, z: number): number | null {
  const ix = Math.floor(x / TAMANO_CELDA);
  const iz = Math.floor(z / TAMANO_CELDA);
  const lista = indice.celdas.get(claveCelda(ix, iz));
  let mayor: number | null = null;

  const visitar = (id: number): void => {
    const t = indice.triangulos[id];
    if (t === undefined) {
      return;
    }
    const y = alturaEnTriangulo(t, x, z);
    if (y !== null && (mayor === null || y > mayor)) {
      mayor = y;
    }
  };

  if (lista !== undefined) {
    for (const id of lista) {
      visitar(id);
    }
  }
  for (const id of indice.grandes) {
    visitar(id);
  }
  return mayor;
}

/** Mayor altura (primer golpe desde arriba) de una lista de triángulos. */
function alturaMaximaEnLista(
  triangulos: readonly Triangulo[],
  x: number,
  z: number,
): number | null {
  let mayor: number | null = null;
  for (const t of triangulos) {
    const y = alturaEnTriangulo(t, x, z);
    if (y !== null && (mayor === null || y > mayor)) {
      mayor = y;
    }
  }
  return mayor;
}

/**
 * Crea la consulta de transitabilidad para un escenario cargado.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @returns Función que indica si un punto X/Z es tierra pisable.
 */
export function crearConsultaTransitable(escenario: Escenario): ConsultaTransitable {
  escenario.modelo.updateMatrixWorld(true);

  const indiceTerreno = crearIndice(extraerTriangulos(recolectarMallas(escenario, 'terreno')));
  const indicePuente = crearIndice(extraerTriangulos(recolectarMallas(escenario, 'puente')));
  // El agua la forman el mar y el río: se consulta linealmente (124
  // triángulos, con 12 enormes en el plano del mar que no conviene
  // indexar en miles de celdas). Ambos tipos bloquean el paso a los
  // bots, aunque solo el río active después el peligro de caída.
  const triangulosAgua = [
    ...extraerTriangulos(recolectarMallas(escenario, 'agua')),
    ...extraerTriangulos(recolectarMallas(escenario, 'rio')),
  ];

  /** Altura de la superficie del puente (cubierta o rampas): menor de las 9 sondas, o null. */
  const alturaPuente = (x: number, z: number): number | null => {
    let menor: number | null = null;
    for (const [dx, dz] of SONDAS_PUENTE) {
      const y = alturaMaximaEnIndice(indicePuente, x + dx, z + dz);
      if (y !== null && (menor === null || y < menor)) {
        menor = y;
      }
    }
    return menor;
  };

  return (x: number, z: number): boolean => {
    const yTerreno = alturaMaximaEnIndice(indiceTerreno, x, z);
    const yPuente = alturaPuente(x, z);

    // Superficie pisable: la más alta de terreno y puente (cubierta o rampa).
    let ySuperficie: number | null;
    if (yTerreno === null) {
      ySuperficie = yPuente;
    } else if (yPuente === null) {
      ySuperficie = yTerreno;
    } else {
      ySuperficie = Math.max(yTerreno, yPuente);
    }
    if (ySuperficie === null) {
      return false;
    }

    const yAgua = alturaMaximaEnLista(triangulosAgua, x, z);
    if (yAgua === null) {
      return true;
    }
    return ySuperficie >= yAgua + CONFIG.transitable.margenAgua;
  };
}

/** Consulta de zona jugable: true si (x, z) permite estar al personaje. */
export type ConsultaZonaJugable = (x: number, z: number) => boolean;

/** Ajustes opcionales de `crearConsultaZonaJugable`. */
export interface OpcionesZonaJugable {
  /** Profundidad máxima vadeable del mar, en m (CONFIG.limiteMar.profundidadMaxima). */
  readonly profundidadMaxima?: number;
}

/**
 * Crea la consulta de la zona jugable frente al mar: el personaje puede
 * estar en cualquier punto con terreno (tierra o cauce del río) siempre
 * que el mar no tenga allí más de `profundidadMaxima` de agua. Fuera de
 * la malla del terreno, o donde el lecho marino queda demasiado profundo,
 * la consulta devuelve false y el controlador físico aplica la barrera
 * invisible que impide avanzar (jugador y bots).
 *
 * Solo usa la malla del mar (tipo `agua`) y el terreno (tipo `terreno`):
 * el río no es una barrera (tiene su propio peligro por caída) y el mar
 * no causa daño por sí mismo.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @param opciones Profundidad máxima opcional (por defecto CONFIG).
 * @returns Predicado que indica si (x, z) pertenece a la zona jugable.
 */
export function crearConsultaZonaJugable(
  escenario: Escenario,
  opciones: OpcionesZonaJugable = {},
): ConsultaZonaJugable {
  escenario.modelo.updateMatrixWorld(true);

  const indiceTerreno = crearIndice(extraerTriangulos(recolectarMallas(escenario, 'terreno')));
  // El mar es un plano enorme: se consulta linealmente, como el agua en
  // `crearConsultaTransitable`, para no indexarlo en miles de celdas.
  const triangulosMar = extraerTriangulos(recolectarMallas(escenario, 'agua'));
  const profundidadMaxima = opciones.profundidadMaxima ?? CONFIG.limiteMar.profundidadMaxima;

  return (x: number, z: number): boolean => {
    const yTerreno = alturaMaximaEnIndice(indiceTerreno, x, z);
    if (yTerreno === null) {
      return false;
    }
    const yMar = alturaMaximaEnLista(triangulosMar, x, z);
    if (yMar === null) {
      return true;
    }
    // Profundidad positiva si el lecho queda por debajo de la lámina del
    // mar; negativa en tierra emergida o en el cauce elevado del río.
    return yMar - yTerreno <= profundidadMaxima;
  };
}
