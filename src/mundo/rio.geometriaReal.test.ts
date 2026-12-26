import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Suceso } from '../reglas/partida';
import { DetectorRio } from './deteccionRio';
import { TIPOS_ELEMENTO } from './escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import { crearConsultaAlturaRio } from './rio';
import type { ConsultaAlturaRio } from './rio';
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
 *   entrada.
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

describe('Geometría real del GLB: río, puente y reglas', () => {
  let escenario: Escenario;
  let alturaRio: ConsultaAlturaRio;
  let transitable: ConsultaTransitable;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    alturaRio = crearConsultaAlturaRio(escenario);
    transitable = crearConsultaTransitable(escenario);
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
});
