import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { añadirCielo } from './cielo';
import { cargarEscenario } from './escenario';
import type { Escenario } from './escenario';
import { aplicarTexturasEscenario } from './texturas';

/** Elementos que forman la escena inicial de Epic Survival. */
export interface Escena {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** Escenario GLB cargado: contiene el modelo y sus elementos. */
  escenario: Escenario;
}

/**
 * Crea y configura la escena del juego.
 * Solo se dedica a crear y configurar elementos: el bucle de
 * ejecución (render por fotograma y actualización de controles)
 * se implementará por separado.
 */
export async function crearEscena(): Promise<Escena> {
  // --- Escena ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101014);

  // --- Cámara en perspectiva ---
  const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    4000,
  );
  camera.position.set(65, 55, 65);
  camera.lookAt(0, 0, 0);

  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  // Nota: en la versión actual de Three.js PCFSoftShadowMap ya no existe
  // (avisa por consola y usa PCFShadowMap); se pone este directamente.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // --- Luz de relleno ---
  const luzRelleno = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(luzRelleno);

  // --- Luz principal (direccional) con proyección de sombras ---
  // Cubre toda la isla (unos 320 m de lado) para que los árboles y las
  // rocas proyecten sombra sobre el terreno.
  const luzPrincipal = new THREE.DirectionalLight(0xffffff, 1.4);
  luzPrincipal.position.set(80, 140, 60);
  luzPrincipal.castShadow = true;
  luzPrincipal.shadow.mapSize.set(2048, 2048);
  luzPrincipal.shadow.camera.near = 0.5;
  luzPrincipal.shadow.camera.far = 600;
  luzPrincipal.shadow.camera.left = -170;
  luzPrincipal.shadow.camera.right = 170;
  luzPrincipal.shadow.camera.top = 170;
  luzPrincipal.shadow.camera.bottom = -170;
  // Evita el acné de sombra en el terreno y en las pendientes.
  luzPrincipal.shadow.normalBias = 0.6;
  scene.add(luzPrincipal);

  // --- Escenario GLB (jungla) ---
  // La ruta se resuelve con BASE_URL para que también funcione cuando el
  // juego se publica en un subdirectorio (GitHub Pages: /epic-survival/).
  const escenario = await cargarEscenario(`${import.meta.env.BASE_URL}modelos/jungla.glb`);
  // Texturas procedurales (tierra y corteza): hay que aplicarlas antes
  // de añadir el modelo a la escena.
  aplicarTexturasEscenario(escenario);
  scene.add(escenario.modelo);

  // --- Cielo: cúpula con degradado, niebla ligera y 30 nubes (paso 5) ---
  // La cámara entra en el grafo de la escena para poder llevar la
  // cúpula como hija: así el cielo la rodea siempre, también cuando
  // se aleja con los controles orbitales. Ajustes y detalle: cielo.ts.
  scene.add(camera);
  añadirCielo(scene, camera);

  // --- Controles orbitales (girar la cámara con el ratón) ---
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.update();

  return { scene, camera, renderer, controls, escenario };
}
