import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Cielo de Epic Survival (paso 5, sesión 2).
 *
 * Tres piezas, todas ajustables desde CONFIG_CIELO:
 *
 * - Cúpula: esfera de radio 3000 vista por su cara interior (BackSide)
 *   con un shader propio y SIN luces, de modo que no interfiere con la
 *   iluminación ni con las sombras existentes. Se añade como hija de la
 *   cámara, para que el cielo rodee siempre la vista —también cuando la
 *   cámara se aleja con los controles orbitales (maxDistance es
 *   infinito)— y para que su superficie (3000) quede siempre dentro del
 *   plano lejano de la cámara (4000).
 *
 *   El degradado se calcula con la dirección MUNDANA de cada vértice
 *   (mat3(modelMatrix) * position), no con la posición de la cámara:
 *   el cenit azul intenso queda arriba y el horizonte aclarado abajo
 *   gire como gire la cámara, y el resultado es el mismo esté donde
 *   esté la cámara.
 *
 * - Niebla lineal (near 150, far 3500) con el mismo color que el
 *   horizonte de la cúpula: integra los elementos lejanos con el cielo
 *   sin restar claridad al escenario (0 % hasta 150 m; ~12 % en el
 *   borde opuesto de la isla, a unos 550 m de la cámara inicial).
 *
 * - 30 nubes en UN ÚNICO THREE.InstancedMesh: una sola geometría
 *   (cinco icosaedros fusionados) y un solo material => exactamente
 *   una llamada de dibujo para las 30 instancias. La distribución sale
 *   de un PRNG con semilla fija: reproducible entre partidas y pruebas.
 */

// =====================================================================
// 1. CONFIGURACIÓN
// =====================================================================

/** Ajustes del cielo: colores, cúpula, niebla y nubes. */
export const CONFIG_CIELO = {
  /** Azul intenso del cenit (parte superior de la cúpula). */
  colorCenit: 0x3a78c8,
  /** Azul muy claro del horizonte. La niebla usa exactamente este color. */
  colorHorizonte: 0xd6e6f2,
  /** Cúpula: radio en metros y segmentos de la esfera. */
  cupula: {
    radio: 3000,
    segmentosAncho: 32,
    segmentosAlto: 16,
  },
  /** Niebla lineal: empieza a notarse a 150 m y satura a 3500 m. */
  niebla: {
    near: 150,
    far: 3500,
  },
  /** Nubes instanciadas. */
  nubes: {
    /** Número total de nubes (requisito: exactamente 30). */
    cantidad: 30,
    /** Semilla del PRNG: misma distribución en cada partida. */
    semilla: 20261212,
    /** Nubes bajas en el sector que mira la cámara al arrancar. */
    bajasIniciales: 5,
    /** De las restantes, cuántas quedan sobre la isla (el resto, alrededor). */
    sobreIsla: 6,
    /** Tamaño de las nubes normales (los bultos miden 4,3 × 2,2 unidades). */
    escalaMin: 14,
    escalaMax: 30,
    /** Tamaño de las nubes bajas: algo mayores para que se vean bien. */
    escalaBajaMin: 24,
    escalaBajaMax: 34,
    /** Altitud de las nubes normales (los árboles llegan a 15,6 m). */
    altitudMin: 130,
    altitudMax: 400,
    /** Base (borde inferior) de las nubes bajas, en metros sobre el agua. */
    baseBajaMin: 30,
    baseBajaMax: 42,
    /** Distancia de las nubes bajas desde la posición inicial de la cámara. */
    distanciaBajaMin: 260,
    distanciaBajaMax: 480,
    /** Azimut de las nubes bajas: grados a izquierda y derecha del eje inicial. */
    desviacionBajaGrados: 35,
    /** Color base de las nubes (la iluminación existente las modela). */
    color: 0xe8edf2,
  },
} as const;

// =====================================================================
// 2. UTILIDADES
// =====================================================================

/**
 * Generador pseudoaleatorio mulberry32: determinista con su semilla,
 * de modo que las nubes salen idénticas en cada partida y cada prueba.
 */
