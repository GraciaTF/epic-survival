import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { NombreClip } from '../pruebas/carga';
import { Personaje } from './personaje';
import { CONFIGURACIONES } from './configuraciones';
import type { Genero } from './carga';

/*
 * Previsualización del sistema de personajes (sesión 3, paso 2).
 *
 * Rejilla de las 8 configuraciones (4 columnas × 2 filas) con botones
 * para las 4 animaciones (con fundidos) y para cambiar el color del
 * material principal. Esta página es una herramienta de comprobación
 * aislada: no importa ni modifica nada de src/main.ts ni del juego. Se
 * abre con `npm run dev` en /epic-survival/personajes.html (Vite la
 * sirve sin tocar la configuración; en `npm run build` solo se
 * empaqueta index.html).
 */

// =====================================================================
// 1. CONSTANTES Y TIPOS
// =====================================================================

/** Columnas de la rejilla, en el eje X. */
const COLUMNAS: readonly number[] = [-5.4, -1.8, 1.8, 5.4];

/** Filas de la rejilla, en el eje Z (la cámara mira en diagonal). */
const FILAS: readonly number[] = [-2.2, 2.2];

/** Información de una instancia para la comprobación automatizada. */
interface InfoPersonaje {
  id: string;
  nombre: string;
  genero: Genero;
  /** Nombres de las mallas (3 de la base + peinados + 3 prendas). */
  mallas: string[];
  /** Huesos del esqueleto clonado (65). */
  huesos: number;
  /** Color actual de la camiseta, en hexadecimal. */
  colorPrincipal: string;
  /** Color del material del cuerpo: debe ser #ffffff (sin teñir). */
  colorCuerpo: string;
  /** Triángulos de cada malla (diagnóstico de las prendas). */
  triangulos: Record<string, number>;
}

/** Estado completo de la demo (para comprobación con Playwright). */
interface EstadoDemo {
  listo: boolean;
  error: string | null;
  animacion: NombreClip;
  personajes: InfoPersonaje[];
}

// =====================================================================
// 2. ESTADO COMPARTIDO (expuesto para la verificación)
// =====================================================================

const estado: EstadoDemo = {
  listo: false,
  error: null,
  animacion: 'Idle_Loop',
  personajes: [],
};

const ventana = window as unknown as { __demo?: () => EstadoDemo };
ventana.__demo = () => ({
  ...estado,
  personajes: estado.personajes.map((info) => ({ ...info, mallas: [...info.mallas] })),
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

/** Rótulo flotante sobre cada personaje. */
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
  contexto.font = 'bold 38px monospace';
  contexto.fillStyle = '#e8e8ec';
  contexto.textAlign = 'center';
  contexto.textBaseline = 'middle';
  contexto.fillText(texto, lienzo.width / 2, lienzo.height / 2);

  const textura = new THREE.CanvasTexture(lienzo);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura, transparent: true }));
  sprite.scale.set(2.8, 0.42, 1);
  return sprite;
}

/** Recoge la información de una instancia para el estado. */
function informacion(personaje: Personaje): InfoPersonaje {
  const mallas: string[] = [];
  const triangulos: Record<string, number> = {};
  let huesos = 0;
  let colorPrincipal = '#ffffff';
  let colorCuerpo = '#ffffff';
  personaje.objeto.traverse((objeto) => {
    if (objeto instanceof THREE.Mesh) {
      mallas.push(objeto.name);
      const geo = objeto.geometry;
      triangulos[objeto.name] = Math.round(
        (geo.index?.count ?? geo.getAttribute('position')?.count ?? 0) / 3,
      );
      const materiales = Array.isArray(objeto.material) ? objeto.material : [objeto.material];
      for (const material of materiales) {
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          continue;
        }
        if (material.name === 'Prenda_Camiseta') {
          colorPrincipal = `#${material.color.getHexString()}`;
        } else if (material.name.startsWith('MI_Superhero')) {
          colorCuerpo = `#${material.color.getHexString()}`;
        }
      }
    }
    if (objeto instanceof THREE.SkinnedMesh) {
      huesos = objeto.skeleton.bones.length;
    }
  });
  return {
    id: personaje.configuracion.id,
    nombre: personaje.configuracion.nombre,
    genero: personaje.configuracion.genero,
    mallas,
    huesos,
    colorPrincipal,
    colorCuerpo,
    triangulos,
  };
}

// =====================================================================
// 4. PRUEBA: CREAR LOS 8 PERSONAJES Y LA ESCENA
// =====================================================================

