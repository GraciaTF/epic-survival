import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearControladorPersonaje } from '../jugador/control';
import type { ControlPersonaje, Coordenadas, EstadoVertical } from '../jugador/control';
import { ControladorMovimiento } from '../nucleo/movimiento';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import type { Personaje } from '../personajes/personaje';
import { TIPOS_ELEMENTO } from '../mundo/escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from '../mundo/escenario';
import { crearMundoFisico } from './mundo';
import type { MundoFisico, PiezaPuenteFisica } from './mundo';

/*
 * Pruebas de integración de gravedad, caídas y piezas del puente con la
 * GEOMETRÍA REAL de public/modelos/jungla.glb y Rapier real:
 *
 * - un personaje soltado en el aire cae por gravedad paso a paso (sin
 *   teletransporte de snap), pasa por `cayendo`, aterriza con
 *   `aterrizando` y queda `apoyado`;
 * - la velocidad de caída se limita a `CONFIG.fisica.velocidadMaximaCaida`;
 * - dos personajes del mismo mundo (posición de jugador y de bot) caen
 *   con la misma ley de gravedad;
 * - el puente intacto (7 piezas) sostiene en la cubierta; al desactivar
 *   una pieza del puente desaparece solo su colisión y el personaje cae
 *   a través de esa zona hasta el lecho; al reactivarla se recupera;
 * - durante el movimiento y la caída el modelo visual copia siempre la
 *   posición de la cápsula física.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

const DT = CONFIG.bucle.paso;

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

function recolectarMallas(escenario: Escenario, tipo: TipoElemento): THREE.Mesh[] {
  const mallas: THREE.Mesh[] = [];
  for (const elemento of escenario.porTipo(tipo)) {
    elemento.objeto.traverse((hijo) => {
      if (hijo instanceof THREE.Mesh) {
        mallas.push(hijo);
      }
    });
  }
  return mallas;
}

type LectorAltura = (x: number, z: number) => number | null;

/** Primer golpe vertical desde arriba contra una lista de mallas. */
function crearLectorAltura(mallas: readonly THREE.Mesh[]): LectorAltura {
  const rayo = new THREE.Raycaster();
  rayo.near = 0;
  rayo.far = CONFIG.suelo.longitudRayo;
  const origen = new THREE.Vector3();
  const haciaAbajo = new THREE.Vector3(0, -1, 0);
  return (x, z) => {
    origen.set(x, CONFIG.suelo.origenRayo, z);
    rayo.set(origen, haciaAbajo);
    const golpe = rayo.intersectObjects([...mallas], false)[0];
    return golpe === undefined ? null : golpe.point.y;
  };
}

interface MarcoPuente {
  readonly centro: THREE.Vector3;
  readonly eje: THREE.Vector3;
  readonly perp: THREE.Vector3;
}

/** Eje, centro y perpendicular horizontal del puente a partir de sus tramos. */
function calcularMarco(escenario: Escenario): MarcoPuente {
  const tramos = escenario
    .porTipo('puente')
    .filter((elemento) => /^puente_tramo_/.test(elemento.objeto.name))
    .sort((a, b) => a.objeto.name.localeCompare(b.objeto.name));
  const cajas = tramos.map((elemento) => new THREE.Box3().setFromObject(elemento.objeto));
  const primero = cajas[0];
  const central = cajas[1];
  const ultimo = cajas[2];
  if (primero === undefined || central === undefined || ultimo === undefined) {
    throw new Error('El puente no tiene los tres tramos esperados.');
  }
  const centroPrimero = primero.getCenter(new THREE.Vector3());
  const centroCentral = central.getCenter(new THREE.Vector3());
  const centroUltimo = ultimo.getCenter(new THREE.Vector3());
  const eje = centroUltimo.clone().sub(centroPrimero);
  eje.y = 0;
  eje.normalize();
  return {
    centro: new THREE.Vector3(centroCentral.x, 0, centroCentral.z),
    eje,
    perp: new THREE.Vector3(-eje.z, 0, eje.x),
  };
}