function prng(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =====================================================================
// 3. CÚPULA
// =====================================================================

/**
 * Crea la cúpula del cielo: una esfera grande vista por dentro, con un
 * degradado entre el color del horizonte y el del cenit según la
 * dirección mundial de cada vértice.
 *
 * No usa luces ni escribe en el búfer de profundidad: solo pinta el
 * fondo, por lo que no puede tapar el escenario ni cambiar sombras.
 */
function crearCupula(): THREE.Mesh {
  const { radio, segmentosAncho, segmentosAlto } = CONFIG_CIELO.cupula;

  const geometria = new THREE.SphereGeometry(radio, segmentosAncho, segmentosAlto);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      colorCenit: { value: new THREE.Color(CONFIG_CIELO.colorCenit) },
      colorHorizonte: { value: new THREE.Color(CONFIG_CIELO.colorHorizonte) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDireccionMundo;

      void main() {
        // Dirección del fragmento en el espacio mundo: el degradado
        // depende solo de la orientación, nunca de la posición ni del
        // desplazamiento de la cámara.
        vDireccionMundo = normalize(mat3(modelMatrix) * position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 colorCenit;
      uniform vec3 colorHorizonte;
      varying vec3 vDireccionMundo;

      void main() {
        // 0 en el horizonte (y = 0) hasta 1 en el cenit (y >= 0,55);
        // por debajo del horizonte se queda en el color claro.
        float altura = smoothstep(0.0, 0.55, vDireccionMundo.y);
        vec3 color = mix(colorHorizonte, colorCenit, altura);
        gl_FragColor = vec4(color, 1.0);
        // Convierte al espacio de salida: sin esto el degradado no
        // coincidiría con el resto de la escena (three 0.187).
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const cupula = new THREE.Mesh(geometria, material);
  cupula.name = 'cielo-cupula';
  // Va siempre centrada en la cámara: no tiene sentido recortarla.
  cupula.frustumCulled = false;
  return cupula;
}

// =====================================================================
// 4. NUBES
// =====================================================================

/**
 * Geometría común de todas las nubes: cinco icosaedros fusionados en
 * un solo bulto reconocible (bajo y ancho, con costras arriba).
 *
 * El resultado no está indexado y todos los fragmentos llevan las mismas
 * atributos, así que mergeGeometries puede unirlos sin errores.
 */
function crearGeometriaNube(): THREE.BufferGeometry {
  // Bultos: posición y escala en unidades de nube (1 unidad ≈ 1 m de
  // nube antes de aplicar la escala de la instancia).
  const bultos: ReadonlyArray<{
    x: number; y: number; z: number;
    sx: number; sy: number; sz: number;
  }> = [
    { x: 0, y: 0, z: 0, sx: 1.5, sy: 1.0, sz: 1.3 },      // centro
    { x: -1.2, y: 0.05, z: 0.15, sx: 0.95, sy: 0.7, sz: 0.9 },  // izquierda
    { x: 1.15, y: 0, z: -0.1, sx: 1.0, sy: 0.72, sz: 0.95 },    // derecha
    { x: -0.5, y: 0.6, z: 0.25, sx: 0.85, sy: 0.62, sz: 0.8 },  // arriba-izq.
    { x: 0.55, y: 0.5, z: -0.25, sx: 0.8, sy: 0.55, sz: 0.75 }, // arriba-dcha.
  ];

  const fragmentos: THREE.BufferGeometry[] = [];
  for (const b of bultos) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    geo.scale(b.sx, b.sy, b.sz);
    geo.translate(b.x, b.y, b.z);
    fragmentos.push(geo);
  }

  const fusion = mergeGeometries(fragmentos, false);
  if (fusion === null) {
    throw new Error('No se pudieron fusionar los fragmentos de la nube.');
  }
  return fusion;
}

/**
 * Crea las nubes del cielo como UN único THREE.InstancedMesh.
 *
 * Geometría y material son comunes a las 30 instancias => el renderer
 * emite exactamente una llamada de dibujo. Cada nube recibe posición,
 * escala y orientación distintas, calculadas con el PRNG de la semilla.
 *
 * Distribución:
 *   - las `bajasIniciales` primeras: bajas y en el sector que mira la
 *     cámara al arrancar, más allá de la orilla (sobre el agua), para
 *     que asomen en la franja de cielo de la vista inicial sin poder
 *     tapar árboles ni elementos de la isla;
 *   - las `sobreIsla` siguientes: sobre la isla;
 *   - el resto: alrededor, sobre el agua y el horizonte.
 */
function crearNubes(camera: THREE.PerspectiveCamera): THREE.InstancedMesh {
  const cfg = CONFIG_CIELO.nubes;

  const material = new THREE.MeshLambertMaterial({
    color: cfg.color,
    flatShading: true,
    // Luz propia suave: los bajos de las nubes solo reciben la luz
    // ambiental (0,45) y quedarían gris oscuro (~97 de luminancia).
    // Este relleno sube los tonos sombríos a ~156 sin tocar las luces
    // existentes (es una propiedad del material, no una luz más).
    emissive: 0x808489,
  });
  const nubes = new THREE.InstancedMesh(crearGeometriaNube(), material, cfg.cantidad);
  nubes.name = 'cielo-nubes';
  // Las nubes no proyectan ni reciben sombras: no cambia el sistema
  // actual de sombras ni el mapa de sombras de la luz principal.
  nubes.castShadow = false;
  nubes.receiveShadow = false;

  const azar = prng(cfg.semilla);
  const auxiliar = new THREE.Object3D();
  const arriba = new THREE.Vector3(0, 1, 0);
  // Hacia donde mira la cámara al arrancar (apunta al origen).
  const adelante = new THREE.Vector3(-camera.position.x, 0, -camera.position.z).normalize();
  const posicion = new THREE.Vector3();
  const grados = Math.PI / 180;

  for (let i = 0; i < cfg.cantidad; i++) {
    let escala: number;
    // La geometría llega hasta -1,0 en Y (bulto central), así que la
    // base de la nube queda en altitud - escala * factorY.
    const factorY = 0.8 + azar() * 0.35;

    if (i < cfg.bajasIniciales) {
      // Nube baja en el sector inicial: su base cae por debajo de la
      // altura de la cámara (55 m) y asoma en la franja de cielo.
      escala = cfg.escalaBajaMin + azar() * (cfg.escalaBajaMax - cfg.escalaBajaMin);
      const base = cfg.baseBajaMin + azar() * (cfg.baseBajaMax - cfg.baseBajaMin);
      const desviacion = (azar() * 2 - 1) * cfg.desviacionBajaGrados * grados;
      const distancia =
        cfg.distanciaBajaMin + azar() * (cfg.distanciaBajaMax - cfg.distanciaBajaMin);
      const direccion = adelante.clone().applyAxisAngle(arriba, desviacion);
      posicion.set(
        camera.position.x + direccion.x * distancia,
        base + escala * factorY,
        camera.position.z + direccion.z * distancia,
      );
    } else {
      escala = cfg.escalaMin + azar() * (cfg.escalaMax - cfg.escalaMin);
      const angulo = azar() * Math.PI * 2;
      const sobreIsla = i < cfg.bajasIniciales + cfg.sobreIsla;
      const radio = sobreIsla ? 25 + azar() * 55 : 120 + azar() * 780;
      const altitud = cfg.altitudMin + azar() * (cfg.altitudMax - cfg.altitudMin);
      posicion.set(Math.cos(angulo) * radio, altitud, Math.sin(angulo) * radio);
    }

    // Orientación distinta en cada nube: giro completo en Y y un
    // balanceo leve en X y Z para que no parezcan copias.
    auxiliar.position.copy(posicion);
    auxiliar.rotation.set(
      (azar() - 0.5) * 0.24,
      azar() * Math.PI * 2,
      (azar() - 0.5) * 0.24,
    );
    auxiliar.scale.set(escala, escala * factorY, escala);
    auxiliar.updateMatrix();
    nubes.setMatrixAt(i, auxiliar.matrix);
  }

  nubes.instanceMatrix.needsUpdate = true;
  // Imprescindible: sin esto el culling por frustum puede descartar la
  // malla entera porque la esfera envolvente seguiría en el origen.
  nubes.computeBoundingSphere();
  return nubes;
}

// =====================================================================
// 5. ENTRADA PRINCIPAL
// =====================================================================

/**
 * Añade el cielo a la escena: niebla, cúpula (como hija de la cámara)
 * y las 30 nubes instanciadas.
 *
 * Solo toca `scene.fog` y añade dos objetos; no modifica luces,
 * sombras, materiales existentes ni el escenario.
 */
export function añadirCielo(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
  // Niebla lineal con el color exacto del horizonte de la cúpula.
  scene.fog = new THREE.Fog(CONFIG_CIELO.colorHorizonte, CONFIG_CIELO.niebla.near, CONFIG_CIELO.niebla.far);

  // La cúpula viaja con la cámara: el cielo siempre la rodea.
  camera.add(crearCupula());

  // Las nubes quedan en el mundo: no se mueven con la cámara.
  scene.add(crearNubes(camera));
}
