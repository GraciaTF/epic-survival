import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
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
import { Cofre } from './cofre';
import { crearValidadorUbicacionCofre } from './ubicacionCofre';
import type { ValidadorUbicacionCofre } from './ubicacionCofre';
import { VistaCasco } from './vistaCasco';
import { VistaCofre } from './vistaCofre';

/*
 * Pruebas de integración de los cofres con la GEOMETRÍA REAL de
 * public/modelos/jungla.glb:
 * - el sorteo con semillas distintas produce ubicaciones válidas
 *   (terreno transitable, fuera de río y mar, con altura de terreno y
 *   holgura frente a obstáculos) y no siempre la misma;
 * - la misma semilla produce exactamente la misma ubicación;
 * - el validador de cofres aplica los márgenes de `CONFIG.cofres`;
 * - rechaza río, mar, cubierta del puente y exterior;
 * - el primer contacto abre el cofre y revela el contenido; tras salir y
 *   volver a entrar se recoge, se retiran cofre y objeto de la escena y
 *   la recogida llega a las reglas, al inventario privado y al HUD;
 * - reiniciar la partida sortea una ubicación nueva válida y se puede
 *   recolocar la vista con el contenido oculto.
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

describe('Cofres con la geometría real del GLB', () => {
  let transitable: ConsultaTransitable;
  let alturaRio: ConsultaAlturaRio;
  let suelo: ConsultaSuelo;
  let validador: ValidadorUbicacionCofre;

  beforeAll(async () => {
    const escenario = await cargarEscenarioReal();
    transitable = crearConsultaTransitable(escenario);
    alturaRio = crearConsultaAlturaRio(escenario);
    suelo = crearConsultaSuelo(escenario);
    validador = crearValidadorUbicacionCofre(escenario, {
      transitable,
      alturaRio,
      suelo,
    });
  });

  it('sortea ubicaciones válidas, distintas y reproducibles con la semilla', () => {
    const ubicaciones = new Set<string>();

    for (let semilla = 1; semilla <= 25; semilla++) {
      const cofre = new Cofre({
        contenido: 'salvavidas',
        limites: validador.limites,
        esUbicacionValida: validador.esValida,
        aleatorio: crearGeneradorAleatorio(semilla),
      });
      const { x, z } = cofre.ubicacion;

      expect(validador.esValida(x, z)).toBe(true);
      expect(transitable(x, z)).toBe(true);
      expect(alturaRio(x, z)).toBeNull();
      expect(suelo(x, z, 0)).not.toBeNull();
      expect(validador.altura(x, z)).toBeGreaterThan(0.1);
      expect(cofre.estado).toBe('cerrado');
      expect(cofre.radio).toBe(CONFIG.cofres.radioContacto);
      ubicaciones.add(`${x.toFixed(5)},${z.toFixed(5)}`);
    }
    expect(ubicaciones.size).toBeGreaterThan(5);

    // Misma semilla -> misma ubicación.
    const crear = (semilla: number) =>
      new Cofre({
        contenido: 'casco',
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

  it('el primer contacto abre, el segundo tras salir y entrar recoge, y desaparecen cofre y objeto', () => {
    const cofre = new Cofre({
      contenido: 'casco',
      limites: validador.limites,
      esUbicacionValida: validador.esValida,
      aleatorio: crearGeneradorAleatorio(77),
    });
    const { x, z } = cofre.ubicacion;
    const posicion = { x, y: validador.altura(x, z), z };

    const escena = new THREE.Scene();
    const contenido = new VistaCasco(posicion);
    const vista = new VistaCofre(posicion, contenido);
    vista.colocarEn(escena, posicion);
    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.objeto);
    expect(vista.contenidoVisible).toBe(false);
    expect(cofre.estado).toBe('cerrado');

    let estado = crearPartida({
      participantes: [
        { id: 'jugador', tipo: 'humano' },
        { id: 'cpu-1', tipo: 'cpu' },
        { id: 'cpu-2', tipo: 'cpu' },
      ],
    });

    const lejos = [
      { id: 'jugador', x: x + 20, z },
      { id: 'cpu-1', x, z: z + 20 },
      { id: 'cpu-2', x: x - 20, z: z - 20 },
    ];
    // Paso 1: todos lejos; el cofre sigue cerrado y oculto.
    expect(cofre.actualizarContactos(lejos)).toBeNull();
    expect(vista.abierto).toBe(false);
    expect(vista.contenidoVisible).toBe(false);
    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.objeto);

    // Paso 2: el jugador entra en el radio: el cofre se abre y revela el
    // casco, pero todavía no se recoge.
    const abierto = cofre.actualizarContactos([
      { id: 'jugador', x: x + 0.3, z: z - 0.2 },
      lejos[1]!,
      lejos[2]!,
    ]);
    expect(abierto).toEqual({
      tipo: 'abierto',
      participante: 'jugador',
      contenido: 'casco',
    });
    vista.abrir();
    expect(cofre.estado).toBe('abierto');
    expect(cofre.portador).toBeNull();
    expect(vista.abierto).toBe(true);
    expect(vista.contenidoVisible).toBe(true);
    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.objeto);

    // Paso 3: el jugador permanece dentro; no se recoge.
    expect(
      cofre.actualizarContactos([
        { id: 'jugador', x: x + 0.1, z: z + 0.1 },
        lejos[1]!,
        lejos[2]!,
      ]),
    ).toBeNull();
    expect(cofre.estado).toBe('abierto');
    expect(cofre.disponible).toBe(true);

    // Paso 4: el jugador sale; el cofre sigue abierto.
    expect(cofre.actualizarContactos(lejos)).toBeNull();
    expect(cofre.estado).toBe('abierto');

    // Paso 5: un bot entra de nuevo: recoge el casco y se retiran cofre y
    // objeto de la escena.
    const recogido = cofre.actualizarContactos([
      lejos[0]!,
      { id: 'cpu-1', x, z: z + 0.2 },
      lejos[2]!,
    ]);
    expect(recogido).toEqual({
      tipo: 'recogido',
      participante: 'cpu-1',
      objeto: 'casco',
    });
    vista.retirar();

    expect(cofre.estado).toBe('recogido');
    expect(cofre.disponible).toBe(false);
    expect(cofre.portador).toBe('cpu-1');
    expect(escena.children).not.toContain(vista.objeto);
    expect(escena.children).not.toContain(contenido.objeto);
    expect(vista.objeto.visible).toBe(false);
    expect(contenido.objeto.visible).toBe(false);

    const sucesos: Suceso[] =
      recogido !== null && recogido.tipo === 'recogido'
        ? [
            {
              tipo: 'adquirido',
              participante: recogido.participante,
              objeto: recogido.objeto,
            },
          ]
        : [];
    const resultado = actualizarPartida(estado, sucesos);
    estado = resultado.estado;
    expect(resultado.efectos).toEqual([
      { tipo: 'adquirido', participante: 'cpu-1', objeto: 'casco' },
    ]);
    expect(
      estado.participantes.find((p) => p.id === 'cpu-1')?.protectores,
    ).toEqual(['casco']);

    const nombres = {
      jugador: 'Leñador',
      'cpu-1': 'Boy Scout',
      'cpu-2': 'Safari',
    };
    const hud = crearVistaHud(estado, { idJugador: 'jugador', nombres });
    expect(hud).not.toHaveProperty('portadorCasco');
    expect(hud.participantes.find((p) => p.id === 'cpu-1')?.descripcion).toBe(
      'Boy Scout (CPU): 3 de 3 vidas',
    );
    // El inventario privado del jugador local no revela el casco del bot;
    // el del propio portador sí lo muestra.
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'jugador', nombres }),
    ).toMatchObject({ objetos: [], vacio: true });
    expect(
      crearVistaInventarioPrivado(estado, { idJugador: 'cpu-1', nombres }).objetos,
    ).toEqual(['casco']);

    // Paso 6: ya retirado, nadie más puede recogerlo.
    expect(
      cofre.actualizarContactos([{ id: 'jugador', x, z }]),
    ).toBeNull();
    expect(cofre.estado).toBe('recogido');

    // Nueva partida: se sortea otra ubicación válida y la vista se
    // recoloca con el contenido oculto.
    const nueva = cofre.reiniciarPartida();
    expect(validador.esValida(nueva.x, nueva.z)).toBe(true);
    expect(cofre.estado).toBe('cerrado');
    expect(cofre.disponible).toBe(true);
    expect(cofre.portador).toBeNull();

    const nuevaPosicion = {
      x: nueva.x,
      y: validador.altura(nueva.x, nueva.z),
      z: nueva.z,
    };
    vista.colocarEn(escena, nuevaPosicion);
    expect(escena.children).toContain(vista.objeto);
    expect(escena.children).toContain(contenido.objeto);
    expect(vista.disponible).toBe(true);
    expect(vista.abierto).toBe(false);
    expect(vista.contenidoVisible).toBe(false);
    expect(contenido.objeto.visible).toBe(false);
  });
});
