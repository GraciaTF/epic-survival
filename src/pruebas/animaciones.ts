import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clone as clonarConEsqueleto } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { CLIPS_PRUEBA, cargarRecursos, extraerReposo } from './carga';
import type { NombreClip } from './carga';
import { adaptarClip, crearLongitudesReposo, medirDesviacion } from './retarget';

/*
 * Prueba técnica de animaciones (sesión 3, paso 1).
 *
 * Rejilla visual de 4 columnas (Idle_Loop, Walk_Loop, Sprint_Loop,
 * Death01) × 2 filas (masculino, femenino): 8 instancias del mismo
 * modelo clonado con SkeletonUtils, cada una con su propio mixer.
 *
 * Dos modos de reproducción, conmutables en caliente:
 *
 *   directo  — los clips de UAL1_Standard.glb se aplican tal cual.
 *              Es la comprobación de compatibilidad por nombre de hueso.
 *   adaptado — clips reconvertidos por retarget.ts (delta de posiciones
 *              sobre el reposo del personaje) para conservar proporciones.
 *
 * Cada celda mide la desviación de las longitudes óseas frente al reposo
 * (ver retarget.ts): en «directo» se esperan valores altos (el mannequin
 * UAL tiene proporciones distintas) y en «adaptado» deben ser 0 %.
 *
 * Esta página es una prueba aislada: no importa ni modifica nada de
 * src/main.ts ni del juego. Se abre con `npm run dev` en
 * /epic-survival/prueba-animaciones.html (Vite la sirve sin tocar la
 * configuración; en `npm run build` solo se empaqueta index.html).
 */

// =====================================================================
// 1. CONSTANTES Y TIPOS
// =====================================================================

/** Género del personaje (define fila de la rejilla y esqueleto propio). */
type Genero = 'masculino' | 'femenino';

/** Modo de reproducción de la prueba. */
type Modo = 'directo' | 'adaptado';

/** Filas de la rejilla, en el eje Z (la cámara mira en diagonal). */
const FILAS: Record<Genero, number> = { masculino: -2.1, femenino: 2.1 };

/** Columnas de la rejilla, en el eje X (una por animación). */
const COLUMNAS: readonly number[] = [-4.5, -1.5, 1.5, 4.5];

/** Géneros, en el orden de las filas de la tabla. */
const GENEROS: readonly Genero[] = ['masculino', 'femenino'];

/** Acumulador de medición de una celda. */
interface Medicion {
  /** Suma de las medias por fotograma (para la media temporal). */
  suma: number;
  /** Fotogramas muestreados. */
  muestras: number;
  /** Mayor desviación individual observada. */
  maximo: number;
}

/** Una celda de la rejilla: un modelo reproduciendo un clip. */
interface Instancia {
  genero: Genero;
  clip: NombreClip;
  raiz: THREE.Object3D;
  esqueleto: THREE.Skeleton;
  mezclador: THREE.AnimationMixer;
  accionDirecto: THREE.AnimationAction;
  accionAdaptado: THREE.AnimationAction;
  /** Acción en uso (según el modo activo). */
  accion: THREE.AnimationAction;
  ayuda: THREE.SkeletonHelper;
  medicion: Medicion;
}

/** Fila de resultados expuesta en la tabla y en window.__pruebaAnimaciones. */
interface EstadoCelda {
  genero: Genero;
  clip: NombreClip;
  /** Desviación ósea media acumulada, en porcentaje. */
  media: number;
  /** Mayor desviación individual acumulada, en porcentaje. */
  maximo: number;
}

/** Estado completo de la prueba (para comprobación automatizada). */
interface EstadoPrueba {
  listo: boolean;
  error: string | null;
  modo: Modo;
  pausado: boolean;
  celdas: EstadoCelda[];
  /** Altura del modelo en pose de reposo, en metros. */
  altoReposo: Record<Genero, number>;
}

// =====================================================================
// 2. ESTADO COMPARTIDO (expuesto para la verificación con Playwright)
// =====================================================================

