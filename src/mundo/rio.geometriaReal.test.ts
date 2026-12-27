import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearMundoFisico } from '../fisica/mundo';
import { crearControladorPersonaje } from '../jugador/control';
import type { Coordenadas } from '../jugador/control';
import { CicloVida } from '../personajes/cicloVida';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Efecto, EstadoPartida, Suceso } from '../reglas/partida';
import { DetectorRio } from './deteccionRio';
import { TIPOS_ELEMENTO } from './escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import { crearConsultaAlturaRio } from './rio';
import type { ConsultaAlturaRio } from './rio';
import { crearConsultaSuelo } from './suelo';
import { crearConsultaTransitable } from './transitable';
import type { ConsultaTransitable } from './transitable';

/*
 * Pruebas de integración con la GEOMETRÍA REAL de
 * public/modelos/jungla.glb (sin Blender ni DOM: el GLB se lee con
 * Node y se interpreta con GLTFLoader en entorno Vitest node).
 *
 * Comprueban:
 * - que el GLB regenerado exporta el río con subtipo semántico 'rio' y
 *   el mar sigue siendo 'agua';
 * - que la consulta del río devuelve la altura real del cauce y null en
 *   mar, tierra y exterior;
 * - que los bots siguen sin poder pisar ni el río ni el mar, mientras
 *   que los puntos de aparición y la cubierta del puente son tierra;
 * - que cruzar la cubierta del puente no dispara el peligro y caer al
 *   río en el mismo XZ sí lo hace, usando los PIES (no el centro de la
 *   cápsula), y que las reglas aplican una única pérdida de vida por
 *   entrada;
 * - que TODOS los tramos del cauce (cabecera en abanico incluida)
 *   tienen lámina de agua real y restan una vida al entrar, tanto para
 *   el jugador como para los bots, con histéresis y una sola pérdida
 *   por entrada;
 * - que el mar no causa daño, la cubierta del puente sigue siendo segura
 *   y, al retirar la colisión del puente real, sus ocupantes caen al
 *   cauce, pierden una vida (Death01) y reaparecen en su punto inicial.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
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

// Centro del cauce y línea central en coordenadas del mundo Three.js (las
// mismas constantes que `punto_rio` de herramientas/blender/jungla.py, con
// el eje Z invertido respecto a Blender).
const RIO_ORIGEN_X = -34;
const RIO_ORIGEN_Y = 24;
const RIO_VECTOR_X = 86;
const RIO_VECTOR_Y = -46;
const RIO_AMPLITUD = 8;
const RIO_OSCILACIONES = 2.6;

function puntoRio(t: number): readonly [number, number] {
  const largo = Math.hypot(RIO_VECTOR_X, RIO_VECTOR_Y);
  const px = -RIO_VECTOR_Y / largo;
  const py = RIO_VECTOR_X / largo;
  const bx = RIO_ORIGEN_X + RIO_VECTOR_X * t;
  const by = RIO_ORIGEN_Y + RIO_VECTOR_Y * t;
  const desvio =
    RIO_AMPLITUD *
    (Math.sin(t * Math.PI * RIO_OSCILACIONES) +
      0.4 * Math.sin(t * Math.PI * RIO_OSCILACIONES * 2.3 + 1.1));
  return [bx + px * desvio, -(by + py * desvio)];
}

function normalRio(t: number): readonly [number, number] {
  const dt = 0.002;
  const [x0, z0] = puntoRio(Math.max(0, t - dt));
  const [x1, z1] = puntoRio(Math.min(1, t + dt));
  const dx = x1 - x0;
  const dz = z1 - z0;
  const largo = Math.hypot(dx, dz) || 1;
  return [-dz / largo, dx / largo];
}

function vidasDe(estado: EstadoPartida, id: string): number {
  return estado.participantes.find((participante) => participante.id === id)?.vidas ?? -1;
}

describe('Geometría real del GLB: río, puente y reglas', () => {
  let escenario: Escenario;
  let alturaRio: ConsultaAlturaRio;
  let transitable: ConsultaTransitable;
  let suelo: ReturnType<typeof crearConsultaSuelo>;
  let tramoCubierta: { readonly x: number; readonly z: number };

  beforeAll(async () => {
    await RAPIER.init();
    escenario = await cargarEscenarioReal();
    alturaRio = crearConsultaAlturaRio(escenario);
    transitable = crearConsultaTransitable(escenario);
    suelo = crearConsultaSuelo(escenario);

    // Centro XZ del tramo central del puente real (cubierta sobre el río).
    const tramo = escenario
      .porTipo('puente')
      .find((elemento) => elemento.objeto.name === 'puente_tramo_02');
    if (tramo === undefined) {
      throw new Error('El GLB real no contiene la pieza puente_tramo_02.');
    }
    tramo.objeto.updateMatrixWorld(true);
    const caja = new THREE.Box3().setFromObject(tramo.objeto);
    const centro = caja.getCenter(new THREE.Vector3());
    tramoCubierta = { x: centro.x, z: centro.z };
  });

  it('exporta el río con subtipo semántico rio y mantiene el mar como agua', () => {
    // `cargarEscenarioReal` ya valida que todos los tipos estén en TIPOS_ELEMENTO.
    expect(escenario.porTipo('rio').length).toBeGreaterThan(0);
    expect(escenario.porTipo('agua').length).toBeGreaterThan(0);
    expect(new Set(escenario.elementos.map((elemento) => elemento.tipo))).toContain('rio');
    expect(new Set(escenario.elementos.map((elemento) => elemento.tipo))).toContain('agua');
  });

  it('la consulta del río da la altura real del cauce y null en mar, tierra y exterior', () => {
    // Centro del río junto al puente (t ≈ 0,45): lámina ≈ 0,355 m.
    const centro = alturaRio(2.58, 0.65);
    expect(centro).not.toBeNull();
    expect(centro).toBeGreaterThan(0.3);
    expect(centro).toBeLessThan(0.42);

    // Tramo aguas arriba (t ≈ 0,3): lámina ≈ 0,443 m.
    const arriba = alturaRio(-5.13, -15.93);
    expect(arriba).not.toBeNull();
    expect(arriba).toBeGreaterThan(0.42);
    expect(arriba).toBeLessThan(0.47);

    // Tramo cercano a la desembocadura (t ≈ 0,8): lámina ≈ 0,148 m.
    const abajo = alturaRio(35.12, 12.2);
    expect(abajo).not.toBeNull();
    expect(abajo).toBeGreaterThan(0.1);
    expect(abajo).toBeLessThan(0.2);
    expect(abajo).toBeLessThan(arriba as number);

    // Mar (tipo 'agua'), tierra y exterior no pertenecen a la malla del río.
    expect(alturaRio(100, 0)).toBeNull();
    expect(alturaRio(-9, 20)).toBeNull();
    expect(alturaRio(0, 200)).toBeNull();
  });

  it('la transitabilidad real bloquea río, mar y exterior y permite cubierta y apariciones', () => {
    // Aparición del jugador y de todos los bots CPU: tierra pisable.
    expect(transitable(0, -1.5)).toBe(true);
    for (const aparicion of CONFIG.bots.aparicionesCpu) {
      expect(transitable(aparicion.x, aparicion.z)).toBe(true);
    }

    // Cubierta del puente sobre el río: pisable (con piso continuo bajo los tablones).
    for (const [x, z] of [
      [1.08, 0.65],
      [2.58, 1.15],
      [3.08, 0.15],
      [4.08, -0.35],
    ] as const) {
      expect(transitable(x, z)).toBe(true);
    }

    // Cauce del río fuera del puente, mar y exterior: no transitables para bots.
    expect(transitable(-5.13, -15.93)).toBe(false);
    expect(transitable(35.12, 12.2)).toBe(false);
    expect(transitable(100, 0)).toBe(false);
    expect(transitable(0, 200)).toBe(false);
  });

  it('cruzar la cubierta no dispara el peligro y caer al río en el mismo XZ sí', () => {
    const x = 2.58;
    const z = 1.15;
    const superficie = alturaRio(x, z);
    expect(superficie).not.toBeNull();
    const superficieRio = superficie as number;

    const detector = new DetectorRio(alturaRio);
    // Pies sobre la cubierta del puente (cota ≈ 2,23 m).
    const piesCubierta = { x, y: 2.23, z };
    // Recorrido por la cubierta en varios puntos del puente.
    for (const [px, pz] of [
      [1.08, 0.65],
      [2.58, 1.15],
      [3.08, 0.15],
      [4.08, -0.35],
    ] as const) {
      expect(detector.actualizar('jugador', { x: px, y: 2.23, z: pz })).toBe(false);
    }
    expect(detector.estaDentro('jugador')).toBe(false);

    // Caer al río en el mismo XZ: los pies alcanzan la lámina de agua.
    expect(detector.actualizar('jugador', { x, y: superficieRio, z })).toBe(true);
    expect(detector.estaDentro('jugador')).toBe(true);

    // Permanecer en el cauce no repite el suceso.
    expect(detector.actualizar('jugador', { x, y: superficieRio, z })).toBe(false);
    expect(detector.actualizar('jugador', { x, y: superficieRio - 0.3, z })).toBe(false);

    // Volver a la cubierta sale del río; caer de nuevo genera otro suceso.
    expect(detector.actualizar('jugador', piesCubierta)).toBe(false);
    expect(detector.estaDentro('jugador')).toBe(false);
    expect(detector.actualizar('jugador', { x, y: superficieRio, z })).toBe(true);

    // Pies sumergidos: un detector que mirase el CENTRO de la cápsula
    // (pies + alto/2) no detectaría el agua, porque quedaría por encima
    // de la superficie y del margen de entrada.
    const piesSumergidos = superficieRio - 0.3;
    const centroCapsula = piesSumergidos + CONFIG.jugador.alto / 2;
    expect(centroCapsula).toBeGreaterThan(superficieRio + CONFIG.rio.margenEntrada);
    expect(detector.actualizar('otro', { x, y: piesSumergidos, z })).toBe(true);

    // En el mar (sin malla de río) y en tierra, aunque los pies estén
    // bajos, el peligro de río no se dispara.
    expect(detector.actualizar('enMar', { x: 100, y: 0, z: 0 })).toBe(false);
    expect(detector.actualizar('enTierra', { x: -9, y: -5, z: 20 })).toBe(false);
  });

  it('en la geometría real una caída resta 1 vida y quedarse en el río no resta más', () => {
    let estado = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const detector = new DetectorRio(alturaRio);
    const x = 2.58;
    const z = 1.15;
    const superficie = alturaRio(x, z) as number;

    /** Simula main.ts: jugador en (x, y, z), el resto en tierra segura. */
    const paso = (pies: { readonly x: number; readonly y: number; readonly z: number }) => {
      const sucesos: Suceso[] = [];
      for (const p of estado.participantes) {
        if (p.eliminado) {
          continue;
        }
        const posicion = p.id === 'jugador' ? pies : { x: 100, y: 10, z: 0 };
        if (detector.actualizar(p.id, posicion)) {
          sucesos.push({ tipo: 'peligro', participante: p.id, peligro: 'rio' });
        }
      }
      const resultado = actualizarPartida(estado, sucesos);
      estado = resultado.estado;
      return resultado.efectos;
    };
    const vidasJugador = (): number =>
      estado.participantes.find((p) => p.id === 'jugador')?.vidas ?? -1;

    // Cruzar la cubierta: sin efectos ni pérdida de vida.
    expect(paso({ x, y: 2.23, z })).toEqual([]);
    expect(vidasJugador()).toBe(CONFIG.reglas.vidasIniciales);

    // Caer al río: una vida menos y efecto perderVida con peligro 'rio'.
    const efectosCaida = paso({ x, y: superficie, z });
    expect(vidasJugador()).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(efectosCaida).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
    });

    // Seguir dentro del cauce no vuelve a restar vida.
    expect(paso({ x, y: superficie - 0.2, z })).toEqual([]);
    expect(vidasJugador()).toBe(CONFIG.reglas.vidasIniciales - 1);
  });

  it('todos los tramos del cauce tienen lámina real y cada entrada resta una vida', () => {
    const tramos = [
      0.02, 0.05, 0.08, 0.12, 0.16, 0.2, 0.25, 0.33, 0.4, 0.47, 0.55, 0.63, 0.72, 0.8, 0.86,
    ] as const;
    const laterales = [-2.8, 0, 2.8] as const;

    for (const t of tramos) {
      const [centroX, centroZ] = puntoRio(t);
      const [nx, nz] = normalRio(t);
      for (const lateral of laterales) {
        const x = centroX + nx * lateral;
        const z = centroZ + nz * lateral;
        const superficie = alturaRio(x, z);
        expect(superficie, `sin lámina en t=${t}, lateral=${lateral}`).not.toBeNull();
        if (superficie === null) {
          continue;
        }
        // El nivel desciende de forma lineal desde la cabecera (0,62) hasta
        // la desembocadura (0,03), con una tolerancia amplia por la rejilla.
        expect(superficie).toBeGreaterThan(0.1);
        expect(superficie).toBeLessThan(0.63);
        expect(superficie).toBeCloseTo(0.62 + (0.03 - 0.62) * t, 1);

        const detector = new DetectorRio(alturaRio);
        expect(
          detector.actualizar('jugador', {
            x,
            y: superficie + CONFIG.rio.margenSalida + 0.1,
            z,
          }),
        ).toBe(false);
        expect(detector.estaDentro('jugador')).toBe(false);
        expect(detector.actualizar('jugador', { x, y: superficie, z })).toBe(true);
        expect(detector.estaDentro('jugador')).toBe(true);
        // Permanecer dentro (aunque los pies bajen o suban sin superar el
        // margen de salida) no repite el suceso.
        expect(detector.actualizar('jugador', { x, y: superficie - 0.35, z })).toBe(false);
        expect(
          detector.actualizar('jugador', {
            x,
            y: superficie + CONFIG.rio.margenSalida,
            z,
          }),
        ).toBe(false);

        const partida = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
        const resultado = actualizarPartida(partida, [
          { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
        ]);
        expect(resultado.efectos).toContainEqual({
          tipo: 'perderVida',
          participante: 'jugador',
          peligro: 'rio',
          vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
        });
      }
    }
  }, 20_000);

  it('la cabecera en abanico del río está cubierta y también resta una vida', () => {
    const puntos: Array<readonly [number, number]> = [
      [-33.4, -26.4],
      [-34, -26.4],
      [-33.6, -27],
      [-33.2, -27.4],
    ];

    // Muestra radial del abanico semicircular detrás de la primera fila.
    const [centroX, centroZ] = puntoRio(0);
    const [nx, nz] = normalRio(0);
    const [fila1X, fila1Z] = puntoRio(1 / 63);
    const largoFila = Math.hypot(fila1X - centroX, fila1Z - centroZ);
    const avanceX = (fila1X - centroX) / largoFila;
    const avanceZ = (fila1Z - centroZ) / largoFila;
    for (const radio of [0, 1, 2, 3, 4]) {
      for (const grados of [0, 45, 90, 135, 180]) {
        if (radio === 0 && grados !== 0) {
          continue;
        }
        const angulo = (grados * Math.PI) / 180;
        const dirX = nx * Math.cos(angulo) - avanceX * Math.sin(angulo);
        const dirZ = nz * Math.cos(angulo) - avanceZ * Math.sin(angulo);
        puntos.push([centroX + dirX * radio, centroZ + dirZ * radio]);
      }
    }

    let puntosEnCuenca = 0;
    for (const [x, z] of puntos) {
      const superficie = alturaRio(x, z);
      expect(superficie, `sin lámina en cabecera (${x}, ${z})`).not.toBeNull();
      if (superficie === null) {
        continue;
      }
      expect(superficie).toBeCloseTo(0.62, 2);

      const piso = suelo(x, z, 0);
      if (piso !== null && piso >= superficie + CONFIG.transitable.margenAgua) {
        // Orilla por encima de la lámina: sigue siendo tierra pisable.
        expect(transitable(x, z)).toBe(true);
        continue;
      }
      if (piso === null || piso >= superficie) {
        // Borde justo entre el lecho y la orilla (margen de agua): no
        // forma parte de la cuenca sumergida.
        continue;
      }

      // Punto de la cuenca con el lecho bajo la lámina: el agua lo cubre,
      // los bots no pueden pisarlo y los pies dentro del agua restan vida.
      puntosEnCuenca++;
      expect(transitable(x, z)).toBe(false);
      const detector = new DetectorRio(alturaRio);
      expect(detector.actualizar('jugador', { x, y: Math.min(piso, superficie), z })).toBe(true);
      expect(detector.estaDentro('jugador')).toBe(true);
      expect(detector.actualizar('jugador', { x, y: superficie - 0.3, z })).toBe(false);

      const partida = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
      const resultado = actualizarPartida(partida, [
        { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
      ]);
      expect(resultado.efectos).toContainEqual({
        tipo: 'perderVida',
        participante: 'jugador',
        peligro: 'rio',
        vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
      });
    }
    // Los cuatro puntos de cabecera reportados y el centro/radio interior
    // del abanico son cuenca real sumergida (no solo proyección de malla).
    expect(puntosEnCuenca).toBeGreaterThanOrEqual(8);
  }, 20_000);

  it('jugador y bots reciben el daño del río de forma independiente y una vez por entrada', () => {
    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'participante-1', tipo: 'cpu' },
      ],
    });
    const detector = new DetectorRio(alturaRio);
    const posicionSegura: Coordenadas = { x: 100, y: 10, z: 0 };
    const posiciones = new Map<string, Coordenadas>();
    for (const participante of estado.participantes) {
      posiciones.set(participante.id, posicionSegura);
    }

    const paso = (cambios: Record<string, Coordenadas>): readonly Efecto[] => {
      for (const [id, pies] of Object.entries(cambios)) {
        posiciones.set(id, pies);
      }
      const sucesos: Suceso[] = [];
      for (const participante of estado.participantes) {
        if (participante.eliminado) {
          continue;
        }
        const pies = posiciones.get(participante.id);
        if (pies === undefined) {
          continue;
        }
        if (detector.actualizar(participante.id, pies)) {
          sucesos.push({
            tipo: 'peligro',
            participante: participante.id,
            peligro: 'rio',
          });
        }
      }
      const resultado = actualizarPartida(estado, sucesos);
      estado = resultado.estado;
      return resultado.efectos;
    };

    const puntoEnRio = (t: number, lateral: number, desnivel = 0): Coordenadas => {
      const [centroX, centroZ] = puntoRio(t);
      const [nx, nz] = normalRio(t);
      const x = centroX + nx * lateral;
      const z = centroZ + nz * lateral;
      const superficie = alturaRio(x, z);
      if (superficie === null) {
        throw new Error(`Punto de río sin lámina en t=${t}, lateral=${lateral}.`);
      }
      return { x, y: superficie + desnivel, z };
    };

    expect(paso({})).toEqual([]);

    // El jugador entra en un tramo: solo él pierde una vida.
    expect(paso({ jugador: puntoEnRio(0.12, 2.8) })).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
    });
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(vidasDe(estado, 'participante-1')).toBe(CONFIG.reglas.vidasIniciales);
    expect(vidasDe(estado, 'participante-2')).toBe(CONFIG.reglas.vidasIniciales);

    // Desplazarse dentro del cauce (incluso por debajo de la lámina) no
    // genera una nueva pérdida de vida.
    expect(paso({ jugador: puntoEnRio(0.33, -2.8, -0.35) })).toEqual([]);
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 1);

    // Un bot entra en otro tramo: pierde una vida sin afectar al jugador.
    expect(paso({ 'participante-1': puntoEnRio(0.72, 2.8) })).toContainEqual({
      tipo: 'perderVida',
      participante: 'participante-1',
      peligro: 'rio',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
    });
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(vidasDe(estado, 'participante-1')).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(vidasDe(estado, 'participante-2')).toBe(CONFIG.reglas.vidasIniciales);

    // El jugador sale a tierra segura y vuelve a entrar en el mismo paso en
    // que el segundo bot entra por su cuenta: dos daños independientes.
    expect(paso({ jugador: posicionSegura })).toEqual([]);
    expect(detector.estaDentro('jugador')).toBe(false);
    const efectosSimultaneos = paso({
      jugador: puntoEnRio(0.05, 0),
      'participante-2': puntoEnRio(0.8, -2.8),
    });
    expect(efectosSimultaneos).toHaveLength(2);
    expect(efectosSimultaneos).toEqual(
      expect.arrayContaining([
        {
          tipo: 'perderVida',
          participante: 'jugador',
          peligro: 'rio',
          vidasRestantes: CONFIG.reglas.vidasIniciales - 2,
        },
        {
          tipo: 'perderVida',
          participante: 'participante-2',
          peligro: 'rio',
          vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
        },
      ]),
    );
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 2);
    expect(vidasDe(estado, 'participante-1')).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(vidasDe(estado, 'participante-2')).toBe(CONFIG.reglas.vidasIniciales - 1);
  });

  it('respeta la histéresis actual en la geometría real del río', () => {
    const x = 2.58;
    const z = 1.15;
    const superficie = alturaRio(x, z);
    expect(superficie).not.toBeNull();
    if (superficie === null) {
      return;
    }
    const entrada = CONFIG.rio.margenEntrada;
    const salida = CONFIG.rio.margenSalida;
    expect(salida).toBeGreaterThan(entrada);

    let estado = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const detector = new DetectorRio(alturaRio);
    const paso = (y: number): readonly Efecto[] => {
      const sucesos: Suceso[] = [];
      if (detector.actualizar('jugador', { x, y, z })) {
        sucesos.push({ tipo: 'peligro', participante: 'jugador', peligro: 'rio' });
      }
      const resultado = actualizarPartida(estado, sucesos);
      estado = resultado.estado;
      return resultado.efectos;
    };

    // Por encima del margen de entrada no se detecta entrada.
    expect(paso(superficie + salida + 0.05)).toEqual([]);
    expect(detector.estaDentro('jugador')).toBe(false);
    expect(paso(superficie + entrada + 0.001)).toEqual([]);
    expect(detector.estaDentro('jugador')).toBe(false);
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales);

    // Entrar justo en el umbral (<= margenEntrada) dispara una sola vez.
    expect(paso(superficie + entrada)).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
    });
    expect(detector.estaDentro('jugador')).toBe(true);
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 1);

    // Oscilar entre ambos márgenes (sin superar margenSalida) mantiene
    // dentro al participante y no repite el daño.
    for (const y of [
      superficie + entrada + 0.01,
      superficie + (entrada + salida) / 2,
      superficie + salida,
      superficie - 0.4,
    ]) {
      expect(paso(y)).toEqual([]);
      expect(detector.estaDentro('jugador')).toBe(true);
      expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 1);
    }

    // Superar margenSalida saca del río; volver a bajar hasta el margen de
    // entrada genera una segunda entrada (y una segunda vida perdida).
    expect(paso(superficie + salida + 0.001)).toEqual([]);
    expect(detector.estaDentro('jugador')).toBe(false);
    expect(paso(superficie + entrada + 0.001)).toEqual([]);
    expect(detector.estaDentro('jugador')).toBe(false);
    expect(paso(superficie)).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'rio',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 2,
    });
    expect(detector.estaDentro('jugador')).toBe(true);
    expect(vidasDe(estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales - 2);
  });

  it('el salvavidas adquirido protege del río sin consumirse ni restar vida', () => {
    const estadoInicial = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const adquisicion = actualizarPartida(estadoInicial, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'salvavidas' },
    ]);
    expect(adquisicion.efectos).toContainEqual({
      tipo: 'adquirido',
      participante: 'jugador',
      objeto: 'salvavidas',
    });
    expect(
      adquisicion.estado.participantes.find((p) => p.id === 'jugador')?.protectores,
    ).toContain('salvavidas');

    const x = 2.58;
    const z = 1.15;
    const superficie = alturaRio(x, z);
    expect(superficie).not.toBeNull();
    if (superficie === null) {
      return;
    }
    const detector = new DetectorRio(alturaRio);
    expect(detector.actualizar('jugador', { x, y: superficie, z })).toBe(true);

    const resultado = actualizarPartida(adquisicion.estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'rio' },
    ]);
    expect(resultado.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'salvavidas', peligro: 'rio' },
    ]);
    const tras = resultado.estado.participantes.find((p) => p.id === 'jugador');
    expect(tras?.vidas).toBe(CONFIG.reglas.vidasIniciales);
    expect(tras?.eliminado).toBe(false);
    expect(tras?.protectores).toContain('salvavidas');
  });

  it('el mar no dispara el peligro de río aunque los pies estén sumergidos', () => {
    const puntosMar = [
      { x: -47, z: -1.5 },
      { x: -46.5, z: -1.5 },
      { x: -48, z: -1.5 },
      { x: 100, z: 0 },
      { x: 0, z: 200 },
    ] as const;
    const detector = new DetectorRio(alturaRio);
    const sucesos: Suceso[] = [];
    for (const { x, z } of puntosMar) {
      expect(alturaRio(x, z)).toBeNull();
      const fondo = suelo(x, z, -10) ?? -1;
      const pies = { x, y: fondo - 0.1, z };
      expect(pies.y).toBeLessThan(0);
      if (detector.actualizar('jugador', pies)) {
        sucesos.push({ tipo: 'peligro', participante: 'jugador', peligro: 'rio' });
      }
      expect(detector.estaDentro('jugador')).toBe(false);
    }
    expect(sucesos).toEqual([]);

    const partida = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const resultado = actualizarPartida(partida, sucesos);
    expect(resultado.efectos).toEqual([]);
    expect(vidasDe(resultado.estado, 'jugador')).toBe(CONFIG.reglas.vidasIniciales);
  });

  it('la cubierta real del puente sobre el río sigue siendo segura', () => {
    const detector = new DetectorRio(alturaRio);
    for (const [x, z] of [
      [1.08, 0.65],
      [2.58, 1.15],
      [3.08, 0.15],
      [4.08, -0.35],
    ] as const) {
      const superficie = alturaRio(x, z);
      expect(superficie).not.toBeNull();
      const cotaCubierta = suelo(x, z, 3);
      expect(cotaCubierta).not.toBeNull();
      if (superficie === null || cotaCubierta === null) {
        continue;
      }
      expect(cotaCubierta).toBeGreaterThan(superficie + CONFIG.rio.margenSalida);
      expect(detector.actualizar('jugador', { x, y: cotaCubierta, z })).toBe(false);
      expect(detector.estaDentro('jugador')).toBe(false);
    }
  });

  it('al caer el puente jugador y bot caen al río, pierden una vida y reaparecen en su punto inicial', async () => {
    const PASO = CONFIG.bucle.paso;
    for (const rol of ['jugador', 'bot'] as const) {
      const id = rol === 'jugador' ? 'jugador' : 'participante-1';
      let aparicion: Coordenadas;
      if (rol === 'jugador') {
        aparicion = { x: 0, y: suelo(0, -1.5, 0) ?? 0, z: -1.5 };
      } else {
        const punto = CONFIG.bots.aparicionesCpu[0];
        if (punto === undefined) {
          throw new Error('No hay punto de aparición configurado para el bot.');
        }
        aparicion = { x: punto.x, y: suelo(punto.x, punto.z, 0) ?? 0, z: punto.z };
      }
      // El punto inicial es seguro: o queda fuera de la malla del río o,
      // como el del jugador, está por encima del margen de salida.
      const superficieAparicion = alturaRio(aparicion.x, aparicion.z);
      if (superficieAparicion !== null) {
        expect(aparicion.y).toBeGreaterThan(superficieAparicion + CONFIG.rio.margenSalida);
      }
      expect(transitable(aparicion.x, aparicion.z)).toBe(true);

      let estado = crearPartida({
        participantes: [
          { id: 'jugador', tipo: 'humano' },
          { id: 'participante-1', tipo: 'cpu' },
        ],
      });
      const detector = new DetectorRio(alturaRio);
      const fisica = await crearMundoFisico(escenario);
      const cotaCubierta = suelo(tramoCubierta.x, tramoCubierta.z, 3);
      expect(cotaCubierta).not.toBeNull();
      if (cotaCubierta === null) {
        continue;
      }
      const control = crearControladorPersonaje(fisica.mundo, {
        x: tramoCubierta.x,
        y: cotaCubierta,
        z: tramoCubierta.z,
      });
      fisica.mundo.timestep = PASO;
      fisica.mundo.step();

      // Asentar al personaje sobre la cubierta real del puente.
      for (let i = 0; i < 30; i++) {
        control.desplazar({ x: 0, y: 0, z: 0 }, PASO);
        fisica.mundo.timestep = PASO;
        fisica.mundo.step();
      }
      expect(control.enSuelo).toBe(true);
      const superficieBajoPuente = alturaRio(control.posicion.x, control.posicion.z);
      expect(superficieBajoPuente).not.toBeNull();
      if (superficieBajoPuente === null) {
        continue;
      }
      expect(control.posicion.y).toBeGreaterThan(superficieBajoPuente + CONFIG.rio.margenSalida);
      expect(detector.actualizar(id, control.posicion)).toBe(false);
      expect(detector.estaDentro(id)).toBe(false);

      let muertesDeath01 = 0;
      const ciclo = new CicloVida({
        aparicion,
        alIniciarMuerte: () => {
          muertesDeath01++;
        },
        reubicar: (posicion) => {
          control.reubicar(posicion);
        },
      });
      expect(ciclo.estado).toBe('activo');
      expect(fisica.piezasPuente.length).toBeGreaterThan(0);

      // El terremoto retira la colisión de todas las piezas del puente.
      for (const pieza of fisica.piezasPuente) {
        pieza.desactivar();
      }

      let posicionCaida: Coordenadas | null = null;
      for (let i = 0; i < 240 && !ciclo.bloqueado; i++) {
        control.desplazar({ x: 0, y: 0, z: 0 }, PASO);
        fisica.mundo.timestep = PASO;
        fisica.mundo.step();
        const pies = control.posicion;

        const sucesos: Suceso[] = [];
        for (const participante of estado.participantes) {
          if (participante.eliminado) {
            continue;
          }
          const posicion =
            participante.id === id ? pies : ({ x: 100, y: 10, z: 0 } as const);
          if (detector.actualizar(participante.id, posicion)) {
            sucesos.push({
              tipo: 'peligro',
              participante: participante.id,
              peligro: 'rio',
            });
          }
        }
        const resultado = actualizarPartida(estado, sucesos);
        estado = resultado.estado;
        for (const efecto of resultado.efectos) {
          if (efecto.tipo !== 'perderVida' || efecto.participante !== id) {
            continue;
          }
          expect(efecto.peligro).toBe('rio');
          expect(efecto.vidasRestantes).toBe(CONFIG.reglas.vidasIniciales - 1);
          expect(ciclo.iniciarMuerte(efecto.vidasRestantes === 0)).toBe(true);
        }
        if (detector.estaDentro(id) && posicionCaida === null) {
          const superficie = alturaRio(pies.x, pies.z);
          expect(superficie).not.toBeNull();
          if (superficie !== null) {
            expect(pies.y).toBeLessThanOrEqual(superficie + CONFIG.rio.margenEntrada);
          }
          posicionCaida = pies;
        }
      }

      expect(posicionCaida, `el ${rol} debe caer al cauce`).not.toBeNull();
      expect(posicionCaida?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(superficieBajoPuente);
      expect(ciclo.estado).toBe('muriendo');
      expect(ciclo.bloqueado).toBe(true);
      expect(ciclo.puedeRecibirDano).toBe(false);
      expect(muertesDeath01).toBe(1);
      expect(vidasDe(estado, id)).toBe(CONFIG.reglas.vidasIniciales - 1);
      expect(vidasDe(estado, 'participante-2')).toBe(CONFIG.reglas.vidasIniciales);

      // Mientras dura Death01 no se acepta una segunda muerte.
      expect(ciclo.iniciarMuerte(false)).toBe(false);
      expect(muertesDeath01).toBe(1);
      expect(vidasDe(estado, id)).toBe(CONFIG.reglas.vidasIniciales - 1);

      // Fin de Death01: reaparición exacta en el punto inicial.
      ciclo.notificarClipTerminado('Death01');
      expect(ciclo.actualizar()).toBe(true);
      expect(ciclo.estado).toBe('activo');
      expect(ciclo.puedeRecibirDano).toBe(true);
      expect(control.posicion).toEqual(aparicion);
      expect(muertesDeath01).toBe(1);
      fisica.mundo.timestep = PASO;
      fisica.mundo.step();

      // Ya en tierra firme, el detector sale del río y no resta más vidas.
      const sucesosReaparicion: Suceso[] = [];
      for (const participante of estado.participantes) {
        if (participante.eliminado) {
          continue;
        }
        const posicion =
          participante.id === id ? control.posicion : ({ x: 100, y: 10, z: 0 } as const);
        if (detector.actualizar(participante.id, posicion)) {
          sucesosReaparicion.push({
            tipo: 'peligro',
            participante: participante.id,
            peligro: 'rio',
          });
        }
      }
      expect(sucesosReaparicion).toEqual([]);
      const resultadoReaparicion = actualizarPartida(estado, sucesosReaparicion);
      expect(resultadoReaparicion.efectos).toEqual([]);
      expect(detector.estaDentro(id)).toBe(false);
      expect(vidasDe(estado, id)).toBe(CONFIG.reglas.vidasIniciales - 1);
    }
  }, 60_000);
});
