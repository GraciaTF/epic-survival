import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';

/*
 * Representación visual de las botas de velocidad de Epic Survival
 * (Three.js).
 *
 * Es un par de botas de montaña marrones con suela oscura y una franja
 * turquesa que flota ligeramente sobre el terreno, gira despacio y se
 * balancea en vertical para que se distinga con facilidad en la selva.
 * La geometría y los materiales se crean una sola vez por instancia; el
 * objeto no conoce las reglas, el esprint ni el HUD.
 *
 * `VistaBotas` acompaña a la lógica pura `Botas`
 * (src/objetos/botas.ts): main.ts crea UNA vista en la ubicación
 * sorteada y llama a `retirar()` cuando la lógica detecta la recogida.
 * Al retirarlas desaparecen de la escena (`removeFromParent`) y dejan de
 * dibujarse. `colocarEn` permite reutilizar la vista en una nueva
 * partida con la nueva ubicación sorteada.
 */

/** Crea una bota (suela, pie, caña y franja) con el sufijo de lado. */
function crearBota(
  lado: 'izquierda' | 'derecha',
  materialCuero: THREE.Material,
  materialSuela: THREE.Material,
  materialFranja: THREE.Material,
): THREE.Group {
  const config = CONFIG.objetos.botas;
  const bota = new THREE.Group();
  bota.name = `botas-${lado}`;

  const alturaPieBase = config.grosorSuela;

  const suela = new THREE.Mesh(
    new THREE.BoxGeometry(
      config.anchoPie * 1.08,
      config.grosorSuela,
      config.largoPie * 1.05,
    ),
    materialSuela,
  );
  suela.name = `botas-${lado}-suela`;
  suela.position.set(0, config.grosorSuela / 2, config.largoPie * 0.1);
  suela.castShadow = true;
  bota.add(suela);

  const pie = new THREE.Mesh(
    new THREE.BoxGeometry(config.anchoPie, config.altoPie, config.largoPie),
    materialCuero,
  );
  pie.name = `botas-${lado}-pie`;
  pie.position.set(0, alturaPieBase + config.altoPie / 2, config.largoPie * 0.1);
  pie.castShadow = true;
  bota.add(pie);

  const cana = new THREE.Mesh(
    new THREE.BoxGeometry(config.anchoCana, config.altoCana, config.fondoCana),
    materialCuero,
  );
  cana.name = `botas-${lado}-cana`;
  cana.position.set(
    0,
    alturaPieBase + config.altoPie + config.altoCana / 2,
    -config.fondoCana * 0.1,
  );
  cana.castShadow = true;
  bota.add(cana);

  const franja = new THREE.Mesh(
    new THREE.BoxGeometry(
      config.anchoCana * 1.06,
      config.altoCana * 0.18,
      config.fondoCana * 1.06,
    ),
    materialFranja,
  );
  franja.name = `botas-${lado}-franja`;
  franja.position.set(
    0,
    alturaPieBase + config.altoPie + config.altoCana * 0.72,
    -config.fondoCana * 0.1,
  );
  bota.add(franja);

  return bota;
}

/** Crea el modelo 3D de las botas (par izquierda/derecha). */
export function crearModeloBotas(): THREE.Group {
  const config = CONFIG.objetos.botas;
  const grupo = new THREE.Group();
  grupo.name = 'botas';

  const materialCuero = new THREE.MeshStandardMaterial({
    color: 0x8b4a24,
    roughness: 0.55,
    metalness: 0.05,
    emissive: 0x2c1407,
    emissiveIntensity: 0.32,
  });
  const materialSuela = new THREE.MeshStandardMaterial({
    color: 0x2e2218,
    roughness: 0.8,
    metalness: 0.02,
    emissive: 0x120c06,
    emissiveIntensity: 0.25,
  });
  const materialFranja = new THREE.MeshStandardMaterial({
    color: 0x37c8d8,
    roughness: 0.35,
    metalness: 0.1,
    emissive: 0x0e4a52,
    emissiveIntensity: 0.4,
  });

  const izquierda = crearBota('izquierda', materialCuero, materialSuela, materialFranja);
  izquierda.position.x = -config.separacionVisual / 2;
  const derecha = crearBota('derecha', materialCuero, materialSuela, materialFranja);
  derecha.position.x = config.separacionVisual / 2;
  grupo.add(izquierda, derecha);

  return grupo;
}

/** Vista animada de las botas en la escena. */
export class VistaBotas {
  /** Raíz del modelo: hay que añadirla a la escena. */
  readonly objeto: THREE.Group;
  private yBase: number;
  private tiempo = 0;
  private retirado = false;

  /**
   * @param posicion Posición de los pies del terreno donde se apoyan.
   */
  constructor(posicion: Coordenadas) {
    this.objeto = crearModeloBotas();
    this.yBase = posicion.y + CONFIG.objetos.botas.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
  }

  /** true mientras la vista está colocada en la escena. */
  get disponible(): boolean {
    return !this.retirado;
  }

  /** Posición actual del centro visual de las botas. */
  get posicion(): Coordenadas {
    const { x, y, z } = this.objeto.position;
    return { x, y, z };
  }

  /**
   * Coloca (o vuelve a colocar) las botas en un contenedor de la escena
   * y en la posición indicada. Se usa al crear la vista y al comenzar
   * una nueva partida con una ubicación recién sorteada.
   */
  colocarEn(contenedor: THREE.Object3D, posicion: Coordenadas): void {
    this.yBase = posicion.y + CONFIG.objetos.botas.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
    this.objeto.rotation.y = 0;
    this.tiempo = 0;
    this.objeto.visible = true;
    this.retirado = false;
    contenedor.add(this.objeto);
  }

  /**
   * Retira las botas de la escena al ser recogidas: dejan de estar
   * emparentadas y ocultas. Es idempotente.
   */
  retirar(): void {
    this.objeto.removeFromParent();
    this.objeto.visible = false;
    this.retirado = true;
  }

  /**
   * Animación de presentación (giro y balanceo suave). Una vez por
   * fotograma; no hace nada si las botas ya fueron retiradas.
   *
   * @param dt Segundos transcurridos desde el fotograma anterior.
   */
  actualizar(dt: number): void {
    if (this.retirado || !(dt > 0)) {
      return;
    }
    const config = CONFIG.objetos.botas;
    this.tiempo += dt;
    this.objeto.rotation.y += config.velocidadGiro * dt;
    this.objeto.position.y =
      this.yBase + Math.sin(this.tiempo * config.frecuenciaBalanceo) * config.amplitudBalanceo;
  }
}