const estado: EstadoPrueba = {
  listo: false,
  error: null,
  modo: 'directo',
  pausado: false,
  celdas: [],
  altoReposo: { masculino: 0, femenino: 0 },
};

const ventana = window as unknown as { __pruebaAnimaciones?: () => EstadoPrueba };
ventana.__pruebaAnimaciones = () => ({
  ...estado,
  celdas: estado.celdas.map((celda) => ({ ...celda })),
  altoReposo: { ...estado.altoReposo },
});

// =====================================================================
// 3. UTILIDADES
// =====================================================================

/** Busca un elemento del DOM o lanza un error claro. */
function elemento<T extends HTMLElement>(selector: string): T {
  const encontrado = document.querySelector<T>(selector);
  if (encontrado === null) {
    throw new Error(`No se encontró el elemento "${selector}" en la página.`);
  }
  return encontrado;
}

/** Devuelve un clip por nombre o lanza un error. */
function buscarClip(gltf: GLTF, nombre: NombreClip): THREE.AnimationClip {
  const clip = gltf.animations.find((c) => c.name === nombre);
  if (clip === undefined) {
    throw new Error(`No se encontró la animación "${nombre}".`);
  }
  return clip;
}

/** Lee un clip de un mapa ya validado o lanza un error. */
function obtenerClip(
  mapa: ReadonlyMap<NombreClip, THREE.AnimationClip>,
  nombre: NombreClip,
): THREE.AnimationClip {
  const clip = mapa.get(nombre);
  if (clip === undefined) {
    throw new Error(`Falta el clip preparado "${nombre}".`);
  }
  return clip;
}

/**
 * Crea la acción de un clip: los bucles se repiten y Death01 se
 * reproduce una sola vez quedando en el último fotograma (tumbado).
 */
function crearAccion(
  mezclador: THREE.AnimationMixer,
  clip: THREE.AnimationClip,
): THREE.AnimationAction {
  const accion = mezclador.clipAction(clip);
  if (clip.name === 'Death01') {
    accion.setLoop(THREE.LoopOnce, 1);
    accion.clampWhenFinished = true;
  }
  return accion;
}

/** Altura total del modelo en su pose de reposo, en metros. */
function altoReposo(raiz: THREE.Object3D): number {
  raiz.updateMatrixWorld(true);
  const caja = new THREE.Box3();
  const cajaMalla = new THREE.Box3();
  let hayMallas = false;

  raiz.traverse((objeto) => {
    if (!(objeto instanceof THREE.Mesh)) {
      return;
    }
    objeto.geometry.computeBoundingBox();
    if (objeto.geometry.boundingBox === null) {
      return;
    }
    cajaMalla.copy(objeto.geometry.boundingBox).applyMatrix4(objeto.matrixWorld);
    caja.union(cajaMalla);
    hayMallas = true;
  });

  if (!hayMallas) {
    throw new Error('El modelo no contiene mallas.');
  }
  return caja.max.y - caja.min.y;
}

/** Rótulo flotante sobre cada modelo (qué género y qué clip reproduce). */
function crearEtiqueta(texto: string): THREE.Sprite {
  const lienzo = document.createElement('canvas');
  lienzo.width = 640;
  lienzo.height = 96;
  const contexto = lienzo.getContext('2d');
  if (contexto === null) {
    throw new Error('No se pudo crear el lienzo de la etiqueta.');
  }
  contexto.fillStyle = 'rgba(10, 10, 14, 0.75)';
  contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  contexto.font = 'bold 40px monospace';
  contexto.fillStyle = '#e8e8ec';
  contexto.textAlign = 'center';
  contexto.textBaseline = 'middle';
  contexto.fillText(texto, lienzo.width / 2, lienzo.height / 2);

  const textura = new THREE.CanvasTexture(lienzo);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura, transparent: true }));
  sprite.scale.set(2.6, 0.4, 1);
  return sprite;
}

