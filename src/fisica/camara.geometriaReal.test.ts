import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { CamaraTerceraPersona } from '../nucleo/camara';
import type { Entrada } from '../nucleo/entrada';
import { crearControladorPersonaje } from '../jugador/control';
import { TIPOS_ELEMENTO } from '../mundo/escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from '../mundo/escenario';
import { crearConsultaSuelo } from '../mundo/suelo';
import { crearConsultaObstaculoCamara } from './consultaCamara';
import { crearMundoFisico } from './mundo';

/*
 * Pruebas de integración de la colisión de la cámara (paso 8) con la
 * GEOMETRÍA REAL de public/modelos/jungla.glb y Rapier real:
 *
 * - el raycast de la cámara ve el terreno real y el puente real, respeta
 *   la retirada/reactivación de las piezas del puente y NO ve la cápsula
 *   del propio jugador (sus grupos de colisión la excluyen);
 * - en la escena real, un obstáculo que corta el rayo acerca la cámara
 *   hasta el margen anterior al impacto; con una vista despejada la
 *   cámara conserva el radio completo;
 * - un obstáculo de Rapier que aparece con la cámara ya colocada la
 *   acerca en el acto, se mantiene estable mientras existe y, al retirarlo
 *   del mundo físico, la distancia se recupera suavemente hasta el radio
 *   original sin saltos ni atravesar el impacto.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

const PASO = CONFIG.bucle.paso;
const RADIO = Math.hypot(
  CONFIG.camara.distancia,
  CONFIG.camara.altura - CONFIG.camara.puntoMira,
);
const PITCH_INICIAL = Math.atan2(
  CONFIG.camara.altura - CONFIG.camara.puntoMira,
  CONFIG.camara.distancia,
);

function esTipoElemento(valor: unknown): valor is TipoElemento {
  return typeof valor === 'string' && (TIPOS_ELEMENTO as readonly string[]).includes(valor);
}

/** Lee un elemento del GLB con el mismo convenio que `cargarEscenario`. */
function leerElemento(objeto: Object3D): ElementoEscenario | null {
  const { colision, tipo, altura } = objeto.userData as Record<string, unknown>;
  if (colision === undefined && tipo === undefined && altura === undefined) {
    return null;
  }
  if (typeof colision !== 'boolean') {
    throw new Error(`"${objeto.name}" no tiene userData.colision booleana.`);
  }
  if (!esTipoElemento(tipo)) {
    throw new Error(`"${objeto.name}" tiene userData.tipo no reconocido: ${String(tipo)}.`);
  }
  if (typeof altura !== 'number' || !Number.isFinite(altura) || altura < 0) {
    throw new Error(`"${objeto.name}" no tiene userData.altura válida.`);
  }
  return { objeto, tipo, colision, altura };
}

/** Carga el GLB real desde disco y construye el mismo contrato `Escenario`. */
async function cargarEscenarioReal(): Promise<Escenario> {
  const datos = readFileSync(RUTA_GLB);
  const arrayBuffer = datos.buffer.slice(
    datos.byteOffset,
    datos.byteOffset + datos.byteLength,
  ) as ArrayBuffer;
  const gltf = await new Promise<GLTF>((resolver, rechazar) => {
    new GLTFLoader().parse(
      arrayBuffer,
      '',
      (resultado) => resolver(resultado),
      (error) => rechazar(new Error(String(error))),
    );
  });
  const modelo = gltf.scene;
  const elementos: ElementoEscenario[] = [];
  modelo.traverse((objeto) => {
    const elemento = leerElemento(objeto);
    if (elemento !== null) {
      elementos.push(elemento);
    }
  });
  return {
    ruta: RUTA_GLB,
    modelo,
    elementos,
    porTipo: (tipo) => elementos.filter((elemento) => elemento.tipo === tipo),
    colisionables: elementos.filter((elemento) => elemento.colision),
  };
}

/** Entrada falsa sin ejes: la cámara no gira ni se inclina en estas pruebas. */
function crearEntradaQuieta(): Entrada {
  return {
    get giroCamara(): number {
      return 0;
    },
    get inclinacionCamara(): number {
      return 0;
    },
    get girar(): number {
      return 0;
    },
  } as unknown as Entrada;
}

