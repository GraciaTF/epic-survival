import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { Esprint } from '../nucleo/esprint';
import { crearGeneradorAleatorio } from '../nucleo/aleatorio';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { Suceso } from '../reglas/partida';
import { crearConsultaAlturaRio } from '../mundo/rio';
import type { ConsultaAlturaRio } from '../mundo/rio';
import { crearConsultaSuelo } from '../mundo/suelo';
import type { ConsultaSuelo } from '../mundo/suelo';
import { crearConsultaTransitable } from '../mundo/transitable';
import type { ConsultaTransitable } from '../mundo/transitable';
import { TIPOS_ELEMENTO } from '../mundo/escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from '../mundo/escenario';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import { Botas, sincronizarEsprintParticipantes } from './botas';
import { Casco } from './casco';
import { Salvavidas } from './salvavidas';
import { crearValidadorUbicacionBotas } from './ubicacionBotas';
import type { ValidadorUbicacionBotas } from './ubicacionBotas';
import { crearValidadorUbicacionCasco } from './ubicacionCasco';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';
import { VistaBotas } from './vistaBotas';
import { VistaCasco } from './vistaCasco';
import { VistaSalvavidas } from './vistaSalvavidas';

/*
 * Pruebas de integración de las botas de velocidad con la GEOMETRÍA REAL
 * de public/modelos/jungla.glb:
 * - el sorteo con semillas distintas produce ubicaciones válidas
 *   (terreno transitable, fuera de río, mar y cubierta del puente, con
 *   altura de terreno y holgura frente a obstáculos) y no siempre la
 *   misma;
 * - la misma semilla produce exactamente la misma ubicación;
 * - la recogida por jugador o por bot retira la vista de la escena, se
 *   convierte en inventario de las reglas; el inventario privado del
 *   portador las muestra y el HUD público no expone protectores;
 * - reiniciar la partida vuelve a sortear una ubicación válida;
 * - las botas conviven con el salvavidas y el casco en la misma partida
 *   con sus ubicaciones reales;
 * - el efecto sobre el esprint (5 → 3 s, duración 1,5 s) se aplica al
 *   jugador y a los bots según quién lleva las botas.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

function esTipoElemento(valor: unknown): valor is TipoElemento {
  return typeof valor === 'string' && (TIPOS_ELEMENTO as readonly string[]).includes(valor);
}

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

describe('Botas con la geometría real del GLB', () => {
  let escenario: Escenario;
  let transitable: ConsultaTransitable;
  let alturaRio: ConsultaAlturaRio;
  let suelo: ConsultaSuelo;
  let validador: ValidadorUbicacionBotas;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    transitable = crearConsultaTransitable(escenario);
    alturaRio = crearConsultaAlturaRio(escenario);
    suelo = crearConsultaSuelo(escenario);
    validador = crearValidadorUbicacionBotas(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
  });

  it('sortea ubicaciones válidas, distintas y reproducibles con la semilla', () => {
    const ubicaciones = new Set<string>();

    for (let semilla = 1; semilla <= 25; semilla++) {
      const botas = new Botas({
        limites: validador.limites,
        esUbicacionValida: validador.esValida,
        aleatorio: crearGeneradorAleatorio(semilla),
      });
      const { x, z } = botas.ubicacion;

      expect(validador.esValida(x, z)).toBe(true);
      expect(transitable(x, z)).toBe(true);
      expect(alturaRio(x, z)).toBeNull();
      expect(suelo(x, z, 0)).not.toBeNull();
      expect(validador.altura(x, z)).toBeGreaterThan(0.1);
      ubicaciones.add(`${x.toFixed(5)},${z.toFixed(5)}`);
    }
    expect(ubicaciones.size).toBeGreaterThan(5);

    // Misma semilla -> misma ubicación.
    const crear = (semilla: number) =>
      new Botas({
        limites: validador.limites,
        esUbicacionValida: validador.esValida,
        aleatorio: crearGeneradorAleatorio(semilla),
      }).ubicacion;
    expect(crear(20261225)).toEqual(crear(20261225));
  });

  it('rechaza río, mar, cubierta del puente y exterior en la geometría real', () => {
    expect(validador.esValida(2.58, 0.65)).toBe(false); // río
    expect(validador.esValida(2.58, 1.15)).toBe(false); // cubierta del puente sobre el río
    expect(validador.esValida(100, 0)).toBe(false); // mar
    expect(validador.esValida(0, 200)).toBe(false); // exterior
  });

  it('la recogida por un bot desaparece de la escena, llega al HUD y no protege de peligros', () => {
    const botas = new Botas({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(77),
    });
    const { x, z } = botas.ubicacion;
    const y = validador.altura(x, z);

    const escena = new THREE.Scene();
    const vista = new VistaBotas({ x, y, z });
    escena.add(vista.objeto);

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    // Paso 1: todos lejos; las botas siguen en la escena.
    const lejos = [
      { id: 'jugador', x: x + 20, z },
      { id: 'cpu-1', x, z: z + 20 },
      { id: 'cpu-2', x: x - 20, z: z - 20 },
    ];
    expect(botas.detectarRecogida(lejos)).toBeNull();
    expect(vista.disponible).toBe(true);
    expect(escena.children).toContain(vista.objeto);

    // Paso 2: el bot cpu-2 llega a las botas y las recoge.
    const recogido = botas.detectarRecogida([
      ...lejos.slice(0, 2),
      { id: 'cpu-2', x: x + 0.3, z: z - 0.3 },
    ]);
    expect(recogido).toBe('cpu-2');
    const sucesos: Suceso[] =
      recogido === null
        ? []
        : [{ tipo: 'adquirido', participante: recogido, objeto: 'botas' }];
    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);

    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;
    expect(estado.participantes.find((p) => p.id === 'cpu-2')?.protectores).toEqual([
      'botas',
    ]);
    const nombres = { jugador: 'Leñador', 'cpu-1': 'Boy Scout', 'cpu-2': 'Safari' };
    const hud = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(hud).not.toHaveProperty('portadorBotas');
    expect(hud.participantes.find((p) => p.id === 'cpu-2')?.descripcion).toBe(
      'Safari (CPU): 3 de 3 vidas',
    );
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-2', nombres }).objetos,
    ).toEqual(['botas']);

    // Las botas no protegen del río: pierde una vida y las conserva.
    const trasRio = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-2', peligro: 'rio' },
    ]);
    expect(trasRio.efectos).toEqual([
      {
        tipo: 'perderVida',
        participante: 'cpu-2',
        peligro: 'rio',
        vidasRestantes: CONFIG.reglas.vidasIniciales - 1,
      },
    ]);
    expect(trasRio.estado.participantes.find((p) => p.id === 'cpu-2')?.protectores).toEqual([
      'botas',
    ]);
    expect(
      crearVistaInventarioPrivado(trasRio.estado, { idJugador: 'cpu-2', nombres }).objetos,
    ).toEqual(['botas']);

    // Paso 3: ya retiradas, nadie más puede recogerlas.
    expect(botas.detectarRecogida([{ id: 'jugador', x, z }])).toBeNull();

    // Nueva partida: se vuelve a sortear una ubicación válida y disponible.
    const nueva = botas.reiniciarPartida();
    expect(validador.esValida(nueva.x, nueva.z)).toBe(true);
    expect(botas.disponible).toBe(true);
    expect(botas.portador).toBeNull();
  });

  it('también las puede recoger el jugador humano', () => {
    const botas = new Botas({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(99),
    });
    const { x, z } = botas.ubicacion;

    expect(
      botas.detectarRecogida([
        { id: 'jugador', x: x - 0.4, z: z + 0.4 },
        { id: 'cpu-1', x, z },
      ]),
    ).toBe('jugador');
    expect(botas.disponible).toBe(false);
    expect(botas.portador).toBe('jugador');
  });

  it('convive con el salvavidas y el casco con geometría real y sincroniza el esprint', () => {
    const validadorSalvavidas = crearValidadorUbicacionSalvavidas(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
    const validadorCasco = crearValidadorUbicacionCasco(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
    const botas = new Botas({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(123),
    });
    const salvavidas = new Salvavidas({
      limites: validadorSalvavidas.limites,
      esUbicacionValida: validadorSalvavidas.esValida,
      aleatorio: crearGeneradorAleatorio(456),
    });
    const casco = new Casco({
      limites: validadorCasco.limites,
      esUbicacionValida: validadorCasco.esValida,
      aleatorio: crearGeneradorAleatorio(789),
    });

    expect(validador.esValida(botas.ubicacion.x, botas.ubicacion.z)).toBe(true);
    expect(
      validadorSalvavidas.esValida(salvavidas.ubicacion.x, salvavidas.ubicacion.z),
    ).toBe(true);
    expect(validadorCasco.esValida(casco.ubicacion.x, casco.ubicacion.z)).toBe(true);

    const escena = new THREE.Scene();
    const vistaBotas = new VistaBotas({
      x: botas.ubicacion.x,
      y: validador.altura(botas.ubicacion.x, botas.ubicacion.z),
      z: botas.ubicacion.z,
    });
    const vistaSalvavidas = new VistaSalvavidas({
      x: salvavidas.ubicacion.x,
      y: validadorSalvavidas.altura(
        salvavidas.ubicacion.x,
        salvavidas.ubicacion.z,
      ),
      z: salvavidas.ubicacion.z,
    });
    const vistaCasco = new VistaCasco({
      x: casco.ubicacion.x,
      y: validadorCasco.altura(casco.ubicacion.x, casco.ubicacion.z),
      z: casco.ubicacion.z,
    });
    escena.add(vistaBotas.objeto, vistaSalvavidas.objeto, vistaCasco.objeto);

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    // Temporizadores reales como los de Entrada y Bot.
    const esprints = new Map<string, Esprint>([
      ['jugador', new Esprint()],
      ['cpu-1', new Esprint()],
      ['cpu-2', new Esprint()],
    ]);
    const sincronizar = (): void => {
      sincronizarEsprintParticipantes(estado, (participante, segundos) => {
        esprints.get(participante)?.fijarEsperaSprint(segundos);
      });
    };
    sincronizar();
    for (const esprint of esprints.values()) {
      expect(esprint.esperaConfigurada).toBe(CONFIG.entrada.esperaSprint);
    }

    // El jugador recoge las botas; cpu-1 el salvavidas; cpu-2 el casco.
    const recogeBotas = botas.detectarRecogida([
      { id: 'jugador', x: botas.ubicacion.x, z: botas.ubicacion.z },
      { id: 'cpu-1', x: salvavidas.ubicacion.x, z: salvavidas.ubicacion.z },
      { id: 'cpu-2', x: casco.ubicacion.x, z: casco.ubicacion.z },
    ]);
    const recogeSalvavidas = salvavidas.detectarRecogida([
      { id: 'cpu-1', x: salvavidas.ubicacion.x, z: salvavidas.ubicacion.z },
    ]);
    const recogeCasco = casco.detectarRecogida([
      { id: 'cpu-2', x: casco.ubicacion.x, z: casco.ubicacion.z },
    ]);
    expect(recogeBotas).toBe('jugador');
    expect(recogeSalvavidas).toBe('cpu-1');
    expect(recogeCasco).toBe('cpu-2');
    vistaBotas.retirar();
    vistaSalvavidas.retirar();
    vistaCasco.retirar();
    expect(escena.children).not.toContain(vistaBotas.objeto);
    expect(escena.children).not.toContain(vistaSalvavidas.objeto);
    expect(escena.children).not.toContain(vistaCasco.objeto);

    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'botas' },
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'salvavidas' },
      { tipo: 'adquirido', participante: 'cpu-2', objeto: 'casco' },
    ]).estado;
    sincronizar();

    const nombres = { jugador: 'Leñador', 'cpu-1': 'Boy Scout', 'cpu-2': 'Safari' };
    const hud = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(hud).not.toHaveProperty('portadorBotas');
    expect(hud).not.toHaveProperty('portadorSalvavidas');
    expect(hud).not.toHaveProperty('portadorCasco');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }).objetos,
    ).toEqual(['botas']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres }).objetos,
    ).toEqual(['salvavidas']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-2', nombres }).objetos,
    ).toEqual(['casco']);

    // Solo el jugador (portador de las botas) tiene la espera de 3 s.
    expect(esprints.get('jugador')?.esperaConfigurada).toBe(
      CONFIG.reglas.esperaSprintConBotas,
    );
    expect(esprints.get('cpu-1')?.esperaConfigurada).toBe(CONFIG.entrada.esperaSprint);
    expect(esprints.get('cpu-2')?.esperaConfigurada).toBe(CONFIG.entrada.esperaSprint);

    // Cada protector actúa en su ámbito: el salvavidas protege del río y
    // el casco del árbol (se consume); las botas siguen en el jugador.
    const protegidos = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'rio' },
      { tipo: 'peligro', participante: 'cpu-2', peligro: 'arbol' },
    ]);
    expect(protegidos.efectos).toEqual([
      { tipo: 'protegido', participante: 'cpu-1', por: 'salvavidas', peligro: 'rio' },
      { tipo: 'protegido', participante: 'cpu-2', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-2', objeto: 'casco' },
    ]);
    const hudFinal = crearVistaHud(protegidos.estado, { idJugador: 'jugador', nombres });
    expect(hudFinal).not.toHaveProperty('portadorBotas');
    expect(hudFinal).not.toHaveProperty('portadorSalvavidas');
    expect(hudFinal).not.toHaveProperty('portadorCasco');
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'jugador',
        nombres,
      }).objetos,
    ).toEqual(['botas']);
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'cpu-1',
        nombres,
      }).objetos,
    ).toEqual(['salvavidas']);
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'cpu-2',
        nombres,
      }).objetos,
    ).toEqual([]);

    // Nueva partida sin botas: todos vuelven a la espera de 5 s.
    estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });
    sincronizar();
    for (const esprint of esprints.values()) {
      expect(esprint.esperaConfigurada).toBe(CONFIG.entrada.esperaSprint);
    }
  });
});