/** Acumulador de medición a cero. */
function nuevaMedicion(): Medicion {
  return { suma: 0, muestras: 0, maximo: 0 };
}

// =====================================================================
// 4. ESCENA
// =====================================================================

interface EscenaPrueba {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
}

function crearEscenaPrueba(lienzo: HTMLCanvasElement): EscenaPrueba {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101014);

  // Cámara en diagonal para que las dos filas no se tapen entre sí.
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(7.5, 4.2, 11.5);

  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // --- Iluminación ---
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const principal = new THREE.DirectionalLight(0xffffff, 1.15);
  principal.position.set(6, 10, 6);
  principal.castShadow = true;
  principal.shadow.mapSize.set(2048, 2048);
  const sombra = principal.shadow.camera;
  sombra.left = -9;
  sombra.right = 9;
  sombra.top = 7;
  sombra.bottom = -7;
  sombra.near = 1;
  sombra.far = 40;
  sombra.updateProjectionMatrix();
  scene.add(principal);

  // --- Suelo y retícula ---
  const suelo = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ color: 0x17171d, roughness: 1 }),
  );
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  scene.add(suelo);
  scene.add(new THREE.GridHelper(30, 30, 0x2e2e3a, 0x22222c));

  // --- Controles orbitales (inspección manual) ---
  const controls = new OrbitControls(camera, lienzo);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.update();

  return { scene, camera, renderer, controls };
}

// =====================================================================
// 5. PRUEBA: CARGA, INSTANCIAS Y MEDICIÓN
// =====================================================================

