import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Elementos que forman la escena inicial de Epic Survival. */
export interface Escena {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** Cubo de demostración; lo usa el bucle para animarlo. */
  cubo: THREE.Mesh;
}

/**
 * Crea y configura la escena mínima del juego.
 * Solo se dedica a crear y configurar elementos: el bucle de
 * ejecución (render por fotograma y actualización de controles)
 * se implementará por separado.
 */
export function crearEscena(): Escena {
  // --- Escena ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101014);

  // --- Cámara en perspectiva ---
  const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    200,
  );
  camera.position.set(8, 6, 10);
  camera.lookAt(0, 1, 0);

  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // --- Suelo ---
  const suelo = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 1, metalness: 0 }),
  );
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  scene.add(suelo);

  // --- Rejilla sobre el suelo (elevada ligeramente para evitar z-fighting) ---
  const rejilla = new THREE.GridHelper(60, 60, 0x8899aa, 0x445566);
  rejilla.position.y = 0.01;
  scene.add(rejilla);

  // --- Luz de relleno ---
  const luzRelleno = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(luzRelleno);

  // --- Luz principal (direccional) con proyección de sombras ---
  const luzPrincipal = new THREE.DirectionalLight(0xffffff, 1.4);
  luzPrincipal.position.set(8, 14, 6);
  luzPrincipal.castShadow = true;
  luzPrincipal.shadow.mapSize.set(2048, 2048);
  luzPrincipal.shadow.camera.near = 0.5;
  luzPrincipal.shadow.camera.far = 60;
  luzPrincipal.shadow.camera.left = -25;
  luzPrincipal.shadow.camera.right = 25;
  luzPrincipal.shadow.camera.top = 25;
  luzPrincipal.shadow.camera.bottom = -25;
  scene.add(luzPrincipal);

  // --- Cubo de prueba (proyecta sombra sobre el suelo) ---
  const cubo = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshStandardMaterial({ color: 0x4f8cff, roughness: 0.6, metalness: 0.1 }),
  );
  cubo.position.set(0, 1, 0);
  cubo.castShadow = true;
  cubo.receiveShadow = true;
  scene.add(cubo);

  // --- Controles orbitales (girar la cámara con el ratón) ---
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.update();

  return { scene, camera, renderer, controls, cubo };
}
