import * as THREE from 'three';
import type { Escenario } from './escenario';

/*
 * Consulta de la altura real de la superficie del río de Epic Survival.
 *
 * Responde "¿cuál es la altura de la lámina del río en (x, z)?" usando
 * SOLO la geometría del escenario con tipo `'rio'` (la malla
 * `agua_rio`, 112 triángulos en el GLB actual). No incluye el mar
 * (`tipo 'agua'`): así en el océano la consulta devuelve `null` y el
 * peligro de río no se dispara fuera del cauce.
 *
 * Los vértices se transforman con `matrixWorld` (igual que el mundo
 * físico), de modo que la altura coincide con lo que se ve. La malla
 * del río es pequeña, así que se recorre linealmente en cada consulta
 * (no hace falta índice espacial como en el terreno).
 */

/**
 * Altura de la lámina del río en (x, z), o `null` si (x, z) cae fuera
 * de la proyección horizontal de la malla del río.
 */
export type ConsultaAlturaRio = (x: number, z: number) => number | null;

/** Triángulo del río en coordenadas del mundo. */
interface TrianguloRio {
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

/** Recopila las mallas de todos los elementos de tipo `'rio'`. */
function recolectarMallasRio(escenario: Escenario): THREE.Mesh[] {
  const mallas: THREE.Mesh[] = [];
  for (const elemento of escenario.porTipo('rio')) {
    elemento.objeto.traverse((hijo) => {
      if (hijo instanceof THREE.Mesh) {
        mallas.push(hijo);
      }
    });
  }
  return mallas;
}

/** Vuelca las mallas del río a triángulos en coordenadas del mundo. */
function extraerTriangulos(mallas: readonly THREE.Mesh[]): TrianguloRio[] {
  const triangulos: TrianguloRio[] = [];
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

/**
 * Altura de la superficie del triángulo en (x, z), o `null` si el punto
 * cae fuera de su proyección XZ. Incluye los bordes con una tolerancia
 * pequeña para no dejar grietas entre triángulos contiguos.
 */
function alturaEnTriangulo(t: TrianguloRio, x: number, z: number): number | null {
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

/**
 * Crea la consulta de la altura real de la superficie del río.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @returns Función que devuelve la altura del río en (x, z), o `null`
 *          si ese punto no pertenece a la malla del río.
 */
export function crearConsultaAlturaRio(escenario: Escenario): ConsultaAlturaRio {
  escenario.modelo.updateMatrixWorld(true);
  const triangulos = extraerTriangulos(recolectarMallasRio(escenario));

  return (x: number, z: number): number | null => {
    let mayor: number | null = null;
    for (const triangulo of triangulos) {
      const y = alturaEnTriangulo(triangulo, x, z);
      if (y !== null && (mayor === null || y > mayor)) {
        mayor = y;
      }
    }
    return mayor;
  };
}
