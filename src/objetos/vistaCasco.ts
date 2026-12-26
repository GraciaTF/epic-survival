import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';

/*
 * Representación visual del casco de Epic Survival (Three.js).
 *
 * Es un casco de seguridad naranja/amarillo con ala, franja reflectante
 * y cresta, que flota ligeramente sobre el terreno, gira despacio y se
 * balancea en vertical para que se distinga con facilidad en la selva.
 * La geometría y los materiales se crean una sola vez por instancia; el
 * objeto no conoce las reglas ni el HUD.
 *
 * `VistaCasco` acompaña a la lógica pura `Casco`
 * (src/objetos/casco.ts): main.ts crea UNA vista en la ubicación
 * sorteada y llama a `retirar()` cuando la lógica detecta la recogida.
 * Al retirarlo desaparece de la escena (`removeFromParent`) y deja de
 * dibujarse. `colocarEn` permite reutilizar la vista en una nueva
 * partida con la nueva ubicación sorteada.
 */

/** Crea el modelo 3D del casco (cúpula, ala, franja y cresta). */
export function crearModeloCasco(): THREE.Group {
  const config = CONFIG.objetos.casco;
  const grupo = new THREE.Group();
  grupo.name = 'casco';

  const materialCasco = new THREE.MeshStandardMaterial({
    color: 0xf2b134,
    roughness: 0.4,
    metalness: 0.08,
    emissive: 0x4a3208,
    emissiveIntensity: 0.35,
  });
  const materialAla = new THREE.MeshStandardMaterial({
    color: 0xd98a1f,
    roughness: 0.5,
    metalness: 0.08,
    emissive: 0x3d2404,
    emissiveIntensity: 0.3,
  });
  const materialFranja = new THREE.MeshStandardMaterial({
    color: 0xfaf5e6,
    roughness: 0.35,
    metalness: 0.1,
    emissive: 0x3a382e,
    emissiveIntensity: 0.3,
  });

  const radio = config.radioVisual;

  // Cúpula semiesférica con la base en y = 0.
  const cupula = new THREE.Mesh(
    new THREE.SphereGeometry(radio, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    materialCasco,
  );
  cupula.name = 'casco-cupula';
  cupula.castShadow = true;
  grupo.add(cupula);

  // Ala horizontal alrededor de la base.
  const ala = new THREE.Mesh(
    new THREE.TorusGeometry(radio * 1.08, config.grosorAlaVisual, 10, 28),
    materialAla,
  );
  ala.name = 'casco-ala';
  ala.rotation.x = Math.PI / 2;
  ala.position.y = 0.015;
  ala.castShadow = true;
  grupo.add(ala);

  // Franja reflectante alrededor de la cúpula.
  const franja = new THREE.Mesh(
    new THREE.TorusGeometry(radio * 0.99, radio * 0.05, 8, 28),
    materialFranja,
  );
  franja.name = 'casco-franja';
  franja.rotation.x = Math.PI / 2;
  franja.position.y = radio * 0.18;
  grupo.add(franja);

  // Cresta superior en sentido longitudinal.
  const cresta = new THREE.Mesh(
    new THREE.BoxGeometry(radio * 0.22, radio * 0.1, radio * 1.15),
    materialAla,
  );
  cresta.name = 'casco-cresta';
  cresta.position.y = radio * 0.93;
  cresta.castShadow = true;
  grupo.add(cresta);

  return grupo;
}

/** Vista animada del casco en la escena. */
export class VistaCasco {
  /** Raíz del modelo: hay que añadirla a la escena. */
  readonly objeto: THREE.Group;
  private yBase: number;
  private tiempo = 0;
  private retirado = false;

  /**
   * @param posicion Posición de los pies del terreno donde se apoya.
   */
  constructor(posicion: Coordenadas) {
    this.objeto = crearModeloCasco();
    this.yBase = posicion.y + CONFIG.objetos.casco.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
  }

  /** true mientras la vista está colocada en la escena. */
  get disponible(): boolean {
    return !this.retirado;
  }

  /** Posición actual del centro visual del casco. */
  get posicion(): Coordenadas {
    const { x, y, z } = this.objeto.position;
    return { x, y, z };
  }

  /**
   * Coloca (o vuelve a colocar) el casco en un contenedor de la escena
   * y en la posición indicada. Se usa al crear la vista y al comenzar
   * una nueva partida con una ubicación recién sorteada.
   */
  colocarEn(contenedor: THREE.Object3D, posicion: Coordenadas): void {
    this.yBase = posicion.y + CONFIG.objetos.casco.alturaVisual;
    this.objeto.position.set(posicion.x, this.yBase, posicion.z);
    this.objeto.rotation.y = 0;
    this.tiempo = 0;
    this.objeto.visible = true;
    this.retirado = false;
    contenedor.add(this.objeto);
  }

  /**
   * Retira el casco de la escena al ser recogido: deja de estar
   * emparentado y oculto. Es idempotente.
   */
  retirar(): void {
    this.objeto.removeFromParent();
    this.objeto.visible = false;
    this.retirado = true;
  }

  /**
   * Animación de presentación (giro y balanceo suave). Una vez por
   * fotograma; no hace nada si el casco ya fue retirado.
   *
   * @param dt Segundos transcurridos desde el fotograma anterior.
   */
  actualizar(dt: number): void {
    if (this.retirado || !(dt > 0)) {
      return;
    }
    const config = CONFIG.objetos.casco;
    this.tiempo += dt;
    this.objeto.rotation.y += config.velocidadGiro * dt;
    this.objeto.position.y =
      this.yBase + Math.sin(this.tiempo * config.frecuenciaBalanceo) * config.amplitudBalanceo;
  }
}