/** Dirección unitaria de la cámara deseada para un yaw y el pitch inicial. */
function direccionCamara(yaw: number, pitch: number): { x: number; y: number; z: number } {
  const cosPitch = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

describe('Colisión de la cámara con geometría real y Rapier', () => {
  let escenario: Escenario;
  let suelo: ReturnType<typeof crearConsultaSuelo>;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    escenario.modelo.updateMatrixWorld(true);
    suelo = crearConsultaSuelo(escenario);
  }, 60000);

  it('el raycast ve el terreno y el puente reales, respeta piezas retirables y excluye la cápsula del jugador', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = PASO;
    const altura = suelo(0, -1.5, 0) ?? 0;
    // Cápsula del jugador en la aparición: el foco de la cámara (pies +
    // puntoMira) cae dentro de ella; la consulta debe ignorarla.
    crearControladorPersonaje(fisica.mundo, { x: 0, y: altura, z: -1.5 });
    fisica.mundo.step();

    const consulta = crearConsultaObstaculoCamara(fisica.mundo);
    const foco = { x: 0, y: altura + CONFIG.camara.puntoMira, z: -1.5 };

    // Hacia abajo choca con el terreno real a ~1,5 m del foco, no con la
    // cápsula propia (que el rayo cruzaría a ~0,3 m). Hacia arriba no hay
    // nada dentro del alcance: si la cápsula no estuviera excluida, el
    // rayo saldría de ella a ~0,3 m.
    const abajo = consulta(foco, { x: 0, y: -1, z: 0 }, 20);
    expect(abajo).not.toBeNull();
    expect(abajo).toBeGreaterThan(1.2);
    expect(abajo).toBeLessThan(1.8);
    expect(consulta(foco, { x: 0, y: 1, z: 0 }, 20)).toBeNull();

    // El puente real (cubierta central) bloquea un rayo desde debajo de la
    // cubierta. Al desactivar sus piezas deja de bloquear; al reactivarlas
    // vuelve a bloquear exactamente a la misma distancia.
    const debajoCubierta = { x: 2.58, y: 1.2, z: 0.65 };
    const haciaArriba = { x: 0, y: 1, z: 0 };
    const puente = consulta(debajoCubierta, haciaArriba, 5);
    expect(puente).not.toBeNull();
    expect(puente).toBeGreaterThan(0.2);
    expect(puente).toBeLessThan(2);

    for (const pieza of fisica.piezasPuente) {
      pieza.desactivar();
    }
    fisica.mundo.step();
    expect(consulta(debajoCubierta, haciaArriba, 5)).toBeNull();

    for (const pieza of fisica.piezasPuente) {
      pieza.activar();
    }
    fisica.mundo.step();
    const puenteReactivado = consulta(debajoCubierta, haciaArriba, 5);
    expect(puenteReactivado).not.toBeNull();
    expect(puenteReactivado).toBeCloseTo(puente ?? 0, 6);
  }, 60000);

  it('en la escena real un obstáculo acerca la cámara al margen seguro y una vista despejada conserva el radio', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = PASO;
    const altura = suelo(0, -1.5, 0) ?? 0;
    crearControladorPersonaje(fisica.mundo, { x: 0, y: altura, z: -1.5 });
    fisica.mundo.step();

    const objeto = new THREE.Object3D();
    objeto.position.set(0, altura, -1.5);
    // Con yaw 2,75 rad la cámara mira hacia el sur-suroeste: desde la
    // aparición hay geometría real en mitad del rayo (a ~1,8 m del foco).
    const yawConObstaculo = 2.75;
    objeto.rotation.y = yawConObstaculo;
    const perspectiva = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    const consulta = crearConsultaObstaculoCamara(fisica.mundo);
    const camara = new CamaraTerceraPersona(perspectiva, objeto, crearEntradaQuieta(), {
      consultaObstaculo: consulta,
    });

    const foco = new THREE.Vector3(
      objeto.position.x,
      objeto.position.y + CONFIG.camara.puntoMira,
      objeto.position.z,
    );
    const direccion = direccionCamara(yawConObstaculo, PITCH_INICIAL);
    const impacto = consulta(foco, direccion, RADIO);
    expect(impacto).not.toBeNull();
    if (impacto === null) {
      return;
    }
    expect(impacto).toBeLessThan(RADIO);
    expect(impacto).toBeGreaterThan(CONFIG.camara.distanciaMinima + CONFIG.camara.margenColision);
    const esperado = impacto - CONFIG.camara.margenColision;
    expect(camara.distanciaEfectiva).toBeCloseTo(esperado, 8);
    expect(camara.distanciaEfectiva).toBeLessThan(RADIO);
    expect(camara.distanciaEfectiva).toBeLessThan(impacto);
    expect(perspectiva.position.distanceTo(foco)).toBeCloseTo(esperado, 8);
    // La mirada sigue apuntando al foco desde la posición acortada.
    const mirada = perspectiva.getWorldDirection(new THREE.Vector3());
    expect(mirada.dot(foco.clone().sub(perspectiva.position).normalize())).toBeCloseTo(1, 9);

    // La misma escena con la vista despejada (yaw 0): radio completo.
    objeto.rotation.y = 0;
    camara.reiniciar();
    expect(camara.distanciaEfectiva).toBeCloseTo(RADIO, 10);
    expect(perspectiva.position.distanceTo(foco)).toBeCloseTo(RADIO, 10);
  }, 60000);

  it('un obstáculo de Rapier que aparece y se retira acerca la cámara en el acto y luego la recupera suavemente', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = PASO;
    const altura = suelo(0, -1.5, 0) ?? 0;
    crearControladorPersonaje(fisica.mundo, { x: 0, y: altura, z: -1.5 });
    fisica.mundo.step();

    const objeto = new THREE.Object3D();
    objeto.position.set(0, altura, -1.5);
    objeto.rotation.y = 0;
    const perspectiva = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    const consulta = crearConsultaObstaculoCamara(fisica.mundo);
    const camara = new CamaraTerceraPersona(perspectiva, objeto, crearEntradaQuieta(), {
      consultaObstaculo: consulta,
    });
    const foco = {
      x: objeto.position.x,
      y: objeto.position.y + CONFIG.camara.puntoMira,
      z: objeto.position.z,
    };
    const direccion = direccionCamara(0, PITCH_INICIAL);
    expect(camara.distanciaEfectiva).toBeCloseTo(RADIO, 10);
    expect(consulta(foco, direccion, RADIO)).toBeNull();

    // Obstáculo fijo de Rapier (mismo grupo por defecto que el escenario)
    // colocado a 2,5 m del foco sobre el rayo hacia la cámara deseada.
    const centro = {
      x: foco.x + direccion.x * 2.5,
      y: foco.y + direccion.y * 2.5,
      z: foco.z + direccion.z * 2.5,
    };
    const cuerpo = fisica.mundo.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(centro.x, centro.y, centro.z),
    );
    fisica.mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.6, 0.6), cuerpo);
    fisica.mundo.step();

    const impacto = consulta(foco, direccion, RADIO);
    expect(impacto).not.toBeNull();
    if (impacto === null) {
      return;
    }
    const radioSeguro = impacto - CONFIG.camara.margenColision;
    expect(radioSeguro).toBeGreaterThan(CONFIG.camara.distanciaMinima);
    expect(radioSeguro).toBeLessThan(RADIO - 1);

    // Aparece con la cámara ya en el radio completo: el siguiente paso la
    // acerca de inmediato hasta antes del impacto, sin atravesarlo.
    camara.actualizar(PASO);
    expect(camara.distanciaEfectiva).toBeCloseTo(radioSeguro, 8);
    expect(camara.distanciaEfectiva).toBeLessThan(impacto);
    expect(perspectiva.position.distanceTo(new THREE.Vector3(foco.x, foco.y, foco.z))).toBeCloseTo(
      radioSeguro,
      8,
    );

    // Mientras el obstáculo sigue, la distancia no oscila.
    for (let i = 0; i < 30; i++) {
      camara.actualizar(PASO);
      expect(camara.distanciaEfectiva).toBeCloseTo(radioSeguro, 8);
    }

    // Se retira el obstáculo del mundo físico: la consulta deja de verlo y
    // la cámara recupera el radio suavemente, paso a paso y sin saltos.
    fisica.mundo.removeRigidBody(cuerpo);
    fisica.mundo.step();
    expect(consulta(foco, direccion, RADIO)).toBeNull();

    const antes = camara.distanciaEfectiva;
    camara.actualizar(PASO);
    const trasPrimerPaso = camara.distanciaEfectiva;
    expect(trasPrimerPaso).toBeGreaterThan(antes);
    expect(trasPrimerPaso).toBeLessThan(RADIO);
    expect(trasPrimerPaso - antes).toBeLessThan((RADIO - radioSeguro) * 0.2);

    let anterior = trasPrimerPaso;
    for (let i = 0; i < 300; i++) {
      camara.actualizar(PASO);
      const actual = camara.distanciaEfectiva;
      expect(actual).toBeGreaterThanOrEqual(anterior - 1e-12);
      expect(actual).toBeLessThanOrEqual(RADIO + 1e-12);
      anterior = actual;
    }
    // 5 s después de retirarlo está prácticamente en el radio original.
    expect(anterior).toBeCloseTo(RADIO, 5);
  }, 60000);
});
