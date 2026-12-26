import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Punto3D } from './tipos';

/*
 * Vista Three.js de la serpiente gigante de Epic Survival
 * (docs/diseno.md §3.5).
 *
 * - AVISO: una sombra oscura y pulsante aparece en el punto fijado (los
 *   pies del objetivo) para avisar del ataque. La serpiente aún no se ve.
 * - IMPACTO: la sombra se desvanece y una serpiente procedural low-poly
 *   emerge del punto, arquea el cuerpo y lanza la cabeza hacia delante
 *   con la mandíbula abierta; después se retira y se oculta. La sombra
 *   y el ataque son puramente visuales: el daño lo decide la lógica pura
 *   (como máximo una víctima dentro del radio).
 * - REINICIO / CANCELACIÓN: oculta sombra y serpiente.
 *
 * La serpiente se construye con esferas de pocos segmentos y materiales
 * `flatShading`; cada fotograma se recolocan los segmentos sobre una
 * curva Bézier vertical, sin crear geometrías nuevas.
 */

/** Opciones de creación de la vista de la serpiente. */
export interface OpcionesVistaSerpiente {
  /** Contenedor de la escena donde se añaden sombra y serpiente. */
  readonly contenedor: THREE.Object3D;
}

interface PuntoXY {
  readonly x: number;
  readonly y: number;
}

const NUM_SEGMENTOS_CUERPO = 14;