/** Punto X/Z del mundo a partir del avance `s` sobre el eje y el desvío `lat`. */
function puntoEnMarco(marco: MarcoPuente, s: number, lat: number): THREE.Vector3 {
  return new THREE.Vector3(
    marco.centro.x + marco.eje.x * s + marco.perp.x * lat,
    0,
    marco.centro.z + marco.eje.z * s + marco.perp.z * lat,
  );
}

function pieza(fisica: MundoFisico, nombre: string): PiezaPuenteFisica {
  const encontrada = fisica.piezaPuente(nombre);
  if (encontrada === undefined) {
    throw new Error(`No existe la pieza de puente "${nombre}".`);
  }
  return encontrada;
}

/** Crea un personaje mínimo (solo Object3D) para compartir el controlador de movimiento. */
function crearMovimientoQuieto(
  control: ControlPersonaje,
  posicionInicial: Coordenadas,
): { personaje: Personaje; movimiento: ControladorMovimiento } {
  const objeto = new THREE.Object3D();
  objeto.position.set(posicionInicial.x, posicionInicial.y, posicionInicial.z);
  const personaje = {
    objeto,
    reproducir(): void {
      // Sin animaciones reales: aquí solo interesa la sincronización de la raíz.
    },
  } as unknown as Personaje;
  const intencion: IntencionMovimiento = { avanzar: 0, girar: 0, sprintActivo: false };
  const movimiento = new ControladorMovimiento(personaje, intencion, control, () => 0);
  return { personaje, movimiento };
}

function esperarSincronia(personaje: Personaje, control: ControlPersonaje): void {
  const p = control.posicion;
  const m = personaje.objeto.position;
  expect(m.x).toBeCloseTo(p.x, 8);
  expect(m.y).toBeCloseTo(p.y, 8);
  expect(m.z).toBeCloseTo(p.z, 8);
}

