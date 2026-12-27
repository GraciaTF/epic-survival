import * as THREE from 'three';
import { añadirCielo } from './cielo';
import { cargarEscenario } from './escenario';
import { añadirEntorno } from './entorno';
import type { Escenario } from './escenario';
import { aplicarTexturasEscenario } from './texturas';
import { crearCorrienteRio } from './rioVisual';
import type { CorrienteRio } from './rioVisual';

/** Elementos que forman la escena inicial de Epic Survival. */
export interface Escena {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** Escenario GLB cargado: contiene el modelo y sus elementos. */
  escenario: Escenario;
  /** Corriente animada del río (solo presentación). */
  corrienteRio: CorrienteRio;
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
  // La cámara de sombras (±110 m) cubre con margen los proyectores de
  // la isla (±63 m en mundo; ±88 m en espacio de luz) y concentra los
  // 2048 texels en una zona más pequeña: texel ≈ 0,108 m en lugar de
  // 0,166 m, con el mismo coste de mapa.
  const luzPrincipal = new THREE.DirectionalLight(0xffffff, 1.4);
  luzPrincipal.position.set(80, 140, 60);
  luzPrincipal.castShadow = true;
  luzPrincipal.shadow.mapSize.set(2048, 2048);
  // Los proyectores están a 108-227 m de la luz: 50/300 los cubre con
  // margen sin desperdiciar profundidad.
  luzPrincipal.shadow.camera.near = 50;
  luzPrincipal.shadow.camera.far = 300;
  luzPrincipal.shadow.camera.left = -110;
  luzPrincipal.shadow.camera.right = 110;
  luzPrincipal.shadow.camera.top = 110;
  luzPrincipal.shadow.camera.bottom = -110;
  // Evita el acné de sombra en el terreno y en las pendientes. Con un
  // texel más fino basta la mitad del valor anterior (0,6): las sombras
  // se mantienen pegadas al suelo sin despegarse de los contactos.
  luzPrincipal.shadow.normalBias = 0.3;
  // Suaviza el borde de la sombra: el PCF actual usa 5 muestras fijas
  // multiplicadas por radius × texel, así que no cuesta más.
  luzPrincipal.shadow.radius = 2;
  scene.add(luzPrincipal);

  // --- Escenario GLB (jungla) ---
  // La ruta se resuelve con BASE_URL para que también funcione cuando el
  // juego se publica en un subdirectorio (GitHub Pages: /epic-survival/).
  const escenario = await cargarEscenario(`${import.meta.env.BASE_URL}modelos/jungla.glb`);
  // Texturas procedurales (tierra y corteza) y corriente animada del
  // río: hay que aplicarlas antes de añadir el modelo a la escena.
  aplicarTexturasEscenario(escenario);
  const corrienteRio = crearCorrienteRio(escenario);
  scene.add(escenario.modelo);

  // --- Cielo: cúpula con degradado, niebla ligera y 30 nubes (paso 5) ---
  // La cámara entra en el grafo de la escena para poder llevar la
  // cúpula como hija: así el cielo la rodea siempre, también cuando
  // se aleja con los controles orbitales. Ajustes y detalle: cielo.ts.
  scene.add(camera);
  añadirCielo(scene, camera);

  // --- Mapa de entorno: reflejos procedurales (paso 6) ---
  // Entorno equirectangular dibujado con Canvas2D (cielo + vegetación +
  // sol). Añade reflejos a los materiales sin tocarlos: three lo
  // aplica a los MeshStandardMaterial de la escena. Ajustes: entorno.ts.
  añadirEntorno(scene);

  // --- Sin controles orbitales: la cámara la dirige el sistema de
  // tercera persona (src/nucleo/camara.ts). El ratón pertenece al
  // juego (entrada.ts: botón izquierdo mantenido = avanzar, movimiento
  // horizontal = girar), así que no hay órbita, pan ni zoom manual.

  return { scene, camera, renderer, escenario, corrienteRio };
}
