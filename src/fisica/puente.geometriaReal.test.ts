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
import { TIPOS_ELEMENTO } from '../mundo/escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from '../mundo/escenario';
import { crearConsultaSuelo } from '../mundo/suelo';
import { crearConsultaTransitable } from '../mundo/transitable';
import { crearMundoFisico } from './mundo';

/*
 * Pruebas de integración del puente con la GEOMETRÍA REAL de
 * public/modelos/jungla.glb y con Rapier real:
 *
 * - el puente tiene 7 piezas (3 tramos, 2 apoyos y 2 rampas) y el piso
 *   continuo bajo los tablones cierra los huecos;
 * - el perfil de paso es continuo de terreno a rampa y de rampa a
 *   cubierta en varios carriles, con pendientes suaves y extremos
 *   enterrados para no dejar cejas;
 * - las consultas de suelo y transitabilidad reconocen los accesos y la
 *   cubierta;
 * - el controlador físico del personaje cruza el puente completo en
 *   ambos sentidos, por varios carriles y con entradas en ángulo, sin
 *   quedar bloqueado y manteniendo el autostep global (0,35 m).
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

const RUTA_TRAMO = /^puente_tramo_/;
const RUTA_APOYO = /^puente_apoyo_/;
const RUTA_RAMPA = /^puente_rampa_/;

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

/** Cuenta los triángulos de todas las mallas de un objeto. */
function contarTriangulos(objeto: Object3D): number {
  let total = 0;
  objeto.traverse((hijo) => {
    if (!(hijo instanceof THREE.Mesh)) {
      return;
    }
    const indice = hijo.geometry.index;
    const posicion = hijo.geometry.getAttribute('position');
    total += indice !== null ? indice.count / 3 : (posicion?.count ?? 0) / 3;
  });
  return total;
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
    .filter((elemento) => RUTA_TRAMO.test(elemento.objeto.name))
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

/** Avance `s` de un punto X/Z sobre el eje del puente. */
function avanceDe(marco: MarcoPuente, x: number, z: number): number {
  return (x - marco.centro.x) * marco.eje.x + (z - marco.centro.z) * marco.eje.z;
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

function superficie(
  alturaTerreno: LectorAltura,
  alturaPuente: LectorAltura,
  x: number,
  z: number,
): number | null {
  const terreno = alturaTerreno(x, z);
  const puente = alturaPuente(x, z);
  if (terreno === null) {
    return puente;
  }
  if (puente === null) {
    return terreno;
  }
  return Math.max(terreno, puente);
}

const DT = 1 / 60;
const VELOCIDAD = 2;

interface ResultadoCruce {
  readonly llegado: boolean;
  readonly tiempo: number;
  readonly maxBloqueoConsecutivo: number;
  readonly alturaMaxima: number;
  readonly alturaFinal: number;
  readonly sFinal: number;
}

interface OpcionesCruce {
  readonly sInicio: number;
  readonly sObjetivo: number;
  readonly lat: number;
  readonly anguloGrados?: number;
  readonly duracion: number;
}

describe('Puente con geometría real y Rapier', () => {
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

  async function simularCruce(opciones: OpcionesCruce): Promise<ResultadoCruce> {
    const { sInicio, sObjetivo, lat, anguloGrados = 0, duracion } = opciones;
    const inicio = puntoEnMarco(marco, sInicio, lat);
    const yInicial =
      superficie(alturaTerreno, alturaPuente, inicio.x, inicio.z) ?? 0;

    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = DT;
    const control = crearControladorPersonaje(fisica.mundo, {
      x: inicio.x,
      y: yInicial,
      z: inicio.z,
    });
    // Primer paso: refresca el índice de consultas de Rapier con la cápsula.
    fisica.mundo.step();

    const sentido = Math.sign(sObjetivo - sInicio);
    const angulo = (anguloGrados * Math.PI) / 180;
    const dirX =
      (marco.eje.x * Math.cos(angulo) + marco.perp.x * Math.sin(angulo)) * sentido;
    const dirZ =
      (marco.eje.z * Math.cos(angulo) + marco.perp.z * Math.sin(angulo)) * sentido;
    const paso = VELOCIDAD * DT;

    let bloqueoConsecutivo = 0;
    let maxBloqueoConsecutivo = 0;
    let alturaMaxima = control.posicion.y;
    let llegado = false;
    let frames = 0;
    const framesMaximos = Math.round(duracion / DT);

    for (let frame = 0; frame < framesMaximos; frame++) {
      const antes = control.posicion;
      control.desplazar({ x: dirX * paso, y: 0, z: dirZ * paso });
      fisica.mundo.step();
      const despues = control.posicion;
      frames++;

      const avanceReal = Math.hypot(despues.x - antes.x, despues.z - antes.z);
      if (avanceReal < paso * 0.5) {
        bloqueoConsecutivo++;
        maxBloqueoConsecutivo = Math.max(maxBloqueoConsecutivo, bloqueoConsecutivo);
      } else {
        bloqueoConsecutivo = 0;
      }
      alturaMaxima = Math.max(alturaMaxima, despues.y);

      const s = avanceDe(marco, despues.x, despues.z);
      if (sentido > 0 ? s >= sObjetivo : s <= sObjetivo) {
        llegado = true;
        break;
      }
    }

    return {
      llegado,
      tiempo: frames * DT,
      maxBloqueoConsecutivo,
      alturaMaxima,
      alturaFinal: control.posicion.y,
      sFinal: avanceDe(marco, control.posicion.x, control.posicion.z),
    };
  }

  it('exporta 7 piezas de puente, con piso continuo bajo los tablones', () => {
    const piezas = escenario.porTipo('puente');
    expect(piezas).toHaveLength(7);
    const nombres = piezas.map((pieza) => pieza.objeto.name).sort();
    expect(nombres).toEqual([
      'puente_apoyo_01',
      'puente_apoyo_02',
      'puente_rampa_01',
      'puente_rampa_02',
      'puente_tramo_01',
      'puente_tramo_02',
      'puente_tramo_03',
    ]);
    expect(piezas.every((pieza) => pieza.colision)).toBe(true);

    const rampas = piezas.filter((pieza) => RUTA_RAMPA.test(pieza.objeto.name));
    const tramos = piezas.filter((pieza) => RUTA_TRAMO.test(pieza.objeto.name));
    const apoyos = piezas.filter((pieza) => RUTA_APOYO.test(pieza.objeto.name));
    expect(rampas).toHaveLength(2);
    expect(tramos).toHaveLength(3);
    expect(apoyos).toHaveLength(2);
    expect(rampas.map((pieza) => contarTriangulos(pieza.objeto))).toEqual([36, 36]);
    expect(tramos.map((pieza) => contarTriangulos(pieza.objeto))).toEqual([84, 84, 84]);
    expect(apoyos.map((pieza) => contarTriangulos(pieza.objeto))).toEqual([12, 12]);

    // Muestreo denso de la cubierta: siempre hay piso de madera (tablón a
    // 2,23 o piso continuo 3 cm por debajo), también en las juntas.
    for (let s = -6.2; s <= 6.2001; s += 0.03) {
      for (let lat = -1.05; lat <= 1.0501; lat += 0.15) {
        const punto = puntoEnMarco(marco, s, lat);
        const y = alturaPuente(punto.x, punto.z);
        expect(y, `hueco en s=${s.toFixed(2)} lat=${lat.toFixed(2)}`).not.toBeNull();
        expect(y ?? 0).toBeGreaterThanOrEqual(2.19);
        expect(y ?? 0).toBeLessThanOrEqual(2.24);
      }
    }
  }, 30000);

  it('tiene rampas suaves y un perfil continuo de terreno a cubierta', () => {
    // Pendiente de cada rampa a lo largo del eje central (sin barandillas).
    for (const lado of [-1, 1] as const) {
      let anterior: { s: number; y: number } | null = null;
      let pendienteMaxima = 0;
      for (let distancia = 6.3; distancia <= 8.55; distancia += 0.05) {
        const s = lado * distancia;
        const punto = puntoEnMarco(marco, s, 0);
        const y = alturaPuente(punto.x, punto.z);
        expect(y, `rampa sin superficie en s=${s.toFixed(2)}`).not.toBeNull();
        if (anterior !== null && y !== null) {
          const pendiente = Math.abs(y - anterior.y) / Math.abs(s - anterior.s);
          pendienteMaxima = Math.max(pendienteMaxima, pendiente);
        }
        if (y !== null) {
          anterior = { s, y };
        }
      }
      const grados = (Math.atan(pendienteMaxima) * 180) / Math.PI;
      expect(grados).toBeGreaterThan(5);
      expect(grados).toBeLessThanOrEqual(16);

      // El extremo exterior queda enterrado bajo el terreno: sin ceja.
      const exterior = puntoEnMarco(marco, lado * 8.575, 0);
      const yRampa = alturaPuente(exterior.x, exterior.z);
      const yTerreno = alturaTerreno(exterior.x, exterior.z);
      expect(yRampa).not.toBeNull();
      expect(yTerreno).not.toBeNull();
      expect(yRampa ?? 0).toBeLessThan(yTerreno ?? 0);
    }

    // Superficie de paso continua en todo el recorrido y varios carriles:
    // terreno -> rampa -> cubierta -> rampa -> terreno, sin saltos.
    const paso = 0.05;
    for (const lat of [-0.8, -0.4, 0, 0.4, 0.8]) {
      let anterior: number | null = null;
      let anteriorS = -10.4;
      for (let s = -10.4; s <= 10.4001; s += paso) {
        const punto = puntoEnMarco(marco, s, lat);
        const y = superficie(alturaTerreno, alturaPuente, punto.x, punto.z);
        expect(y, `sin superficie en s=${s.toFixed(2)} lat=${lat}`).not.toBeNull();
        if (anterior !== null && y !== null) {
          // El mayor salto posible es la junta de 3 cm entre tablón y piso;
          // las pendientes añaden ~1,3 cm por muestra. Muy por debajo del
          // autostep global (0,35 m).
          expect(
            Math.abs(y - anterior),
            `salto en s=${s.toFixed(2)} lat=${lat} (de ${anteriorS.toFixed(2)})`,
          ).toBeLessThanOrEqual(0.06);
        }
        if (y !== null) {
          anterior = y;
          anteriorS = s;
        }
      }
      // En la cubierta central nunca se elige la cima de la barandilla.
      const centro = puntoEnMarco(marco, 0, lat);
      const yCentro = superficie(alturaTerreno, alturaPuente, centro.x, centro.z);
      expect(yCentro ?? 0).toBeGreaterThanOrEqual(2.195);
      expect(yCentro ?? 0).toBeLessThanOrEqual(2.235);
    }
  }, 30000);

  it('las consultas de suelo y transitabilidad reconocen los accesos', () => {
    const consultaSuelo = crearConsultaSuelo(escenario);
    const transitable = crearConsultaTransitable(escenario);

    for (const lat of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const inicio = puntoEnMarco(marco, -10.4, lat);
      let yActual = superficie(alturaTerreno, alturaPuente, inicio.x, inicio.z);
      expect(yActual).not.toBeNull();

      for (let s = -10.4; s <= 10.4001; s += 0.1) {
        const punto = puntoEnMarco(marco, s, lat);
        const y = consultaSuelo(punto.x, punto.z, yActual ?? 0);
        expect(y, `suelo null en s=${s.toFixed(2)} lat=${lat}`).not.toBeNull();
        if (yActual !== null && y !== null) {
          // Acompaña el recorrido sin escalones ni saltos al vacío.
          expect(Math.abs(y - yActual)).toBeLessThanOrEqual(0.06);
        }
        expect(transitable(punto.x, punto.z), `no transitable en s=${s.toFixed(2)} lat=${lat}`).toBe(true);
        if (y !== null) {
          yActual = y;
        }
      }

      // Las rampas se reconocen por encima del terreno que tienen debajo.
      for (const s of [-7, 7]) {
        const punto = puntoEnMarco(marco, s, lat);
        const yTerreno = alturaTerreno(punto.x, punto.z) ?? 0;
        const ySuelo = consultaSuelo(punto.x, punto.z, yTerreno + 0.5);
        expect(ySuelo).not.toBeNull();
        expect(ySuelo ?? 0).toBeGreaterThan(yTerreno + 0.1);
        expect(transitable(punto.x, punto.z)).toBe(true);
      }
    }
  }, 30000);

  it('cruza completo en ambos sentidos y por varios carriles con Rapier', async () => {
    const carriles = [-0.6, 0, 0.6];
    for (const lat of carriles) {
      for (const [sInicio, sObjetivo] of [
        [-10.4, 10.2],
        [10.4, -10.2],
      ] as const) {
        const resultado = await simularCruce({
          sInicio,
          sObjetivo,
          lat,
          duracion: 14,
        });
        const etiqueta = `${sInicio < 0 ? 'oeste->este' : 'este->oeste'} lat=${lat}`;
        expect(resultado.llegado, `${etiqueta}: quedó bloqueado en s=${resultado.sFinal.toFixed(2)}`).toBe(true);
        expect(resultado.maxBloqueoConsecutivo, `${etiqueta}: bloqueo prolongado`).toBeLessThanOrEqual(5);
        expect(resultado.alturaMaxima, `${etiqueta}: no subió a la cubierta`).toBeGreaterThan(2.15);
        expect(resultado.tiempo, `${etiqueta}: demasiado lento`).toBeLessThan(13);
      }
    }
  }, 180000);

  it('acepta entradas en ángulo por ambos extremos hasta el centro', async () => {
    for (const sInicio of [-10.4, 10.4]) {
      for (const anguloGrados of [-20, 20]) {
        const resultado = await simularCruce({
          sInicio,
          sObjetivo: 0,
          lat: 0,
          anguloGrados,
          duracion: 9,
        });
        const etiqueta = `${sInicio < 0 ? 'oeste' : 'este'} ángulo=${anguloGrados}°`;
        expect(resultado.llegado, `${etiqueta}: quedó bloqueado en s=${resultado.sFinal.toFixed(2)}`).toBe(true);
        expect(resultado.maxBloqueoConsecutivo, `${etiqueta}: bloqueo prolongado`).toBeLessThanOrEqual(5);
        expect(resultado.alturaFinal, `${etiqueta}: no llegó sobre la cubierta`).toBeGreaterThan(2.1);
      }
    }
  }, 180000);
});