async function main(): Promise<void> {
  const estadoTexto = elemento<HTMLParagraphElement>('#estado');
  const lienzo = elemento<HTMLCanvasElement>('#lienzo');

  // --- Escena ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101014);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(3.5, 4.6, 13.5);

  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const principal = new THREE.DirectionalLight(0xffffff, 1.15);
  principal.position.set(6, 10, 6);
  principal.castShadow = true;
  principal.shadow.mapSize.set(2048, 2048);
  const sombra = principal.shadow.camera;
  sombra.left = -10;
  sombra.right = 10;
  sombra.top = 8;
  sombra.bottom = -8;
  sombra.near = 1;
  sombra.far = 40;
  sombra.updateProjectionMatrix();
  scene.add(principal);

  const suelo = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ color: 0x17171d, roughness: 1 }),
  );
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  scene.add(suelo);
  scene.add(new THREE.GridHelper(30, 30, 0x2e2e3a, 0x22222c));

  const controls = new OrbitControls(camera, lienzo);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.update();

  // --- Los 8 personajes (la carga de recursos es compartida) ---
  const personajes: Personaje[] = [];
  for (const [indice, config] of CONFIGURACIONES.entries()) {
    const personaje = await Personaje.crear(config);
    const columna = indice % COLUMNAS.length;
    const fila = Math.floor(indice / COLUMNAS.length);
    personaje.objeto.position.set(COLUMNAS[columna] ?? 0, 0, FILAS[fila] ?? 0);
    scene.add(personaje.objeto);

    const etiqueta = crearEtiqueta(
      `${config.nombre} · ${config.genero === 'masculino' ? 'M' : 'F'}`,
    );
    etiqueta.position.set(0, 2.15, 0);
    personaje.objeto.add(etiqueta);

    personajes.push(personaje);
    estado.personajes.push(informacion(personaje));
  }

  // ==================================================================
  // 5. CONTROLES DE LA INTERFAZ
  // ==================================================================

  const botones = [...document.querySelectorAll<HTMLButtonElement>('button[data-clip]')];
  const botonColor = elemento<HTMLButtonElement>('#btn-color');

  function aplicarAnimacion(clip: NombreClip): void {
    estado.animacion = clip;
    for (const personaje of personajes) {
      personaje.reproducir(clip);
    }
    for (const boton of botones) {
      boton.classList.toggle('activo', boton.dataset['clip'] === clip);
    }
    actualizarEstadoTexto();
  }

  for (const boton of botones) {
    boton.addEventListener('click', () => {
      const clip = boton.dataset['clip'];
      if (clip === 'Idle_Loop' || clip === 'Walk_Loop' || clip === 'Sprint_Loop' || clip === 'Death01') {
        aplicarAnimacion(clip);
      }
    });
  }

  // Demo de setColorPrincipal: rota el tinte de cada configuración.
  let giro = 0;
  botonColor.addEventListener('click', () => {
    giro = (giro + 0.12) % 1;
    for (const personaje of personajes) {
      const color = new THREE.Color(personaje.configuracion.colorPrincipal);
      const hsl = { h: 0, s: 0, l: 0 };
      color.getHSL(hsl);
      color.setHSL((hsl.h + giro) % 1, hsl.s, hsl.l);
      personaje.setColorPrincipal(`#${color.getHexString()}`);
    }
    estado.personajes = personajes.map((personaje) => informacion(personaje));
    actualizarEstadoTexto();
  });

  function actualizarEstadoTexto(): void {
    estadoTexto.textContent =
      `Listo: ${personajes.length} personajes · animación actual: ${estado.animacion} · ` +
      'fundidos de 0,25 s';
  }

  // ==================================================================
  // 6. BUCLE DE RENDER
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

  let ultimo = performance.now();
  function fotograma(): void {
    requestAnimationFrame(fotograma);
    const ahora = performance.now();
    const delta = Math.min((ahora - ultimo) / 1000, 0.1);
    ultimo = ahora;
    for (const personaje of personajes) {
      personaje.actualizar(delta);
    }
    controls.update();
    renderer.render(scene, camera);
  }

  actualizarEstadoTexto();
  requestAnimationFrame(fotograma);
  estado.listo = true;
}

// =====================================================================
// 7. ARRANQUE
// =====================================================================

try {
  await main();
} catch (error) {
  const mensaje = error instanceof Error ? error.message : String(error);
  estado.error = mensaje;
  console.error('[demo-personajes] Error:', error);
  const estadoTexto = document.querySelector('#estado');
  if (estadoTexto !== null) {
    estadoTexto.textContent = `Error: ${mensaje}`;
  }
}
