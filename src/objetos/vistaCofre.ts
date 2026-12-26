import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';

/*
 * Representación visual de los cofres de Epic Survival (Three.js).
 *
 * Todos los cofres comparten exactamente el mismo modelo cerrado: caja de
 * madera oscura con refuerzos metálicos y cerradura, sin ninguna pista
 * del objeto que guardan. El contenido solo se hace visible cuando la
 * lógica pura `Cofre` (src/objetos/cofre.ts) detecta el primer contacto.
 *
 * `VistaCofre` coordina la tapa animada y la vista del contenido. Las
 * vistas de los objetos (`VistaSalvavidas`, `VistaCasco`, `VistaBotas`)
 * comparten la interfaz `VistaContenidoCofre`, de modo que el cofre las
 * reutiliza sin duplicar su lógica. Al recoger el contenido, `retirar()`
 * saca de la escena tanto el cofre como el objeto.
 */

/** Interfaz común de las vistas de objetos que pueden guardarse en un cofre. */
export interface VistaContenidoCofre {
  /** Raíz del modelo del objeto, que se añade a la escena al colocarlo. */
  readonly objeto: THREE.Object3D;
  /** Coloca o recoloca la vista en un contenedor y una posición. */
  colocarEn(contenedor: THREE.Object3D, posicion: Coordenadas): void;
  /** Retira la vista de la escena. */
  retirar(): void;
  /** Actualiza la animación de presentación del objeto. */
  actualizar(dt: number): void;
}

/** Crea el modelo 3D de un cofre cerrado e idéntico para todos los contenidos. */
export function crearModeloCofre(): THREE.Group {
  const config = CONFIG.cofres;
  const grupo = new THREE.Group();
  grupo.name = 'cofre';

  const materialMadera = new THREE.MeshStandardMaterial({
    color: 0x6f4424,
    roughness: 0.7,
    metalness: 0.04,
    emissive: 0x1d1006,
    emissiveIntensity: 0.25,
  });
  const materialMaderaTapa = new THREE.MeshStandardMaterial({
    color: 0x7d4d29,
    roughness: 0.65,
    metalness: 0.04,
    emissive: 0x211207,
    emissiveIntensity: 0.25,
  });
  const materialMetal = new THREE.MeshStandardMaterial({
    color: 0x3b3f45,
    roughness: 0.45,
    metalness: 0.55,
    emissive: 0x111316,
    emissiveIntensity: 0.2,
  });
  const materialCerradura = new THREE.MeshStandardMaterial({
    color: 0xd9a43a,
    roughness: 0.35,
    metalness: 0.6,
    emissive: 0x4a3108,
    emissiveIntensity: 0.35,
  });

  // Caja principal apoyada en el suelo (base en y = 0).
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(config.ancho, config.alto, config.fondo),
    materialMadera,
  );
  base.name = 'cofre-base';
  base.position.y = config.alto / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  grupo.add(base);

  // Refuerzos metálicos verticales de la caja.
  const desplazamientoRefuerzo = config.ancho * 0.3;
  for (const [sufijo, x] of [
    ['izquierda', -desplazamientoRefuerzo],
    ['derecha', desplazamientoRefuerzo],
  ] as const) {
    const refuerzo = new THREE.Mesh(
      new THREE.BoxGeometry(
        config.anchoRefuerzo,
        config.alto + 0.015,
        config.fondo + 0.025,
      ),
      materialMetal,
    );
    refuerzo.name = `cofre-banda-${sufijo}`;
    refuerzo.position.set(x, config.alto / 2, 0);
    refuerzo.castShadow = true;
    grupo.add(refuerzo);
  }

  // Cerradura delantera, igual en todos los cofres.
  const cerradura = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.14, 0.045),
    materialCerradura,
  );
  cerradura.name = 'cofre-cerradura';
  cerradura.position.set(0, config.alto * 0.66, config.fondo / 2 + 0.022);
  cerradura.castShadow = true;
  grupo.add(cerradura);

  // Tapa articulada en el borde trasero superior de la caja.
  const tapa = new THREE.Group();
  tapa.name = 'cofre-tapa';
  tapa.position.set(0, config.alto, -config.fondo / 2);

  const maderaTapa = new THREE.Mesh(
    new THREE.BoxGeometry(config.ancho + 0.04, config.grosorTapa, config.fondo + 0.04),
    materialMaderaTapa,
  );
  maderaTapa.name = 'cofre-tapa-madera';
  maderaTapa.position.set(0, config.grosorTapa / 2, config.fondo / 2 + 0.02);
  maderaTapa.castShadow = true;
  tapa.add(maderaTapa);

  for (const [sufijo, x] of [
    ['izquierda', -desplazamientoRefuerzo],
    ['derecha', desplazamientoRefuerzo],
  ] as const) {
    const refuerzoTapa = new THREE.Mesh(
      new THREE.BoxGeometry(
        config.anchoRefuerzo,
        config.grosorTapa + 0.012,
        config.fondo + 0.065,
      ),
      materialMetal,
    );
    refuerzoTapa.name = `cofre-tapa-banda-${sufijo}`;
    refuerzoTapa.position.set(x, config.grosorTapa / 2, config.fondo / 2 + 0.02);
    refuerzoTapa.castShadow = true;
    tapa.add(refuerzoTapa);
  }

  grupo.add(tapa);
  return grupo;
}

