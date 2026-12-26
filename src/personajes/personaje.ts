import * as THREE from 'three';
import { clone as clonarConEsqueleto } from 'three/addons/utils/SkeletonUtils.js';
import { CLIPS_PRUEBA } from '../pruebas/carga';
import type { NombreClip } from '../pruebas/carga';
import { cargarPersonajes } from './carga';
import type { RecursosPersonajes } from './carga';
import type { ConfiguracionPersonaje } from './configuraciones';
import { COLOR_CHALECO, COLOR_PANTALON, PRENDAS, obtenerGeometriasPrendas } from './ropa';
import { CONFIG } from '../config';

/*
 * Clase común de personaje (sesión 3, paso 2 + ajustes).
 *
 * Cada instancia:
 *
 *   1. Clona la base de su género con SkeletonUtils.clone, que conserva
 *      el esqueleto: cada instancia recibe sus propios huesos y sus
 *      propias ligaduras SkinnedMesh → Skeleton (nada compartido entre
 *      instancias).
 *   2. Añade sus peinados: la malla skinned del peinado se re-enlaza al
 *      esqueleto clonado del personaje con matriz identidad, el mismo
 *      criterio que usa GLTFLoader (mesh.bind(skeleton, _identityMatrix)).
 *      Es válido porque la malla del peinado pesa solo al hueso Head y su
 *      matriz de enlace coincide exactamente con la de la base del mismo
 *      género (ver src/personajes/carga.ts).
 *   3. Clona TODOS los materiales por instancia: así colorear solo
 *      afecta a este personaje y nunca a los originales de personajes/
 *      ni a las demás instancias. Las texturas y geometrías siguen
 *      compartidas (no se duplican). El cuerpo NO se tiñe: piel y textura
 *      originales intactas.
 *   4. Añade la indumentaria común (pantalón, camiseta y chaleco) a
 *      partir de src/personajes/ropa.ts: geometría derivada del cuerpo
 *      con sus mismos pesos de skinning, re-enlazada al esqueleto
 *      clonado con matriz identidad (igual que los peinados). La
 *      camiseta es el material de color de la configuración
 *      (setColorPrincipal); pantalón y chaleco llevan color fijo.
 *   5. Monta un AnimationMixer con los 4 clips adaptados por delta a su
 *      género (src/pruebas/retarget.ts, conserva proporciones) y arranca
 *      en Idle_Loop.
 *
 * Las transiciones entre animaciones son fundidos (crossFadeTo) de
 * 0,25 s por defecto. Death01 se reproduce una sola vez y queda en el
 * último fotograma (tumbado); desde ese estado pausado también se puede
 * fundir hacia cualquier otra animación (verificado en AnimationAction:
 * clampWhenFinished deja la acción con peso 1 y el fadeOut la apaga al
 * terminar el fundido; reset() la reactiva para repetirla).
 */

/** Matriz identidad: el mismo bindMatrix que usa GLTFLoader. */
const IDENTIDAD = new THREE.Matrix4();

/** Primera malla skinned que encuentra bajo la raíz (o null si no hay). */
function primeraMallaSkinned(raiz: THREE.Object3D): THREE.SkinnedMesh | null {
  let encontrada: THREE.SkinnedMesh | null = null;
  raiz.traverse((objeto) => {
    if (objeto instanceof THREE.SkinnedMesh && encontrada === null) {
      encontrada = objeto;
    }
  });
  return encontrada;
}

export class Personaje {
  /**
   * Carga los recursos (con caché compartida) y crea el personaje.
   * Es la vía recomendada para el juego:
   *   const personaje = await Personaje.crear(buscarConfiguracion('lenador')!);
   */
  static async crear(config: ConfiguracionPersonaje): Promise<Personaje> {
    const recursos = await cargarPersonajes();
    return new Personaje(recursos, config);
  }

  /** Raíz del personaje: hay que añadirla a la escena. */
  readonly objeto: THREE.Object3D;
  /** Configuración con la que se creó. */
  readonly configuracion: ConfiguracionPersonaje;

