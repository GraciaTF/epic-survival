import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';

/*
 * Representación visual del salvavidas de Epic Survival (Three.js).
 *
 * Es un flotador blanco con cuatro bandas rojas que flota ligeramente
 * sobre el terreno, gira despacio y se balancea en vertical para que se
 * distinga con facilidad en la selva. La geometría y los materiales se
 * crean una sola vez por instancia; el objeto no conoce las reglas ni el
 * HUD.
 *
 * `VistaSalvavidas` acompaña a la lógica pura `Salvavidas`
 * (src/objetos/salvavidas.ts): main.ts crea UNA vista en la ubicación
 * sorteada y llama a `retirar()` cuando la lógica detecta la recogida.
 * Al retirarlo desaparece de la escena (`removeFromParent`) y deja de
 * dibujarse. `colocarEn` permite reutilizar la vista en una nueva
 * partida con la nueva ubicación sorteada.
 */

/** Crea el modelo 3D del salvavidas (flotador blanco con bandas rojas). */
export function crearModeloSalvavidas(): THREE.Group {
  const config = CONFIG.objetos.salvavidas;
  const grupo = new THREE.Group();
  grupo.name = 'salvavidas';

  const materialBlanco = new THREE.MeshStandardMaterial({
    color: 0xf7f3e8,
    roughness: 0.45,
    metalness: 0.05,
    emissive: 0x3a3528,
    emissiveIntensity: 0.35,
  });
  const materialRojo = new THREE.MeshStandardMaterial({
    color: 0xd93a2b,
    roughness: 0.5,
    metalness: 0.05,
    emissive: 0x5a100a,
    emissiveIntensity: 0.35,
  });

  // Flotador blanco tumbado en horizontal (eje Y vertical).
  const flotador = new THREE.Mesh(
    new THREE.TorusGeometry(config.radioVisual, config.grosorVisual, 12, 36),
    materialBlanco,
  );
  flotador.name = 'salvavidas-flotador';
  flotador.rotation.x = Math.PI / 2;
  flotador.castShadow = true;
  grupo.add(flotador);

  // Cuatro bandas rojas repartidas alrededor del flotador.
  const bandas = 4;
  const arco = (Math.PI * 2) / bandas / 2;
  for (let i = 0; i < bandas; i++) {
    const geometria = new THREE.TorusGeometry(
      config.radioVisual,
      config.grosorVisual * 1.06,
      12,
      8,
      arco,
    );
    geometria.rotateX(Math.PI / 2);
    geometria.rotateY((Math.PI * 2 * i) / bandas);
    const banda = new THREE.Mesh(geometria, materialRojo);
    banda.name = `salvavidas-banda-${i + 1}`;
    banda.castShadow = true;
    grupo.add(banda);
  }

  return grupo;
}

/** Vista animada del salvavidas en la escena. */
export class VistaSalvavidas {
  /** Raíz del modelo: hay que añadirla a la escena. */
  readonly objeto: THREE.Group;
  private yBase: number;
  private tiempo = 0;
  private retirado = false;

  /**
   * @param posicion Posición de los pies del terreno donde se apoya.
   */
  constructor(posicion: Coordenadas) {
    this.objeto = crearModeloSalvavidas();
    this.yBase = posicion.y + CONFIG.objetos.salvavidas.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
  }

  /** true mientras la vista está colocada en la escena. */
  get disponible(): boolean {
    return !this.retirado;
  }

  /** Posición actual del centro visual del flotador. */
  get posicion(): Coordenadas {
    const { x, y, z } = this.objeto.position;
    return { x, y, z };
  }

  /**
   * Coloca (o vuelve a colocar) el salvavidas en un contenedor de la
   * escena y en la posición indicada. Se usa al crear la vista y al
   * comenzar una nueva partida con una ubicación recién sorteada.
   */
  colocarEn(contenedor: THREE.Object3D, posicion: Coordenadas): void {
    this.yBase = posicion.y + CONFIG.objetos.salvavidas.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
    this.objeto.rotation.y = 0;
    this.tiempo = 0;
    this.objeto.visible = true;
    this.retirado = false;
    contenedor.add(this.objeto);
  }

  /**
   * Retira el salvavidas de la escena al ser recogido: deja de estar
   * emparentado y oculto. Es idempotente.
   */
  retirar(): void {
    this.objeto.removeFromParent();
    this.objeto.visible = false;
    this.retirado = true;
  }

  /**
   * Animación de presentación (giro y balanceo suave). Una vez por
   * fotograma; no hace nada si el salvavidas ya fue retirado.
   *
   * @param dt Segundos transcurridos desde el fotograma anterior.
   */
  actualizar(dt: number): void {
    if (this.retirado || !(dt > 0)) {
      return;
    }
    const config = CONFIG.objetos.salvavidas;
    this.tiempo += dt;
    this.objeto.rotation.y += config.velocidadGiro * dt;
    this.objeto.position.y =
      this.yBase + Math.sin(this.tiempo * config.frecuenciaBalanceo) * config.amplitudBalanceo;
  }
}
