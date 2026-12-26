import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearMundoFisico } from '../fisica/mundo';
import { crearControladorPersonaje } from '../jugador/control';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Suceso } from '../reglas/partida';
import { DetectorRio } from './deteccionRio';
import { TIPOS_ELEMENTO } from './escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import { crearConsultaAlturaRio } from './rio';
import type { ConsultaAlturaRio } from './rio';
import { crearConsultaSuelo } from './suelo';
import { crearConsultaTransitable, crearConsultaZonaJugable } from './transitable';
import type { ConsultaTransitable, ConsultaZonaJugable } from './transitable';

/*
 * Pruebas de integración del límite invisible del mar con la GEOMETRÍA
 * REAL de public/modelos/jungla.glb y Rapier:
 *
 * - la zona jugable incluye tierra, cubierta del puente, cauce del río
 *   y mar poco profundo hasta la profundidad máxima; el mar más profundo
 *   y el exterior quedan fuera;
 * - estar en el mar no dispara el peligro del río ni resta vidas (el mar
 *   NO hace daño); el tsunami sigue siendo un peligro independiente que
 *   sí resta vidas;
 * - el jugador puede caminar dentro del agua hasta la barrera invisible
 *   y no puede avanzar más allá de la profundidad permitida.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

const PASO = CONFIG.bucle.paso;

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

describe('Límite invisible del mar con geometría real', () => {
  let escenario: Escenario;
  let zonaJugable: ConsultaZonaJugable;
  let transitable: ConsultaTransitable;
  let alturaRio: ConsultaAlturaRio;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    zonaJugable = crearConsultaZonaJugable(escenario);
    transitable = crearConsultaTransitable(escenario);
    alturaRio = crearConsultaAlturaRio(escenario);
  }, 60000);

  it('permite tierra, puente, río y mar poco profundo y bloquea mar profundo y exterior', () => {
    // Apariciones del jugador y bots: dentro de la zona jugable.
    expect(zonaJugable(0, -1.5)).toBe(true);
    expect(transitable(0, -1.5)).toBe(true);
    for (const aparicion of CONFIG.bots.aparicionesCpu) {
      expect(zonaJugable(aparicion.x, aparicion.z)).toBe(true);
    }

    // Cubierta del puente sobre el río.
    for (const [x, z] of [
      [1.08, 0.65],
      [2.58, 1.15],
      [3.08, 0.15],
      [4.08, -0.35],
    ] as const) {
      expect(zonaJugable(x, z)).toBe(true);
    }

    // Cauce del río: es zona jugable (su peligro es aparte, no el límite del mar).
    expect(zonaJugable(2.58, 0.65)).toBe(true);
    expect(zonaJugable(35.12, 12.2)).toBe(true);
    expect(zonaJugable(-5.13, -15.93)).toBe(true);
    expect(transitable(-5.13, -15.93)).toBe(false);

    // Costa oeste a z = -1,5: se puede vadear hasta la profundidad máxima
    // y el lecho más profundo queda fuera de la zona jugable.
    expect(zonaJugable(-46, -1.5)).toBe(true);
    expect(zonaJugable(-47, -1.5)).toBe(true);
    expect(zonaJugable(-47.5, -1.5)).toBe(false);
    expect(zonaJugable(-48, -1.5)).toBe(false);
    expect(zonaJugable(-50, -1.5)).toBe(false);

    // Mar profundo en otras costas y exterior de la malla del terreno.
    expect(zonaJugable(54, -1.5)).toBe(false);
    expect(zonaJugable(0, 56)).toBe(false);
    expect(zonaJugable(100, 0)).toBe(false);
    expect(zonaJugable(0, 200)).toBe(false);

    // La profundidad máxima es configurable.
    const zonaEstricta = crearConsultaZonaJugable(escenario, { profundidadMaxima: 0.2 });
    expect(zonaEstricta(-46, -1.5)).toBe(false);
    expect(zonaEstricta(0, -1.5)).toBe(true);
  });

  it('el mar no hace daño; el tsunami sí resta vidas como peligro independiente', () => {
    // Pies dentro del mar (columna oeste), sin malla de río: el detector
    // del río no se dispara ni siquiera en mar profundo.
    for (const [x, z] of [
      [-46, -1.5],
      [-48, -1.5],
      [54, -1.5],
    ] as const) {
      expect(alturaRio(x, z)).toBeNull();
    }

    const detector = new DetectorRio(alturaRio);
    let estado = crearPartida({ participantes: [{ id: 'jugador', tipo: 'humano' }] });
    const vidas = (): number =>
      estado.participantes.find((participante) => participante.id === 'jugador')?.vidas ?? -1;

    // Varios pasos en el mar: ningún suceso de peligro y las vidas intactas.
    for (let i = 0; i < 10; i++) {
      const sucesos: Suceso[] = [];
      if (detector.actualizar('jugador', { x: -46, y: -0.38, z: -1.5 })) {
        sucesos.push({ tipo: 'peligro', participante: 'jugador', peligro: 'rio' });
      }
      estado = actualizarPartida(estado, sucesos).estado;
    }
    expect(vidas()).toBe(CONFIG.reglas.vidasIniciales);

    // El tsunami sigue siendo un peligro independiente que resta una vida.
    const resultado = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'tsunami' },
    ]);
    estado = resultado.estado;
    expect(vidas()).toBe(CONFIG.reglas.vidasIniciales - 1);
    expect(resultado.efectos).toContainEqual({
      tipo: 'perderVida',
      participante: 'jugador',
      peligro: 'tsunami',
      vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
    });
  });

  it('el jugador vadea el mar hasta la barrera invisible y no puede avanzar más allá', async () => {
    const fisica = await crearMundoFisico(escenario);
    fisica.mundo.timestep = PASO;
    const suelo = crearConsultaSuelo(escenario);

    // Punto de la costa oeste, en tierra firme y con camino despejado
    // hacia el mar (x decreciente).
    const inicio = { x: -44, y: suelo(-44, -1.5, 0) ?? 0, z: -1.5 };
    const control = crearControladorPersonaje(fisica.mundo, inicio, {
      esZonaJugable: zonaJugable,
    });
    fisica.mundo.step();

    let entroEnElMar = false;
    for (let i = 0; i < 300; i++) {
      control.desplazar({ x: -0.04, y: 0, z: 0 }, PASO);
      fisica.mundo.step();
      if (control.posicion.y < 0) {
        entroEnElMar = true;
      }
    }

    // Llegó a caminar dentro del agua (pies por debajo del nivel del mar)
    // pero la barrera invisible lo detuvo antes del mar profundo.
    expect(entroEnElMar).toBe(true);
    expect(control.posicion.x).toBeLessThan(-46);
    expect(control.posicion.x).toBeGreaterThan(-47.5);
    expect(control.posicion.y).toBeLessThan(0);
    expect(zonaJugable(control.posicion.x, control.posicion.z)).toBe(true);
    // Un poco más allá del punto alcanzado ya no es zona jugable.
    expect(zonaJugable(control.posicion.x - 0.3, control.posicion.z)).toBe(false);
  }, 60000);
});