  private readonly mezclador: THREE.AnimationMixer;
  private readonly acciones = new Map<NombreClip, THREE.AnimationAction>();
  /** Nombre de cada acción, para identificar el clip del evento `finished`. */
  private readonly nombresPorAccion = new Map<THREE.AnimationAction, NombreClip>();
  /** Oyentes avisados cuando una acción termina (p. ej. `Death01`). */
  private readonly oyentesFinClip: Array<(clip: NombreClip) => void> = [];
  /** Materiales propios de esta instancia (clonados o de prendas): para liberar. */
  private readonly materialesPropios: THREE.Material[] = [];
  /** Material de la camiseta (color de la configuración), para colorear. */
  private readonly materialesCamiseta: THREE.MeshStandardMaterial[] = [];
  /** Materiales de pelo y cejas (MI_Hair_*), para colorear. */
  private readonly materialesPelo: THREE.MeshStandardMaterial[] = [];
  /** Acción que se está reproduciendo ahora. */
  private accionActual: THREE.AnimationAction | null = null;

  constructor(recursos: RecursosPersonajes, config: ConfiguracionPersonaje) {
    this.configuracion = config;

    // --- 1. Clonado de la base conservando el esqueleto ---
    const base =
      config.genero === 'masculino' ? recursos.bases.masculino : recursos.bases.femenino;
    this.objeto = clonarConEsqueleto(base.scene);

    const esqueleto = primeraMallaSkinned(this.objeto)?.skeleton ?? null;
    if (esqueleto === null) {
      throw new Error(`La base ${config.genero} no contiene esqueleto (SkinnedMesh).`);
    }

    // --- 2. Peinados re-enlazados al esqueleto clonado ---
    for (const nombrePeinado of config.peinados) {
      const gltfPeinado = recursos.peinados.get(nombrePeinado);
      if (gltfPeinado === undefined) {
        throw new Error(`No se cargó el peinado "${nombrePeinado}".`);
      }
      const origen = primeraMallaSkinned(gltfPeinado.scene);
      if (origen === null) {
        throw new Error(`El peinado "${nombrePeinado}" no contiene malla skinned.`);
      }
      // La copia queda sin padre; se añade al personaje y se re-enlaza.
      const malla = origen.clone();
      this.objeto.add(malla);
      malla.bind(esqueleto, IDENTIDAD);
    }

    // --- 3. Materiales clonados por instancia (el cuerpo NO se tiñe) ---
    this.objeto.traverse((objeto) => {
      if (!(objeto instanceof THREE.Mesh)) {
        return;
      }
      objeto.castShadow = true;
      objeto.material = Array.isArray(objeto.material)
        ? objeto.material.map((material) => material.clone())
        : objeto.material.clone();

      const lista = Array.isArray(objeto.material) ? objeto.material : [objeto.material];
      for (const material of lista) {
        this.materialesPropios.push(material);
        if (material instanceof THREE.MeshStandardMaterial && material.name.startsWith('MI_Hair')) {
          this.materialesPelo.push(material);
        }
      }
    });

    // --- 4. Indumentaria común: pantalón, camiseta y chaleco ---
    const geometrias = obtenerGeometriasPrendas(config.genero, base.scene);
    const nombresPrenda: Record<string, string> = {
      pantalon: 'Pantalon',
      camiseta: 'Camiseta',
      chaleco: 'Chaleco',
    };
    for (const prenda of PRENDAS) {
      const nombre = nombresPrenda[prenda] ?? prenda;
      const material = new THREE.MeshStandardMaterial({
        name: `Prenda_${nombre}`,
        color:
          prenda === 'camiseta'
            ? config.colorPrincipal
            : prenda === 'pantalon'
              ? COLOR_PANTALON
              : COLOR_CHALECO,
        roughness: prenda === 'chaleco' ? 0.6 : 0.9,
        metalness: 0,
        // Bordes de cuello, mangas y botillas abiertos: se ve el revés.
        side: THREE.DoubleSide,
      });
      const malla = new THREE.SkinnedMesh(geometrias[prenda], material);
      malla.name = `Prenda_${nombre}`;
      malla.castShadow = true;
      // La ropa no debe recortarse por los límites de la pose animada.
      malla.frustumCulled = false;
      this.objeto.add(malla);
      // Mismo enlace que los peinados: matriz identidad, esqueleto propio.
      malla.bind(esqueleto, IDENTIDAD);

      this.materialesPropios.push(material);
      if (prenda === 'camiseta') {
        this.materialesCamiseta.push(material);
      }
    }
    if (this.materialesCamiseta.length === 0) {
      throw new Error(`No se creó la camiseta de ${config.nombre}.`);
    }
    if (config.colorPelo !== null) {
      this.setColorPelo(config.colorPelo);
    }

    // --- 5. Animaciones: clips adaptados por delta a este género ---
    this.mezclador = new THREE.AnimationMixer(this.objeto);
    for (const nombre of CLIPS_PRUEBA) {
      const clip = recursos.clips[config.genero].get(nombre);
      if (clip === undefined) {
        throw new Error(`Falta el clip "${nombre}" adaptado al género ${config.genero}.`);
      }
      const accion = this.mezclador.clipAction(clip);
      if (nombre === 'Death01') {
        // Una sola reproducción, quedando tumbado en el último fotograma.
        accion.setLoop(THREE.LoopOnce, 1);
        accion.clampWhenFinished = true;
      }
      this.acciones.set(nombre, accion);
      this.nombresPorAccion.set(accion, nombre);
    }

    // Aviso de fin de clip (acciones LoopOnce como Death01). El oyente
    // traduce el evento a un aviso con el nombre del clip; el ciclo de
    // vida lo procesa en el siguiente paso de lógica.
    this.mezclador.addEventListener('finished', (evento) => {
      const nombre = this.nombresPorAccion.get(evento.action);
      if (nombre === undefined) {
        return;
      }
      for (const oyente of [...this.oyentesFinClip]) {
        oyente(nombre);
      }
    });

    this.reproducir('Idle_Loop', 0);
  }