/** Interpolación suave de Hermite en [0, 1] con extremos recortados. */
function suavizar(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Punto de una curva Bézier cúbica en el plano XY. */
function puntoBezier(
  p0: PuntoXY,
  p1: PuntoXY,
  p2: PuntoXY,
  p3: PuntoXY,
  t: number,
): PuntoXY {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/** Derivada (tangente) de la Bézier cúbica en t. */
function tangenteBezier(
  p0: PuntoXY,
  p1: PuntoXY,
  p2: PuntoXY,
  p3: PuntoXY,
  t: number,
): PuntoXY {
  const u = 1 - t;
  const a = 3 * u * u;
  const b = 6 * u * t;
  const c = 3 * t * t;
  return {
    x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
  };
}

export class VistaSerpiente {
  private readonly materialSombra: THREE.MeshBasicMaterial;
  private readonly sombra: THREE.Mesh;
  private readonly serpiente: THREE.Group;
  private readonly segmentos: THREE.Mesh[] = [];
  private readonly cabeza: THREE.Group;
  private readonly mandibula: THREE.Group;

  private puntoSombra: Punto3D | null = null;
  private avisando = false;
  private atacando = false;
  private tiempoSombra = 0;
  private duracionAviso = 0;
  private tiempoAviso = 0;
  private progresoAtaqueActual = 0;
  private opacidadSombraActual = 0;

  constructor(opciones: OpcionesVistaSerpiente) {
    const config = CONFIG.peligros.serpiente;

    // --- Sombra del punto de aparición/ataque ---
    this.materialSombra = new THREE.MeshBasicMaterial({
      color: 0x050806,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sombra = new THREE.Mesh(
      new THREE.CircleGeometry(config.radioSombra, 28),
      this.materialSombra,
    );
    this.sombra.name = 'serpiente-sombra';
    this.sombra.rotation.x = -Math.PI / 2;
    this.sombra.renderOrder = 3;
    this.sombra.visible = false;
    opciones.contenedor.add(this.sombra);

    // --- Serpiente procedural low-poly ---
    this.serpiente = new THREE.Group();
    this.serpiente.name = 'serpiente-gigante';
    this.serpiente.visible = false;
    this.serpiente.rotation.y = 0.55;

    const geometriaEsfera = new THREE.SphereGeometry(1, 8, 6);
    const materialCuerpo = new THREE.MeshStandardMaterial({
      color: 0x2f7d3a,
      roughness: 0.55,
      metalness: 0.04,
      flatShading: true,
      emissive: 0x0c2410,
      emissiveIntensity: 0.35,
    });
    const materialManchas = new THREE.MeshStandardMaterial({
      color: 0x1d5a2a,
      roughness: 0.6,
      metalness: 0.04,
      flatShading: true,
      emissive: 0x081a0b,
      emissiveIntensity: 0.35,
    });
    const materialVientre = new THREE.MeshStandardMaterial({
      color: 0xc9b56b,
      roughness: 0.65,
      metalness: 0.02,
      flatShading: true,
      emissive: 0x3a3218,
      emissiveIntensity: 0.25,
    });
    const materialOjos = new THREE.MeshStandardMaterial({
      color: 0xffe066,
      roughness: 0.3,
      metalness: 0.1,
      flatShading: true,
      emissive: 0x6b4b00,
      emissiveIntensity: 0.7,
    });
    const materialBoca = new THREE.MeshStandardMaterial({
      color: 0x7a1d24,
      roughness: 0.6,
      metalness: 0.02,
      flatShading: true,
      emissive: 0x2a070a,
      emissiveIntensity: 0.3,
    });
    const materialColmillo = new THREE.MeshStandardMaterial({
      color: 0xf5f2e4,
      roughness: 0.4,
      metalness: 0.05,
      flatShading: true,
    });

    for (let i = 0; i < NUM_SEGMENTOS_CUERPO; i++) {
      const segmento = new THREE.Mesh(
        geometriaEsfera,
        i % 3 === 2 ? materialManchas : materialCuerpo,
      );
      segmento.name = `serpiente-segmento-${i + 1}`;
      segmento.castShadow = true;
      this.serpiente.add(segmento);
      this.segmentos.push(segmento);
    }

    // Cabeza con mandíbula, ojos y colmillos (orientación local +X).
    const radio = config.radioCuerpo;
    this.cabeza = new THREE.Group();
    this.cabeza.name = 'serpiente-cabeza';
    this.serpiente.add(this.cabeza);

    const craneo = new THREE.Mesh(geometriaEsfera, materialCuerpo);
    craneo.name = 'serpiente-craneo';
    craneo.scale.set(radio * 1.3, radio * 0.92, radio * 0.98);
    craneo.position.set(radio * 0.45, 0, 0);
    craneo.castShadow = true;
    this.cabeza.add(craneo);

    const hocico = new THREE.Mesh(geometriaEsfera, materialManchas);
    hocico.name = 'serpiente-hocico';
    hocico.scale.set(radio * 0.78, radio * 0.62, radio * 0.78);
    hocico.position.set(radio * 1.15, radio * 0.05, 0);
    hocico.castShadow = true;
    this.cabeza.add(hocico);

    for (const [sufijo, lado] of [
      ['izquierdo', -1],
      ['derecho', 1],
    ] as const) {
      const ojo = new THREE.Mesh(geometriaEsfera, materialOjos);
      ojo.name = `serpiente-ojo-${sufijo}`;
      ojo.scale.setScalar(radio * 0.16);
      ojo.position.set(radio * 0.92, radio * 0.36, lado * radio * 0.72);
      this.cabeza.add(ojo);

      const colmillo = new THREE.Mesh(
        new THREE.ConeGeometry(radio * 0.13, radio * 0.48, 5),
        materialColmillo,
      );
      colmillo.name = `serpiente-colmillo-${sufijo}`;
      colmillo.position.set(radio * 1.38, -radio * 0.34, lado * radio * 0.34);
      colmillo.rotation.z = Math.PI;
      this.cabeza.add(colmillo);
    }

    this.mandibula = new THREE.Group();
    this.mandibula.name = 'serpiente-mandibula';
    this.mandibula.position.set(radio * 0.75, -radio * 0.18, 0);
    const mandibulaMalla = new THREE.Mesh(geometriaEsfera, materialVientre);
    mandibulaMalla.name = 'serpiente-mandibula-malla';
    mandibulaMalla.scale.set(radio * 0.9, radio * 0.35, radio * 0.76);
    mandibulaMalla.position.set(radio * 0.55, -radio * 0.08, 0);
    mandibulaMalla.castShadow = true;
    this.mandibula.add(mandibulaMalla);

    const paladar = new THREE.Mesh(geometriaEsfera, materialBoca);
    paladar.name = 'serpiente-paladar';
    paladar.scale.set(radio * 0.68, radio * 0.18, radio * 0.56);
    paladar.position.set(radio * 0.7, radio * 0.14, 0);
    this.mandibula.add(paladar);
    this.cabeza.add(this.mandibula);

    opciones.contenedor.add(this.serpiente);
  }

  /** true mientras la sombra está visible (aviso o inicio del ataque). */
  get sombraVisible(): boolean {
    return this.sombra.visible;
  }

  /** true mientras la serpiente es visible (ataque en curso). */
  get serpienteVisible(): boolean {
    return this.serpiente.visible;
  }

  /** Opacidad actual de la sombra (0..~0,65). */
  get opacidadSombra(): number {
    return this.opacidadSombraActual;
  }

  /** Progreso del ataque visual (0..1). */
  get progresoAtaque(): number {
    return this.progresoAtaqueActual;
  }

  /** Punto de la sombra actual, o null. */
  get sombraPunto(): Punto3D | null {
    return this.puntoSombra;
  }

  /** Objeto Three.js de la sombra (para pruebas). */
  get objetoSombra(): THREE.Mesh {
    return this.sombra;
  }

  /** Objeto Three.js de la serpiente (para pruebas). */
  get objetoSerpiente(): THREE.Group {
    return this.serpiente;
  }

  /**
   * Aviso previo: coloca la sombra pulsante en `sombra` durante
   * `duracion` s. Si no hay punto (sin participantes activos), no
   * muestra nada.
   */
  iniciarAviso(duracion: number, sombra: Punto3D | null): void {
    this.detenerAtaqueVisual();
    this.duracionAviso = Number.isFinite(duracion) && duracion > 0 ? duracion : 0;
    this.tiempoAviso = 0;
    this.tiempoSombra = 0;
    this.avisando = false;
    this.puntoSombra = sombra === null ? null : { x: sombra.x, y: sombra.y, z: sombra.z };
    if (this.puntoSombra === null) {
      this.ocultarSombra();
      return;
    }
    this.avisando = true;
    this.colocarSombra(this.puntoSombra);
    this.sombra.visible = true;
    this.actualizarSombraAviso();
  }

  /**
   * Impacto: la sombra se desvanece y la serpiente emerge y ataca en el
   * punto indicado (normalmente el mismo del aviso).
   */
  impacto(sombra: Punto3D | null): void {
    this.avisando = false;
    this.tiempoAviso = 0;
    if (sombra === null) {
      this.ocultarSombra();
      this.detenerAtaqueVisual();
      return;
    }
    this.puntoSombra = { x: sombra.x, y: sombra.y, z: sombra.z };
    this.atacando = true;
    this.progresoAtaqueActual = 0;
    this.colocarSombra(this.puntoSombra);
    this.sombra.visible = true;
    this.materialSombra.opacity = 0.55;
    this.opacidadSombraActual = 0.55;
    this.serpiente.position.set(sombra.x, sombra.y, sombra.z);
    this.aplicarPostura(0);
  }

  /** Detiene aviso y ataque y oculta sombra y serpiente. */
  detenerAviso(): void {
    this.avisando = false;
    this.tiempoAviso = 0;
    this.duracionAviso = 0;
    this.ocultarSombra();
    this.detenerAtaqueVisual();
  }

  /** Restablece la vista para una partida nueva. */
  reiniciar(): void {
    this.puntoSombra = null;
    this.detenerAviso();
  }

  /** Avanza la pulsación de la sombra o la animación del ataque. */
  actualizar(dt: number): void {
    if (!(dt > 0)) {
      return;
    }

    if (this.avisando && this.puntoSombra !== null) {
      this.tiempoAviso += dt;
      this.tiempoSombra += dt;
      this.actualizarSombraAviso();
    }

    if (this.atacando) {
      const duracion = Math.max(0.001, CONFIG.peligros.serpiente.duracionAparicion);
      this.progresoAtaqueActual = Math.min(1, this.progresoAtaqueActual + dt / duracion);
      const p = this.progresoAtaqueActual;

      // La sombra se desvanece en el primer tramo del ataque.
      if (p < 0.22) {
        const opacidad = 0.55 * (1 - suavizar(p / 0.22));
        this.materialSombra.opacity = opacidad;
        this.opacidadSombraActual = opacidad;
        this.sombra.visible = opacidad > 0.01;
      } else {
        this.ocultarSombra();
      }

      this.aplicarPostura(p);

      if (p >= 1) {
        this.detenerAtaqueVisual();
      }
    }
  }

  private colocarSombra(punto: Punto3D): void {
    const config = CONFIG.peligros.serpiente;
    this.sombra.position.set(punto.x, punto.y + config.alturaSombra, punto.z);
  }

  private actualizarSombraAviso(): void {
    const avance =
      this.duracionAviso > 0
        ? Math.min(1, this.tiempoAviso / this.duracionAviso)
        : 1;
    const pulso = 0.5 + 0.5 * Math.sin(this.tiempoSombra * (5.5 + 1.5 * avance));
    const opacidad = 0.38 + 0.2 * pulso + 0.06 * avance;
    this.materialSombra.opacity = opacidad;
    this.opacidadSombraActual = opacidad;
    const escala = 0.94 + 0.1 * pulso;
    this.sombra.scale.set(escala, escala, 1);
  }

  private ocultarSombra(): void {
    this.materialSombra.opacity = 0;
    this.opacidadSombraActual = 0;
    this.sombra.visible = false;
    this.sombra.scale.set(1, 1, 1);
  }

  private detenerAtaqueVisual(): void {
    this.atacando = false;
    this.progresoAtaqueActual = 0;
    this.serpiente.visible = false;
  }

  /**
   * Coloca los segmentos y la cabeza de la serpiente para el progreso
   * de ataque `progreso` (0 = emerge, 1 = oculta).
   */
  private aplicarPostura(progreso: number): void {
    const config = CONFIG.peligros.serpiente;
    const subida = suavizar(progreso / 0.38);
    const retirada = suavizar((progreso - 0.72) / 0.28);
    const envolvente = subida * (1 - retirada);
    const longitud = config.longitud;
    const altura = config.alturaMaxima;
    const radio = config.radioCuerpo;

    // Curva de la serpiente en el plano local X/Y: sale del suelo por la
    // sombra, se arquea hacia arriba y lanza la cabeza hacia delante y
    // abajo, cerca del punto de ataque.
    const p0: PuntoXY = { x: 0, y: -0.5 };
    const p1: PuntoXY = { x: 0.05 * longitud, y: 0.85 * altura };
    const p2: PuntoXY = { x: 0.05 * longitud, y: 1.22 * altura };
    const p3: PuntoXY = { x: 0.29 * longitud, y: 0.07 * altura };

    const factorX = 0.3 + 0.7 * envolvente;
    const factorRadio = 0.18 + 0.82 * envolvente;
    const desplazamientoY = -(1 - envolvente) * 0.9;

    const posicionEn = (t: number): { x: number; y: number; angulo: number } => {
      const punto = puntoBezier(p0, p1, p2, p3, t);
      const tangente = tangenteBezier(p0, p1, p2, p3, t);
      const x = punto.x * factorX;
      const y = punto.y * envolvente + desplazamientoY;
      const dx = tangente.x * factorX;
      const dy = tangente.y * envolvente;
      const angulo = Math.atan2(dy, dx);
      return { x, y, angulo };
    };

    const total = NUM_SEGMENTOS_CUERPO;
    for (let i = 0; i < total; i++) {
      const segmento = this.segmentos[i];
      if (segmento === undefined) {
        continue;
      }
      const u = (i + 1) / (total + 1);
      const pos = posicionEn(u);
      // Perfil de grosor: cola fina que engorda hacia el cuello.
      const perfil = 0.28 + 0.72 * Math.sin(Math.PI * u * 0.65);
      const r = radio * perfil * factorRadio;
      segmento.position.set(pos.x, pos.y, 0);
      segmento.rotation.z = pos.angulo;
      segmento.scale.set(r * 1.35, r, r * 1.04);
    }

    const cabezaPos = posicionEn(1);
    this.cabeza.position.set(cabezaPos.x, cabezaPos.y, 0);
    this.cabeza.rotation.z = cabezaPos.angulo;
    const escalaCabeza = 0.45 + 0.55 * envolvente;
    this.cabeza.scale.setScalar(escalaCabeza);

    // La mandíbula se abre al llegar al punto álgido del ataque.
    const apertura =
      suavizar((progreso - 0.45) / 0.2) * (1 - suavizar((progreso - 0.82) / 0.18));
    this.mandibula.rotation.z = -0.62 * apertura;

    this.serpiente.visible = envolvente > 0.015;
  }
}