async function main(): Promise<void> {
  const estadoTexto = elemento<HTMLParagraphElement>('#estado');
  const lienzo = elemento<HTMLCanvasElement>('#lienzo');

  // --- Recursos (personajes + clips) ---
  const recursos = await cargarRecursos();

  // Referencias de reposo: se capturan ANTES de tocar nada con mixer.
  const reposoDestino: Record<Genero, Map<string, THREE.Vector3>> = {
    masculino: extraerReposo(recursos.personajeMasculino.scene),
    femenino: extraerReposo(recursos.personajeFemenino.scene),
  };
  const reposoOrigen = extraerReposo(recursos.animaciones.scene);
  const largos: Record<Genero, Map<string, number>> = {
    masculino: crearLongitudesReposo(recursos.personajeMasculino.scene),
    femenino: crearLongitudesReposo(recursos.personajeFemenino.scene),
  };

  // --- Clips: directos (tal cual) y adaptados (conservan proporciones) ---
  const clipsDirectos = new Map<NombreClip, THREE.AnimationClip>();
  const clipsAdaptados: Record<Genero, Map<NombreClip, THREE.AnimationClip>> = {
    masculino: new Map(),
    femenino: new Map(),
  };
  for (const nombre of CLIPS_PRUEBA) {
    const clip = buscarClip(recursos.animaciones, nombre);
    clipsDirectos.set(nombre, clip);
    clipsAdaptados.masculino.set(nombre, adaptarClip(clip, reposoOrigen, reposoDestino.masculino));
    clipsAdaptados.femenino.set(nombre, adaptarClip(clip, reposoOrigen, reposoDestino.femenino));
  }

  // Encabezados de la tabla con la duración real de cada clip.
  for (const nombre of CLIPS_PRUEBA) {
    const cabecera = document.querySelector(`th[data-clip="${nombre}"]`);
    if (cabecera !== null) {
      cabecera.textContent = `${nombre} · ${buscarClip(recursos.animaciones, nombre).duration.toFixed(1)} s`;
    }
  }

  // --- Escena y celdas de la tabla ---
  const { scene, camera, renderer, controls } = crearEscenaPrueba(lienzo);
  const celdas = new Map<string, HTMLTableCellElement>();
  for (const genero of GENEROS) {
    for (const clip of CLIPS_PRUEBA) {
      const celda = document.querySelector<HTMLTableCellElement>(
        `td[data-genero="${genero}"][data-clip="${clip}"]`,
      );
      if (celda !== null) {
        celdas.set(`${genero}|${clip}`, celda);
      }
    }
  }

  // --- Instancias: 2 géneros × 4 clips = 8 modelos clonados ---
  const instancias: Instancia[] = [];

  for (const genero of GENEROS) {
    const base =
      genero === 'masculino' ? recursos.personajeMasculino.scene : recursos.personajeFemenino.scene;
    estado.altoReposo[genero] = altoReposo(base);

    const etiquetaAlto = document.querySelector(`.alto[data-genero="${genero}"]`);
    if (etiquetaAlto !== null) {
      etiquetaAlto.textContent = `alto reposo ${estado.altoReposo[genero].toFixed(2)} m`;
    }

    CLIPS_PRUEBA.forEach((nombre, indice) => {
      const raiz = clonarConEsqueleto(base);
      raiz.position.set(COLUMNAS[indice] ?? 0, 0, FILAS[genero]);
      scene.add(raiz);

      const etiqueta = crearEtiqueta(
        `${genero === 'masculino' ? 'Masculino' : 'Femenino'} · ${nombre}`,
      );
      etiqueta.position.set(0, 2.15, 0);
      raiz.add(etiqueta);

      let esqueleto: THREE.Skeleton | null = null;
      raiz.traverse((objeto) => {
        if (objeto instanceof THREE.Mesh) {
          objeto.castShadow = true;
        }
        if (objeto instanceof THREE.SkinnedMesh && esqueleto === null) {
          esqueleto = objeto.skeleton;
        }
      });
      if (esqueleto === null) {
        throw new Error('El modelo cargado no contiene un esqueleto (SkinnedMesh).');
      }

      const mezclador = new THREE.AnimationMixer(raiz);
      const accionDirecto = crearAccion(mezclador, obtenerClip(clipsDirectos, nombre));
      const accionAdaptado = crearAccion(
        mezclador,
        obtenerClip(clipsAdaptados[genero], nombre),
      );
      accionDirecto.play();

      const ayuda = new THREE.SkeletonHelper(raiz);
      ayuda.visible = false;
      scene.add(ayuda);

      const medicion = nuevaMedicion();
      instancias.push({
        genero,
        clip: nombre,
        raiz,
        esqueleto,
        mezclador,
        accionDirecto,
        accionAdaptado,
        accion: accionDirecto,
        ayuda,
        medicion,
      });
      estado.celdas.push({ genero, clip: nombre, media: 0, maximo: 0 });
    });
  }

  // ==================================================================
  // 6. CONTROLES DE LA INTERFAZ
  // ==================================================================

  const botonPausa = elemento<HTMLButtonElement>('#btn-pausa');
  const botonReiniciar = elemento<HTMLButtonElement>('#btn-reiniciar');
  const velocidad = elemento<HTMLInputElement>('#rng-velocidad');
  const etiquetaVelocidad = elemento<HTMLSpanElement>('#val-velocidad');
  const mostrarEsqueleto = elemento<HTMLInputElement>('#chk-esqueleto');

  function cambiarModo(): void {
    const seleccionado = document.querySelector<HTMLInputElement>('input[name="modo"]:checked');
    estado.modo = seleccionado?.value === 'adaptado' ? 'adaptado' : 'directo';

    for (const inst of instancias) {
      // Se conserva el instante actual para comparar ambos modos en la
      // misma pose; la medificación se reinicia al cambiar de modo.
      const tiempo = inst.accion.time;
      const nueva = estado.modo === 'adaptado' ? inst.accionAdaptado : inst.accionDirecto;
      inst.accion.stop();
      nueva.reset();
      nueva.time = tiempo;
      nueva.play();
      inst.accion = nueva;
      inst.mezclador.update(0);
      inst.medicion = nuevaMedicion();
    }
    actualizarEstadoTexto();
    actualizarTabla();
  }

  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="modo"]')) {
    radio.addEventListener('change', cambiarModo);
  }

  botonPausa.addEventListener('click', () => {
    estado.pausado = !estado.pausado;
    botonPausa.textContent = estado.pausado ? 'Reanudar' : 'Pausa';
  });

  botonReiniciar.addEventListener('click', () => {
    for (const inst of instancias) {
      inst.accion.reset().play();
      inst.medicion = nuevaMedicion();
    }
    actualizarTabla();
  });

  velocidad.addEventListener('input', () => {
    const factor = Number(velocidad.value);
    for (const inst of instancias) {
      inst.mezclador.timeScale = factor;
    }
    etiquetaVelocidad.textContent = `${factor}×`;
  });

  mostrarEsqueleto.addEventListener('change', () => {
    for (const inst of instancias) {
      inst.ayuda.visible = mostrarEsqueleto.checked;
    }
  });

  function actualizarEstadoTexto(): void {
    estadoTexto.textContent =
      `Listo: ${instancias.length} personajes · ${CLIPS_PRUEBA.length} animaciones · ` +
      `modo ${estado.modo === 'directo' ? 'directo' : 'adaptado (proporciones conservadas)'}`;
  }

  function actualizarTabla(): void {
    for (const inst of instancias) {
      const celda = celdas.get(`${inst.genero}|${inst.clip}`);
      const destino = estado.celdas.find((c) => c.genero === inst.genero && c.clip === inst.clip);
      if (inst.medicion.muestras === 0) {
        if (celda !== undefined) {
          celda.textContent = '—';
        }
        continue;
      }
      const media = inst.medicion.suma / inst.medicion.muestras;
      if (destino !== undefined) {
        destino.media = media;
        destino.maximo = inst.medicion.maximo;
      }
      if (celda !== undefined) {
        celda.textContent = `ósea ${media.toFixed(1)} % · máx ${inst.medicion.maximo.toFixed(1)} %`;
      }
    }
  }

  // ==================================================================
  // 7. BUCLE DE RENDER Y MEDICIÓN
  // ==================================================================

  function ajustarTamano(): void {
    const ancho = lienzo.clientWidth;
    const alto = lienzo.clientHeight;
    if (ancho === 0 || alto === 0) {
      return;
    }
    renderer.setSize(ancho, alto, false);
    camera.aspect = ancho / alto;
    camera.updateProjectionMatrix();
  }
  ajustarTamano();
  window.addEventListener('resize', ajustarTamano);
  new ResizeObserver(ajustarTamano).observe(lienzo);

  const reloj = new THREE.Clock();
  let ultimaActualizacionUi = 0;

  function fotograma(): void {
    requestAnimationFrame(fotograma);
    const delta = Math.min(reloj.getDelta(), 0.1);

    if (!estado.pausado) {
      for (const inst of instancias) {
        inst.mezclador.update(delta);
        const desvio = medirDesviacion(inst.esqueleto.bones, largos[inst.genero]);
        inst.medicion.suma += desvio.media;
        inst.medicion.muestras++;
        if (desvio.maximo > inst.medicion.maximo) {
          inst.medicion.maximo = desvio.maximo;
        }
      }
    }

    controls.update();
    renderer.render(scene, camera);

    if (reloj.elapsedTime - ultimaActualizacionUi >= 0.5) {
      ultimaActualizacionUi = reloj.elapsedTime;
      actualizarTabla();
    }
  }

  actualizarEstadoTexto();
  actualizarTabla();
  requestAnimationFrame(fotograma);
  estado.listo = true;
}

// =====================================================================
// 8. ARRANQUE
// =====================================================================

try {
  await main();
} catch (error) {
  const mensaje = error instanceof Error ? error.message : String(error);
  estado.error = mensaje;
  console.error('[prueba-animaciones] Error:', error);
  const estadoTexto = document.querySelector('#estado');
  if (estadoTexto !== null) {
    estadoTexto.textContent = `Error: ${mensaje}`;
  }
}