  /**
   * Suscribe un oyente que se invoca cuando termina cualquier clip
   * (evento `finished` del AnimationMixer, p. ej. `Death01`).
   *
   * @param oyente Recibe el nombre del clip terminado.
   * @returns Función para cancelar la suscripción.
   */
  alTerminarClip(oyente: (clip: NombreClip) => void): () => void {
    this.oyentesFinClip.push(oyente);
    return () => {
      const indice = this.oyentesFinClip.indexOf(oyente);
      if (indice !== -1) {
        this.oyentesFinClip.splice(indice, 1);
      }
    };
  }

  /**
   * Reproduce una de las cuatro animaciones con fundido desde la actual.
   * Si ya se está reproduciendo otro clip distinto, no hace nada.
   * `Death01` se reinicia siempre desde el principio: debe reproducirse
   * en CADA pérdida de vida, aunque su acción estuviera pausada en el
   * último fotograma.
   *
   * @param clip Idle_Loop | Walk_Loop | Sprint_Loop | Death01.
   * @param fundido Duración del fundido en segundos (0 = cambio seco).
   */
  reproducir(clip: NombreClip, fundido: number = CONFIG.animacion.fusionSegundos): void {
    const siguiente = this.acciones.get(clip);
    if (siguiente === undefined) {
      return;
    }
    if (siguiente === this.accionActual) {
      if (clip === 'Death01') {
        // Cada pérdida de vida reinicia la animación de muerte.
        siguiente.reset();
        siguiente.play();
      }
      return;
    }
    const anterior = this.accionActual;
    siguiente.reset();
    siguiente.play();
    if (anterior !== null) {
      if (fundido > 0) {
        // La anterior se funde fuera mientras la nueva entra.
        anterior.crossFadeTo(siguiente, fundido);
      } else {
        anterior.stop();
      }
    }
    this.accionActual = siguiente;
  }

  /** Avanza las animaciones. Llamar una vez por fotograma. */
  actualizar(delta: number): void {
    this.mezclador.update(delta);
  }

  /**
   * Cambia el color de la camiseta (material principal de la
   * configuración). Es un color plano sin textura, así que sale puro y
   * solo se tiñe la prenda: la piel y el cuerpo conservan su textura
   * original. Solo afecta a esta instancia.
   */
  setColorPrincipal(color: string): void {
    const tinte = new THREE.Color(color);
    for (const material of this.materialesCamiseta) {
      material.color.copy(tinte);
    }
  }

  /** Cambia el color de pelo y cejas (MI_Hair_*), solo esta instancia. */
  setColorPelo(color: string): void {
    const tinte = new THREE.Color(color);
    for (const material of this.materialesPelo) {
      material.color.copy(tinte);
    }
  }

  /**
   * Detiene las animaciones y libera los materiales propios de esta
   * instancia (clonados y de prendas). No libera geometrías ni texturas
   * (son compartidas con los originales).
   */
  destruir(): void {
    this.mezclador.stopAllAction();
    this.accionActual = null;
    this.oyentesFinClip.length = 0;
    this.nombresPorAccion.clear();
    for (const material of this.materialesPropios) {
      material.dispose();
    }
    this.materialesPropios.length = 0;
    this.materialesCamiseta.length = 0;
    this.materialesPelo.length = 0;
  }
}
