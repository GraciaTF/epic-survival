import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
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
import { Casco } from './casco';
import { Salvavidas } from './salvavidas';
import { crearValidadorUbicacionCasco } from './ubicacionCasco';
import type { ValidadorUbicacionCasco } from './ubicacionCasco';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';
import { VistaCasco } from './vistaCasco';
import { VistaSalvavidas } from './vistaSalvavidas';

/*
 * Pruebas de integración del casco con la GEOMETRÍA REAL de
 * public/modelos/jungla.glb:
 * - el sorteo con semillas distintas produce ubicaciones válidas
 *   (terreno transitable, fuera de río, mar y cubierta del puente, con
 *   altura de terreno y holgura frente a obstáculos) y no siempre la
 *   misma;
 * - la misma semilla produce exactamente la misma ubicación;
 * - la recogida por jugador o por bot retira la vista de la escena, se
 *   convierte en inventario de las reglas; el inventario privado del
 *   portador lo muestra y el HUD público no expone protectores;
 * - reiniciar la partida vuelve a sortear una ubicación válida;
 * - el casco y el salvavidas conviven en la misma partida con sus
 *   ubicaciones reales y protegen de sus peligros respectivos.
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

describe('Casco con la geometría real del GLB', () => {
  let escenario: Escenario;
  let transitable: ConsultaTransitable;
  let alturaRio: ConsultaAlturaRio;
  let suelo: ConsultaSuelo;
  let validador: ValidadorUbicacionCasco;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    transitable = crearConsultaTransitable(escenario);
    alturaRio = crearConsultaAlturaRio(escenario);
    suelo = crearConsultaSuelo(escenario);
    validador = crearValidadorUbicacionCasco(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
  });

  it('sortea ubicaciones válidas, distintas y reproducibles con la semilla', () => {
    const ubicaciones = new Set<string>();

    for (let semilla = 1; semilla <= 25; semilla++) {
      const casco = new Casco({
        limites: validador.limites,
        esUbicacionValida: validador.esValida,
        aleatorio: crearGeneradorAleatorio(semilla),
      });
      const { x, z } = casco.ubicacion;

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
      new Casco({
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

  it('la recogida por un bot desaparece de la escena, llega al HUD y se consume con un árbol', () => {
    const casco = new Casco({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(77),
    });
    const { x, z } = casco.ubicacion;
    const y = validador.altura(x, z);

    const escena = new THREE.Scene();
    const vista = new VistaCasco({ x, y, z });
    escena.add(vista.objeto);

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    // Paso 1: todos lejos; el casco sigue en la escena.
    const lejos = [
      { id: 'jugador', x: x + 20, z },
      { id: 'cpu-1', x, z: z + 20 },
      { id: 'cpu-2', x: x - 20, z: z - 20 },
    ];
    expect(casco.detectarRecogida(lejos)).toBeNull();
    expect(vista.disponible).toBe(true);
    expect(escena.children).toContain(vista.objeto);

    // Paso 2: el bot cpu-2 llega al casco y lo recoge.
    const recogido = casco.detectarRecogida([
      ...lejos.slice(0, 2),
      { id: 'cpu-2', x: x + 0.3, z: z - 0.3 },
    ]);
    expect(recogido).toBe('cpu-2');
    const sucesos: Suceso[] =
      recogido === null
        ? []
        : [{ tipo: 'adquirido', participante: recogido, objeto: 'casco' }];
    vista.retirar();

    expect(escena.children).not.toContain(vista.objeto);
    expect(vista.objeto.visible).toBe(false);

    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;
    expect(estado.participantes.find((p) => p.id === 'cpu-2')?.protectores).toEqual([
      'casco',
    ]);
    const nombres = { jugador: 'Leñador', 'cpu-1': 'Boy Scout', 'cpu-2': 'Safari' };
    const hud = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(hud).not.toHaveProperty('portadorCasco');
    expect(hud.participantes.find((p) => p.id === 'cpu-2')?.descripcion).toBe(
      'Safari (CPU): 3 de 3 vidas',
    );
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-2', nombres }).objetos,
    ).toEqual(['casco']);

    // Protección y consumo: el casco desaparece también del inventario privado.
    const trasArbol = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'cpu-2', peligro: 'arbol' },
    ]);
    expect(trasArbol.efectos).toEqual([
      { tipo: 'protegido', participante: 'cpu-2', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'cpu-2', objeto: 'casco' },
    ]);
    const hudTrasConsumo = crearVistaHud(trasArbol.estado, { idJugador: 'jugador', nombres });
    expect(hudTrasConsumo).not.toHaveProperty('portadorCasco');
    expect(
      crearVistaInventarioPrivado(trasArbol.estado, { idJugador: 'cpu-2', nombres }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(trasArbol.estado.participantes.find((p) => p.id === 'cpu-2')?.vidas).toBe(3);

    // Paso 3: ya retirado, nadie más puede recogerlo.
    expect(casco.detectarRecogida([{ id: 'jugador', x, z }])).toBeNull();

    // Nueva partida: se vuelve a sortear una ubicación válida y disponible.
    const nueva = casco.reiniciarPartida();
    expect(validador.esValida(nueva.x, nueva.z)).toBe(true);
    expect(casco.disponible).toBe(true);
    expect(casco.portador).toBeNull();
  });

  it('también lo puede recoger el jugador humano', () => {
    const casco = new Casco({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(99),
    });
    const { x, z } = casco.ubicacion;

    expect(
      casco.detectarRecogida([
        { id: 'jugador', x: x - 0.4, z: z + 0.4 },
        { id: 'cpu-1', x, z },
      ]),
    ).toBe('jugador');
    expect(casco.disponible).toBe(false);
    expect(casco.portador).toBe('jugador');
  });

  it('convive con el salvavidas en la misma partida con geometría real', () => {
    const validadorSalvavidas = crearValidadorUbicacionSalvavidas(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
    const casco = new Casco({
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(123),
    });
    const salvavidas = new Salvavidas({
      limites: validadorSalvavidas.limites,
      esUbicacionValida: validadorSalvavidas.esValida,
      aleatorio: crearGeneradorAleatorio(456),
    });

    expect(validador.esValida(casco.ubicacion.x, casco.ubicacion.z)).toBe(true);
    expect(
      validadorSalvavidas.esValida(salvavidas.ubicacion.x, salvavidas.ubicacion.z),
    ).toBe(true);

    const escena = new THREE.Scene();
    const vistaCasco = new VistaCasco({
      x: casco.ubicacion.x,
      y: validador.altura(casco.ubicacion.x, casco.ubicacion.z),
      z: casco.ubicacion.z,
    });
    const vistaSalvavidas = new VistaSalvavidas({
      x: salvavidas.ubicacion.x,
      y: validadorSalvavidas.altura(
        salvavidas.ubicacion.x,
        salvavidas.ubicacion.z,
      ),
      z: salvavidas.ubicacion.z,
    });
    escena.add(vistaCasco.objeto, vistaSalvavidas.objeto);

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    const recogeCasco = casco.detectarRecogida([
      { id: 'jugador', x: casco.ubicacion.x, z: casco.ubicacion.z },
    ]);
    const recogeSalvavidas = salvavidas.detectarRecogida([
      { id: 'cpu-1', x: salvavidas.ubicacion.x, z: salvavidas.ubicacion.z },
    ]);
    expect(recogeCasco).toBe('jugador');
    expect(recogeSalvavidas).toBe('cpu-1');
    vistaCasco.retirar();
    vistaSalvavidas.retirar();
    expect(escena.children).not.toContain(vistaCasco.objeto);
    expect(escena.children).not.toContain(vistaSalvavidas.objeto);

    estado = actualizarPartida(estado, [
      { tipo: 'adquirido', participante: 'jugador', objeto: 'casco' },
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'salvavidas' },
    ]).estado;

    const nombres = { jugador: 'Leñador', 'cpu-1': 'Boy Scout', 'cpu-2': 'Safari' };
    const hud = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(hud).not.toHaveProperty('portadorCasco');
    expect(hud).not.toHaveProperty('portadorSalvavidas');
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }).objetos,
    ).toEqual(['casco']);
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres }).objetos,
    ).toEqual(['salvavidas']);

    const protegidos = actualizarPartida(estado, [
      { tipo: 'peligro', participante: 'jugador', peligro: 'arbol' },
      { tipo: 'peligro', participante: 'cpu-1', peligro: 'rio' },
    ]);
    expect(protegidos.efectos).toEqual([
      { tipo: 'protegido', participante: 'jugador', por: 'casco', peligro: 'arbol' },
      { tipo: 'consumir', participante: 'jugador', objeto: 'casco' },
      { tipo: 'protegido', participante: 'cpu-1', por: 'salvavidas', peligro: 'rio' },
    ]);
    const hudFinal = crearVistaHud(protegidos.estado, { idJugador: 'jugador', nombres });
    expect(hudFinal).not.toHaveProperty('portadorCasco');
    expect(hudFinal).not.toHaveProperty('portadorSalvavidas');
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'jugador',
        nombres,
      }).objetos,
    ).toEqual([]);
    expect(
      crearVistaInventarioPrivado(protegidos.estado, {
        idJugador: 'cpu-1',
        nombres,
      }).objetos,
    ).toEqual(['salvavidas']);
  });
});