/** Vista animada de un cofre y de su contenido oculto hasta abrirlo. */
export class VistaCofre {
  /** Raíz del cofre: hay que añadirla a la escena. */
  readonly objeto: THREE.Group;
  private readonly tapa: THREE.Group;
  private readonly contenido: VistaContenidoCofre | null;
  private abiertoActual = false;
  private retirado = false;
  private apertura = 0;

  /**
   * @param posicion Posición del terreno sobre el que se apoya el cofre.
   * @param contenido Vista del objeto que guarda (opcional para pruebas).
   */
  constructor(posicion: Coordenadas, contenido?: VistaContenidoCofre) {
    this.objeto = crearModeloCofre();
    const tapa = this.objeto.getObjectByName('cofre-tapa');
    if (!(tapa instanceof THREE.Group)) {
      throw new Error('El modelo del cofre no contiene la tapa articulada.');
    }
    this.tapa = tapa;
    this.contenido = contenido ?? null;
    this.objeto.position.set(posicion.x, posicion.y, posicion.z);
    if (this.contenido !== null) {
      this.contenido.objeto.visible = false;
    }
  }

  /** true mientras la vista del cofre sigue colocada en la escena. */
  get disponible(): boolean {
    return !this.retirado;
  }

  /** true desde que la lógica abre el cofre hasta que se retira. */
  get abierto(): boolean {
    return this.abiertoActual;
  }

  /** Progreso de apertura de la tapa, de 0 (cerrada) a 1 (abierta). */
  get progresoApertura(): number {
    return this.apertura;
  }

  /** Ángulo actual de la tapa en radianes (0 cerrada; negativo abierta). */
  get anguloTapa(): number {
    return this.tapa.rotation.x;
  }

  /** true solo cuando el contenido está revelado y visible. */
  get contenidoVisible(): boolean {
    return this.contenido !== null && this.contenido.objeto.visible;
  }

  /** Posición actual del cofre (base de apoyo en el terreno). */
  get posicion(): Coordenadas {
    const { x, y, z } = this.objeto.position;
    return { x, y, z };
  }

  /**
   * Coloca o recoloca el cofre en un contenedor: lo deja cerrado, con la
   * tapa bajada y el contenido oculto (aunque ya esté añadido y preparado
   * para revelarse al abrir).
   */
  colocarEn(contenedor: THREE.Object3D, posicion: Coordenadas): void {
    this.objeto.position.set(posicion.x, posicion.y, posicion.z);
    this.objeto.rotation.y = 0;
    this.objeto.visible = true;
    this.abiertoActual = false;
    this.retirado = false;
    this.apertura = 0;
    this.aplicarApertura();
    contenedor.add(this.objeto);

    if (this.contenido !== null) {
      this.contenido.colocarEn(contenedor, {
        x: posicion.x,
        y: posicion.y + CONFIG.cofres.alturaContenido,
        z: posicion.z,
      });
      this.contenido.objeto.visible = false;
    }
  }

  /**
   * Primer contacto: abre el cofre y revela su contenido. La tapa se
   * anima suavemente en `actualizar`; es idempotente.
   */
  abrir(): void {
    if (this.retirado || this.abiertoActual) {
      return;
    }
    this.abiertoActual = true;
    if (this.contenido !== null) {
      this.contenido.objeto.visible = true;
    }
  }

  /**
   * Segundo contacto: retira de la escena el cofre y su contenido. Es
   * idempotente.
   */
  retirar(): void {
    this.objeto.removeFromParent();
    this.objeto.visible = false;
    this.abiertoActual = false;
    this.retirado = true;
    this.apertura = 0;
    this.aplicarApertura();
    this.contenido?.retirar();
  }

  /**
   * Anima la apertura de la tapa y, una vez abierto, el contenido. Se
   * llama una vez por fotograma; no hace nada si el cofre fue retirado.
   */
  actualizar(dt: number): void {
    if (this.retirado || !(dt > 0)) {
      return;
    }
    const duracion = CONFIG.cofres.duracionApertura;
    const paso = dt / duracion;
    const objetivo = this.abiertoActual ? 1 : 0;
    if (this.apertura < objetivo) {
      this.apertura = Math.min(objetivo, this.apertura + paso);
    } else if (this.apertura > objetivo) {
      this.apertura = Math.max(objetivo, this.apertura - paso);
    }
    this.aplicarApertura();
    if (this.abiertoActual && this.contenido !== null) {
      this.contenido.actualizar(dt);
    }
  }

  /** Aplica una curva suave al ángulo de la tapa según el progreso. */
  private aplicarApertura(): void {
    const t = this.apertura;
    const suave = t * t * (3 - 2 * t);
    this.tapa.rotation.x = -suave * CONFIG.cofres.anguloApertura;
  }
}
