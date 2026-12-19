import * as THREE from 'three';

/*
 * Cámara en tercera persona de Epic Survival (sesión 4): sustituye a
 * los controles orbitales, que se retiran porque el ratón pertenece al
 * juego (botón izquierdo mantenido = avanzar; movimiento horizontal =
 * girar al personaje, ver src/nucleo/entrada.ts).
 *
 * La cámara es FIJA respecto del personaje:
 *
 * - Siempre detrás de él (en la dirección opuesta a la que avanza),
 *   a una distancia y una altura constantes, mirándole a la altura de
 *   los ojos. No tiene inercia ni suavizado: es rígida por diseño, así
 *   el jugador siempre ve el mismo encuadre.
 * - No admite interacción: no hay órbita, pan ni zoom. La única forma
 *   de mover la cámara es que se mueva el personaje.
 * - Se sitúa en la fase de dibujo (una vez por fotograma) leyendo la
 *   posición y la orientación actuales; al ser rígida, el resultado es
 *   idéntico que actualizarla a paso fijo y así no cuesta nada en la
 *   lógica del juego.
 *
 * El cielo sigue funcionando porque es hija de la cámara (ver
 * src/mundo/escena.ts); la niebla y las sombras no dependen de ella.
 */

/** Distancia horizontal detrás del personaje, en metros. */
const DISTANCIA = 4.5;

/** Altura de la cámara sobre la base del personaje, en metros. */
const ALTURA = 2.2;

/** Altura (sobre la base) a la que se mira al personaje, en metros. */
const PUNTO_MIRA = 1.5;

/** Ajustes opcionales de `CamaraTerceraPersona`. */
export interface OpcionesCamara {
  /** Distancia detrás del personaje en metros (4,5). */
  readonly distancia?: number;
  /** Altura sobre la base del personaje en metros (2,2). */
  readonly altura?: number;
  /** Altura del punto mirado en metros (1,5). */
  readonly puntoMira?: number;
}

export class CamaraTerceraPersona {
  /** Cámara de la escena que se dirige. */
  private readonly camara: THREE.PerspectiveCamera;
  /** Personaje al que se sigue (raíz en la escena). */
  private readonly objetivo: THREE.Object3D;
  /** Distancia detrás del personaje, en metros. */
  private readonly distancia: number;
  /** Altura sobre la base del personaje, en metros. */
  private readonly altura: number;
  /** Altura del punto mirado, en metros. */
  private readonly puntoMira: number;
  /** Vector reutilizado como punto de mira (evita basura por fotograma). */
  private readonly mira = new THREE.Vector3();

  constructor(
    camara: THREE.PerspectiveCamera,
    objetivo: THREE.Object3D,
    opciones: OpcionesCamara = {},
  ) {
    this.camara = camara;
    this.objetivo = objetivo;
    this.distancia = opciones.distancia ?? DISTANCIA;
    this.altura = opciones.altura ?? ALTURA;
    this.puntoMira = opciones.puntoMira ?? PUNTO_MIRA;
    // Ya queda colocada antes de la primera imagen, por si el bucle
    // tardara en ejecutar su primera fase de dibujo.
    this.actualizar(0);
  }

  /**
   * Sita la cámara detrás del personaje y la orienta hacia él.
   * Llamar una vez por fotograma, antes de renderizar.
   *
   * @param _dt Segundos del fotograma. Reservado para un posible
   *            suavizado futuro; hoy la cámara es exactamente rígida.
   */
  actualizar(_dt: number): void {
    const yaw = this.objetivo.rotation.y;
    // El personaje avanza por su eje Z+ local, que en el mundo es
    // (sin yaw, 0, cos yaw); detrás es justo lo contrario.
    this.camara.position.set(
      this.objetivo.position.x - Math.sin(yaw) * this.distancia,
      this.objetivo.position.y + this.altura,
      this.objetivo.position.z - Math.cos(yaw) * this.distancia,
    );
    this.mira.set(
      this.objetivo.position.x,
      this.objetivo.position.y + this.puntoMira,
      this.objetivo.position.z,
    );
    this.camara.lookAt(this.mira);
  }
}