describe('Gravedad, caídas y puente con geometría real y Rapier', () => {
  let escenario: Escenario;
  let marco: MarcoPuente;
  let alturaTerreno: LectorAltura;
  let alturaPuente: LectorAltura;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    escenario.modelo.updateMatrixWorld(true);
    marco = calcularMarco(escenario);
    alturaTerreno = crearLectorAltura(recolectarMallas(escenario, 'terreno'));
    alturaPuente = crearLectorAltura(recolectarMallas(escenario, 'puente'));
  }, 60000);

  it('cae por gravedad sin teletransporte, aterriza y queda apoyado', async () => {
    const x = 0;
    const z = -1.5; // aparición del jugador: terreno libre conocido
    const base = alturaTerreno(x, z);
    expect(base).not.toBeNull();
    const yInicial = (base ?? 0) + 2;

    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = DT;
    const control = crearControladorPersonaje(fisica.mundo, { x, y: yInicial, z });
    fisica.mundo.step();
    expect(control.estadoVertical).toBe('en_aire');
    expect(control.enSuelo).toBe(false);

    // Primer paso: solo la gravedad de un paso, nada de snap desde 2 m.
    control.desplazar({ x: 0, y: 0, z: 0 }, DT);
    fisica.mundo.step();
    const yTrasPrimero = control.posicion.y;
    const caidaPrimero = yInicial - yTrasPrimero;
    expect(caidaPrimero).toBeCloseTo(
      Math.abs(CONFIG.fisica.gravedad) * DT * DT,
      4,
    );
    expect(caidaPrimero).toBeLessThan(0.01);
    expect(control.estadoVertical).toBe('cayendo');
    expect(control.velocidadVertical).toBeCloseTo(CONFIG.fisica.gravedad * DT, 8);
    expect(control.enSuelo).toBe(false);

    let frames = 1;
    let yAnterior = yTrasPrimero;
    while (!control.enSuelo && frames < 240) {
      control.desplazar({ x: 0, y: 0, z: 0 }, DT);
      fisica.mundo.step();
      frames++;
      const y = control.posicion.y;
      // Desciende de forma gradual: ningún paso baja más de lo que da la gravedad.
      expect(y).toBeLessThanOrEqual(yAnterior + 1e-6);
      expect(yAnterior - y).toBeLessThan(0.15);
      yAnterior = y;
      if (!control.enSuelo) {
        expect(control.estadoVertical).toBe('cayendo');
      }
    }

    expect(control.enSuelo).toBe(true);
    expect(control.estadoVertical).toBe('aterrizando');
    expect(frames).toBeGreaterThan(20);
    expect(frames).toBeLessThan(120);

    const caidaTotal = yInicial - control.posicion.y;
    expect(caidaTotal).toBeGreaterThan(1.9);
    expect(caidaTotal).toBeLessThan(2.1);
    // Impacto teórico de 2 m: sqrt(2·9,81·2) ≈ 6,26 m/s.
    expect(control.velocidadImpacto).toBeGreaterThan(5);
    expect(control.velocidadImpacto).toBeLessThan(7);
    expect(control.posicion.y).toBeGreaterThan((base ?? 0) - 0.02);
    // En una ladera la cápsula (radio 0,30 m) toca antes que el centro del rayo.
    expect(control.posicion.y).toBeLessThan((base ?? 0) + 0.15);

    // Siguiente paso: apoyado, velocidad a cero y sin impacto pendiente.
    const yAterrizado = control.posicion.y;
    control.desplazar({ x: 0, y: 0, z: 0 }, DT);
    fisica.mundo.step();
    expect(control.estadoVertical).toBe('apoyado');
    expect(control.enSuelo).toBe(true);
    expect(control.velocidadVertical).toBe(0);
    expect(control.velocidadImpacto).toBe(0);
    expect(Math.abs(control.posicion.y - yAterrizado)).toBeLessThan(0.02);
  }, 30000);

  it('limita la caída a la velocidad máxima y aterriza con ese impacto', async () => {
    const x = 0;
    const z = -1.5;
    const base = alturaTerreno(x, z) ?? 0;
    const yInicial = base + 150;

    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = DT;
    const control = crearControladorPersonaje(fisica.mundo, { x, y: yInicial, z });
    fisica.mundo.step();

    let frames = 0;
    let maximaCaida = 0;
    let alcanzoTope = false;
    while (!control.enSuelo && frames < 600) {
      control.desplazar({ x: 0, y: 0, z: 0 }, DT);
      fisica.mundo.step();
      frames++;
      maximaCaida = Math.max(maximaCaida, -control.velocidadVertical);
      if (
        control.velocidadVertical <=
        -CONFIG.fisica.velocidadMaximaCaida + 1e-9
      ) {
        alcanzoTope = true;
      }
    }

    expect(control.enSuelo).toBe(true);
    expect(control.estadoVertical).toBe('aterrizando');
    expect(alcanzoTope).toBe(true);
    expect(maximaCaida).toBeLessThanOrEqual(
      CONFIG.fisica.velocidadMaximaCaida + 1e-9,
    );
    expect(control.velocidadImpacto).toBeGreaterThan(
      CONFIG.fisica.velocidadMaximaCaida - 1,
    );
    expect(control.velocidadImpacto).toBeLessThanOrEqual(
      CONFIG.fisica.velocidadMaximaCaida + 1e-9,
    );
    expect(frames).toBeGreaterThan(200);
  }, 30000);

  it('aplica la misma gravedad a dos personajes del mismo mundo (jugador y bot)', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = DT;
    const aparicionCpu = CONFIG.bots.aparicionesCpu[0];
    if (aparicionCpu === undefined) {
      throw new Error('Falta la aparición de CPU para la prueba.');
    }
    const puntos = [
      { x: 0, z: -1.5 },
      { x: aparicionCpu.x, z: aparicionCpu.z },
    ];
    const bases = puntos.map((p) => {
      const base = alturaTerreno(p.x, p.z);
      expect(base, `sin terreno en (${p.x}, ${p.z})`).not.toBeNull();
      return base ?? 0;
    });
    const controles = puntos.map((p, i) =>
      crearControladorPersonaje(fisica.mundo, {
        x: p.x,
        y: (bases[i] ?? 0) + 2,
        z: p.z,
      }),
    );
    fisica.mundo.step();

    const hanAterrizado = [false, false];
    const impactos = [0, 0];
    const estados = [new Set<EstadoVertical>(), new Set<EstadoVertical>()];
    for (let frame = 0; frame < 240; frame++) {
      controles.forEach((control, i) => {
        if (hanAterrizado[i]) {
          return;
        }
        control.desplazar({ x: 0, y: 0, z: 0 }, DT);
        estados[i]?.add(control.estadoVertical);
        if (control.enSuelo) {
          hanAterrizado[i] = true;
          impactos[i] = control.velocidadImpacto;
        }
      });
      fisica.mundo.step();

      if (hanAterrizado[0] && hanAterrizado[1]) {
        break;
      }
      // Mientras ambos estén en el aire, la ley de gravedad es idéntica.
      if (!hanAterrizado[0] && !hanAterrizado[1]) {
        expect(controles[0]?.velocidadVertical).toBeCloseTo(
          controles[1]?.velocidadVertical ?? Number.NaN,
          8,
        );
      }
    }

    expect(hanAterrizado).toEqual([true, true]);
    for (const i of [0, 1]) {
      expect(estados[i]?.has('cayendo')).toBe(true);
      expect(estados[i]?.has('aterrizando')).toBe(true);
      expect(impactos[i]).toBeGreaterThan(5);
    }
  }, 30000);

  it('mantiene el puente intacto y al desactivar piezas el personaje cae por esa zona', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = DT;

    // 7 piezas activas, con la misma geometría total que el puente original.
    expect(fisica.piezasPuente).toHaveLength(7);
    expect(fisica.piezasPuente.every((p) => p.activa)).toBe(true);
    expect(fisica.piezasPuente.map((p) => p.nombre).sort()).toEqual([
      'puente_apoyo_01',
      'puente_apoyo_02',
      'puente_rampa_01',
      'puente_rampa_02',
      'puente_tramo_01',
      'puente_tramo_02',
      'puente_tramo_03',
    ]);
    expect(fisica.triangulos.puente).toBe(348);
    expect(
      fisica.piezasPuente.reduce((suma, p) => suma + p.triangulos, 0),
    ).toBe(348);
    expect(fisica.piezaPuente('no_existe')).toBeUndefined();

    const centro = puntoEnMarco(marco, 0, 0);
    const yCubierta = alturaPuente(centro.x, centro.z);
    const yLecho = alturaTerreno(centro.x, centro.z);
    expect(yCubierta).not.toBeNull();
    expect(yLecho).not.toBeNull();
    expect((yCubierta ?? 0) - (yLecho ?? 0)).toBeGreaterThan(1.5);

    const control = crearControladorPersonaje(fisica.mundo, {
      x: centro.x,
      y: yCubierta ?? 0,
      z: centro.z,
    });
    fisica.mundo.step();
    const { personaje, movimiento } = crearMovimientoQuieto(control, {
      x: centro.x,
      y: yCubierta ?? 0,
      z: centro.z,
    });

    // Puente intacto: 2 s sobre la cubierta central, siempre apoyado.
    for (let i = 0; i < 120; i++) {
      movimiento.actualizar(DT);
      fisica.mundo.step();
      esperarSincronia(personaje, control);
      expect(control.enSuelo).toBe(true);
      expect(control.estadoVertical).toBe('apoyado');
      expect(Math.abs(control.posicion.y - (yCubierta ?? 0))).toBeLessThan(0.05);
      expect(movimiento.estadoVertical).toBe('apoyado');
    }

    const tramo1 = pieza(fisica, 'puente_tramo_01');
    const tramo2 = pieza(fisica, 'puente_tramo_02');
    const tramo3 = pieza(fisica, 'puente_tramo_03');

    // Desactivar los tramos laterales no afecta al central.
    tramo1.desactivar();
    tramo3.desactivar();
    expect(tramo1.activa).toBe(false);
    expect(tramo3.activa).toBe(false);
    expect(tramo2.activa).toBe(true);
    tramo1.desactivar(); // idempotente
    expect(tramo1.activa).toBe(false);

    for (let i = 0; i < 30; i++) {
      movimiento.actualizar(DT);
      fisica.mundo.step();
      esperarSincronia(personaje, control);
      expect(control.enSuelo).toBe(true);
      expect(control.estadoVertical).toBe('apoyado');
      expect(Math.abs(control.posicion.y - (yCubierta ?? 0))).toBeLessThan(0.05);
    }

    // Desactivar el tramo central deja sin colisión la zona bajo los pies.
    tramo2.desactivar();
    expect(tramo2.activa).toBe(false);

    const yAntesDeCaer = control.posicion.y;
    const estados = new Set<EstadoVertical>();
    let salioDelPuente = false;
    let llegoAlFondo = false;
    let impacto = 0;
    let yAnterior = control.posicion.y;
    let framesCaida = 0;

    for (let i = 0; i < 240 && !llegoAlFondo; i++) {
      movimiento.actualizar(DT);
      fisica.mundo.step();
      framesCaida++;
      esperarSincronia(personaje, control);
      expect(movimiento.estadoVertical).toBe(control.estadoVertical);
      estados.add(control.estadoVertical);

      const y = control.posicion.y;
      expect(y).toBeLessThanOrEqual(yAnterior + 1e-6);
      yAnterior = y;

      if (!control.enSuelo) {
        salioDelPuente = true;
      }
      if (salioDelPuente && control.enSuelo) {
        llegoAlFondo = true;
        impacto = control.velocidadImpacto;
        expect(control.estadoVertical).toBe('aterrizando');
      }
    }

    expect(salioDelPuente).toBe(true);
    expect(llegoAlFondo).toBe(true);
    expect(estados.has('en_aire')).toBe(true);
    expect(estados.has('cayendo')).toBe(true);
    expect(estados.has('aterrizando')).toBe(true);
    expect(impacto).toBeGreaterThan(1);
    expect(framesCaida).toBeGreaterThan(10);
    expect(control.posicion.y).toBeLessThan(yAntesDeCaer - 1.5);
    expect(Math.abs(control.posicion.y - (yLecho ?? 0))).toBeLessThan(0.1);
    // El modelo visual ha acompañado a la cápsula durante toda la caída.
    esperarSincronia(personaje, control);

    // Paso siguiente al aterrizaje: apoyado en el lecho.
    movimiento.actualizar(DT);
    fisica.mundo.step();
    esperarSincronia(personaje, control);
    expect(control.estadoVertical).toBe('apoyado');

    // Reactivar las piezas reconstruye sus colisiones: la cubierta vuelve a sostener.
    for (const p of fisica.piezasPuente) {
      p.activar();
      p.activar(); // idempotente
    }
    expect(fisica.piezasPuente.every((p) => p.activa)).toBe(true);
    fisica.mundo.step();

    const controlNuevo = crearControladorPersonaje(fisica.mundo, {
      x: centro.x,
      y: yCubierta ?? 0,
      z: centro.z,
    });
    fisica.mundo.step();
    for (let i = 0; i < 30; i++) {
      controlNuevo.desplazar({ x: 0, y: 0, z: 0 }, DT);
      fisica.mundo.step();
    }
    expect(controlNuevo.enSuelo).toBe(true);
    expect(controlNuevo.estadoVertical).toBe('apoyado');
    expect(Math.abs(controlNuevo.posicion.y - (yCubierta ?? 0))).toBeLessThan(0.05);
  }, 60000);
});
