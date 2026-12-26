import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearMundoFisico } from '../fisica/mundo';
import type { MundoFisico } from '../fisica/mundo';
import type { SacudidaCamara } from '../nucleo/camara';
import { TIPOS_ELEMENTO } from '../mundo/escenario';
import type {
  ElementoEscenario,
  Escenario,
  TipoElemento,
} from '../mundo/escenario';
import { crearEscenarioPeligros } from './escenarioPeligros';
import type { EscenarioPeligros } from './escenarioPeligros';
import type { ZonaTsunami } from './tsunami';
import type { ArbolCaidiblePeligro } from './tipos';
import { VistaSerpiente } from './vistaSerpiente';
import { VistaTerremoto } from './vistaTerremoto';
import { VistaTsunami } from './vistaTsunami';

/*
 * Pruebas de integración de los peligros de Epic Survival
 * (docs/diseno.md §3.5) con la GEOMETRÍA REAL de
 * public/modelos/jungla.glb, Rapier y las vistas Three.js:
 *
 * - el adaptador mide el centro y el radio de la isla sobre los vértices
 *   emergidos del terreno, extrae los 8 árboles caíbles reales (base en
 *   el tronco y altura total), la malla del mar (`agua_mar`) y las 7
 *   piezas del puente;
 * - el mundo físico crea un cuerpo retirable por cada árbol caíble y por
 *   cada pieza del puente, además del tronco en el colisionador base;
 * - `VistaTerremoto` activa/retira la sacudida de cámara, desactiva la
 *   colisión del puente (solo la primera vez) y del árbol derribado, y
 *   anima el colapso del puente y la caída del árbol desde su base real;
 * - `VistaTsunami` retira y restaura el mar, barre el sector exacto de la
 *   ola (π/2 por defecto), oculta la ola al terminar o cancelarse y deja
 *   `zona` en null;
 * - `VistaSerpiente` muestra la sombra pulsante en el punto fijado,
 *   desvanece la sombra al atacar, abre la mandíbula durante el ataque y
 *   oculta todo al terminar o reiniciar.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

function esTipoElemento(valor: unknown): valor is TipoElemento {
  return (
    typeof valor === 'string' &&
    (TIPOS_ELEMENTO as readonly string[]).includes(valor)
  );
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
    throw new Error(
      `"${objeto.name}" tiene userData.tipo no reconocido: ${String(tipo)}.`,
    );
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

interface EstadoOriginalObjeto {
  readonly objeto: THREE.Object3D;
  readonly matriz: THREE.Matrix4;
  readonly matrixAutoUpdate: boolean;
  readonly visible: boolean;
}

function capturarOriginal(objeto: THREE.Object3D): EstadoOriginalObjeto {
  return {
    objeto,
    matriz: objeto.matrix.clone(),
    matrixAutoUpdate: objeto.matrixAutoUpdate,
    visible: objeto.visible,
  };
}

function restaurarOriginal(original: EstadoOriginalObjeto): void {
  const { objeto } = original;
  objeto.matrix.copy(original.matriz);
  objeto.matrixAutoUpdate = original.matrixAutoUpdate;
  objeto.visible = original.visible;
  objeto.matrixWorldNeedsUpdate = true;
}

/** Cámara falsa que registra cada sacudida recibida. */
interface CamaraFalsa {
  fijarSacudida(sacudida: SacudidaCamara | null): void;
  readonly llamadas: (SacudidaCamara | null)[];
}

function crearCamaraFalsa(): CamaraFalsa {
  const llamadas: (SacudidaCamara | null)[] = [];
  return {
    llamadas,
    fijarSacudida(sacudida: SacudidaCamara | null): void {
      llamadas.push(sacudida === null ? null : { ...sacudida });
    },
  };
}

function buscarArbolDatos(
  datos: EscenarioPeligros,
  id: string,
): ArbolCaidiblePeligro {
  const arbol = datos.arboles.find((candidato) => candidato.id === id);
  if (arbol === undefined) {
    throw new Error(`No existe el árbol caíble "${id}" en el escenario real.`);
  }
  return arbol;
}

/** Nombres de las mallas hijas directas de un objeto. */
function nombresMallas(raiz: THREE.Object3D): string[] {
  const nombres: string[] = [];
  raiz.traverse((objeto) => {
    if (objeto instanceof THREE.Mesh) {
      nombres.push(objeto.name);
    }
  });
  return nombres;
}

function opacidadDeMaterial(malla: THREE.Mesh): number {
  const material = Array.isArray(malla.material)
    ? malla.material[0]
    : malla.material;
  if (
    !(material instanceof THREE.MeshStandardMaterial) &&
    !(material instanceof THREE.MeshBasicMaterial)
  ) {
    throw new Error(`La malla "${malla.name}" no tiene un material con opacidad.`);
  }
  return material.opacity;
}

function mallaHija(raiz: THREE.Object3D, nombre: string): THREE.Mesh {
  const objeto = raiz.getObjectByName(nombre);
  if (!(objeto instanceof THREE.Mesh)) {
    throw new Error(`No se encontró la malla "${nombre}".`);
  }
  return objeto;
}

/** Rango [min, max] de ángulos atan2(z, x) de los vértices de una malla. */
function rangoAngular(malla: THREE.Mesh): { min: number; max: number } {
  const posicion = malla.geometry.getAttribute('position');
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < posicion.count; i++) {
    const angulo = Math.atan2(posicion.getZ(i), posicion.getX(i));
    if (angulo < min) min = angulo;
    if (angulo > max) max = angulo;
  }
  return { min, max };
}

function bordeLargoDe(malla: THREE.Mesh): number {
  const rango = rangoAngular(malla);
  return rango.max - rango.min;
}

describe('Peligros con geometría real de jungla.glb', () => {
  let escenario: Escenario;
  let datos: EscenarioPeligros;
  let fisica: MundoFisico;
  let originalesPuente: EstadoOriginalObjeto[] = [];
  let originalesArboles: EstadoOriginalObjeto[] = [];
  let yMarOriginal = 0;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    datos = crearEscenarioPeligros(escenario);
    fisica = await crearMundoFisico(escenario);
    originalesPuente = datos.piezasPuente.map((elemento) =>
      capturarOriginal(elemento.objeto),
    );
    originalesArboles = datos.arbolesEscenario.map((arbol) =>
      capturarOriginal(arbol.objeto),
    );
    if (datos.mallaMar !== null) {
      yMarOriginal = datos.mallaMar.position.y;
    }
  }, 60000);

  afterEach(() => {
    for (const pieza of fisica.piezasPuente) {
      pieza.activar();
    }
    for (const arbol of fisica.arbolesCaibles) {
      arbol.activar();
    }
    for (const original of [...originalesPuente, ...originalesArboles]) {
      restaurarOriginal(original);
    }
    if (datos.mallaMar !== null) {
      datos.mallaMar.position.y = yMarOriginal;
    }
  });

  it('mide la isla, los 8 árboles caíbles, el mar y las 7 piezas del puente reales', () => {
    // Isla: centro y radio medidos sobre los vértices emergidos del terreno.
    expect(datos.isla.centro.x).toBeCloseTo(2.8636, 3);
    expect(datos.isla.centro.z).toBeCloseTo(3.4364, 3);
    expect(datos.isla.radio).toBeCloseTo(59.7643, 3);
    expect(datos.isla.radio).toBeGreaterThan(50);

    // Árboles caíbles: los 8 del GLB, con base y altura reales.
    const idsEsperados = Array.from(
      { length: 8 },
      (_, i) => `arbol_caidible_${String(i + 1).padStart(2, '0')}`,
    );
    expect(datos.arboles).toHaveLength(8);
    expect(datos.arbolesEscenario).toHaveLength(8);
    expect([...datos.arboles.map((arbol) => arbol.id)].sort()).toEqual(
      [...idsEsperados].sort(),
    );
    expect(
      escenario.porTipo('arbol_caidible').map((elemento) => elemento.objeto.name).sort(),
    ).toEqual([...idsEsperados].sort());

    for (const arbol of datos.arbolesEscenario) {
      expect(arbol.objeto.name).toBe(arbol.datos.id);
      expect(arbol.elemento.tipo).toBe('arbol_caidible');
      expect(arbol.objeto.parent).not.toBeNull();
      expect(Number.isFinite(arbol.datos.x)).toBe(true);
      expect(Number.isFinite(arbol.datos.y)).toBe(true);
      expect(Number.isFinite(arbol.datos.z)).toBe(true);
      expect(arbol.datos.altura).toBeGreaterThan(0);

      // La base cae dentro de la caja del árbol y la altura coincide con
      // la diferencia entre la copa más alta y la base del tronco.
      const caja = new THREE.Box3().setFromObject(arbol.objeto);
      expect(arbol.datos.x).toBeGreaterThanOrEqual(caja.min.x - 1e-6);
      expect(arbol.datos.x).toBeLessThanOrEqual(caja.max.x + 1e-6);
      expect(arbol.datos.z).toBeGreaterThanOrEqual(caja.min.z - 1e-6);
      expect(arbol.datos.z).toBeLessThanOrEqual(caja.max.z + 1e-6);
      expect(arbol.datos.y).toBeGreaterThanOrEqual(caja.min.y - 1e-6);
      expect(arbol.datos.y).toBeLessThanOrEqual(caja.max.y + 1e-6);
      expect(arbol.datos.altura).toBeCloseTo(caja.max.y - arbol.datos.y, 8);
      // Tiene su primitiva de tronco, que es la que colisiona.
      expect(
        nombresMallas(arbol.objeto).length,
      ).toBeGreaterThan(0);
    }

    const primero = buscarArbolDatos(datos, 'arbol_caidible_01');
    expect(primero.y).toBeCloseTo(1.67, 1);
    expect(primero.altura).toBeCloseTo(10.25, 1);

    // Mar: la malla del elemento tipo agua es `agua_mar`.
    expect(datos.mallaMar).not.toBeNull();
    expect(datos.mallaMar).toBeInstanceOf(THREE.Mesh);
    expect(datos.mallaMar?.name).toBe('agua_mar');
    const mallaMar = datos.mallaMar;
    if (mallaMar !== null) {
      expect(
        escenario
          .porTipo('agua')
          .some((elemento) => elemento.objeto === mallaMar || elemento.objeto === mallaMar.parent),
      ).toBe(true);
      expect(mallaMar.position.y).toBeCloseTo(yMarOriginal, 10);
    }

    // Puente: 3 tramos, 2 apoyos y 2 rampas = 7 piezas.
    expect(datos.piezasPuente).toHaveLength(7);
    expect(datos.piezasPuente.every((elemento) => elemento.tipo === 'puente')).toBe(
      true,
    );
    const nombresPuente = datos.piezasPuente.map((elemento) => elemento.objeto.name);
    expect(nombresPuente.filter((nombre) => /^puente_tramo_/.test(nombre))).toHaveLength(3);
    expect(nombresPuente.filter((nombre) => /^puente_apoyo_/.test(nombre))).toHaveLength(2);
    expect(nombresPuente.filter((nombre) => /^puente_rampa_/.test(nombre))).toHaveLength(2);
    expect(new Set(nombresPuente).size).toBe(7);
  });

  it('crea cuerpos físicos retirables por pieza de puente y por árbol caíble', () => {
    expect(fisica.piezasPuente).toHaveLength(7);
    expect(fisica.arbolesCaibles).toHaveLength(8);
    expect(fisica.arbolesCaibles.map((arbol) => arbol.nombre).sort()).toEqual(
      datos.arboles.map((arbol) => arbol.id).sort(),
    );
    expect(fisica.triangulos.arbolCaidible).toBeGreaterThan(0);
    expect(fisica.triangulos.total).toBe(
      fisica.triangulos.terreno +
        fisica.triangulos.puente +
        fisica.triangulos.arbol +
        fisica.triangulos.arbolCaidible +
        fisica.triangulos.roca,
    );
    expect(fisica.triangulos.arbolCaidible).toBeLessThan(fisica.triangulos.total);

    for (const pieza of fisica.piezasPuente) {
      expect(pieza.activa).toBe(true);
      expect(pieza.triangulos).toBeGreaterThan(0);
      expect(fisica.piezaPuente(pieza.nombre)).toBe(pieza);
    }
    for (const arbol of fisica.arbolesCaibles) {
      expect(arbol.activa).toBe(true);
      expect(arbol.triangulos).toBeGreaterThan(0);
      expect(fisica.arbolCaidible(arbol.nombre)).toBe(arbol);
    }
    expect(fisica.piezaPuente('no-existe')).toBeUndefined();
    expect(fisica.arbolCaidible('no-existe')).toBeUndefined();

    // Desactivar y reactivar es idempotente y el mundo sigue siendo válido.
    const pieza = fisica.piezasPuente[0];
    const arbol = fisica.arbolCaidible('arbol_caidible_01');
    if (pieza === undefined || arbol === undefined) {
      throw new Error('Faltan piezas retirables en el mundo físico.');
    }
    pieza.desactivar();
    expect(pieza.activa).toBe(false);
    pieza.desactivar();
    expect(pieza.activa).toBe(false);
    arbol.desactivar();
    expect(arbol.activa).toBe(false);
    arbol.desactivar();
    expect(arbol.activa).toBe(false);
    fisica.mundo.step();
    pieza.activar();
    expect(pieza.activa).toBe(true);
    pieza.activar();
    expect(pieza.activa).toBe(true);
    arbol.activar();
    expect(arbol.activa).toBe(true);
    arbol.activar();
    expect(arbol.activa).toBe(true);
    fisica.mundo.step();
  });

  it('VistaTerremoto: tiembla en el aviso, colapsa el puente y tira árboles reales, y reinicia', () => {
    const camara = crearCamaraFalsa();
    const vista = new VistaTerremoto({ datos, fisica, camara });
    const config = CONFIG.peligros.terremoto;

    // Estado inicial: escenario intacto.
    expect(vista.temblorActivo).toBe(false);
    expect(vista.puenteDestruido).toBe(false);
    expect(vista.arbolesCaidos).toEqual([]);
    expect(vista.progresoCaidaArbol('arbol_caidible_01')).toBe(0);
    expect(vista.progresoCaidaArbol('no-existe')).toBeNull();
    expect(camara.llamadas).toEqual([]);
    expect(fisica.piezasPuente.every((pieza) => pieza.activa)).toBe(true);
    expect(fisica.arbolesCaibles.every((arbol) => arbol.activa)).toBe(true);

    // Aviso: sacudida de cámara con la configuración, creciente con el tiempo.
    vista.iniciarAviso(2);
    expect(vista.temblorActivo).toBe(true);
    expect(camara.llamadas).toEqual([
      {
        amplitud: config.amplitudTemblor,
        frecuencia: config.frecuenciaTemblor,
        giro: config.giroTemblor,
      },
    ]);
    vista.actualizar(0);
    expect(camara.llamadas).toHaveLength(1);
    vista.actualizar(1);
    const mitad = camara.llamadas[camara.llamadas.length - 1];
    expect(mitad).not.toBeNull();
    expect(mitad?.amplitud).toBeCloseTo(config.amplitudTemblor * 0.825, 10);
    expect(mitad?.frecuencia).toBe(config.frecuenciaTemblor);
    expect(mitad?.giro).toBeCloseTo(config.giroTemblor * 0.825, 10);
    // Durante el aviso no se mueve el escenario ni se retiran colisiones.
    expect(vista.puenteDestruido).toBe(false);
    expect(vista.arbolesCaidos).toEqual([]);
    expect(fisica.piezasPuente.every((pieza) => pieza.activa)).toBe(true);

    // Primer impacto: destruye el puente y tira el árbol en la dirección dada.
    const arbol1 = buscarArbolDatos(datos, 'arbol_caidible_01');
    const objetoArbol1 = datos.arbolesEscenario.find(
      (arbol) => arbol.datos.id === arbol1.id,
    )?.objeto;
    if (objetoArbol1 === undefined) {
      throw new Error('No se encontró el objeto del árbol 01.');
    }
    const originalArbol1 = originalesArboles.find(
      (original) => original.objeto === objetoArbol1,
    );
    if (originalArbol1 === undefined) {
      throw new Error('No se capturó la matriz original del árbol 01.');
    }
    const originalesPuenteCopiados = originalesPuente.map((original) =>
      original.matriz.clone(),
    );

    vista.impacto({
      puenteDestruido: true,
      arbol: arbol1,
      direccionCaida: { x: 1, z: 0 },
    });
    expect(vista.temblorActivo).toBe(false);
    expect(camara.llamadas[camara.llamadas.length - 1]).toBeNull();
    expect(vista.puenteDestruido).toBe(true);
    expect(vista.arbolesCaidos).toEqual(['arbol_caidible_01']);
    expect(vista.progresoCaidaArbol('arbol_caidible_01')).toBe(0);
    expect(fisica.piezasPuente.every((pieza) => !pieza.activa)).toBe(true);
    expect(fisica.arbolCaidible('arbol_caidible_01')?.activa).toBe(false);
    expect(fisica.arbolCaidible('arbol_caidible_02')?.activa).toBe(true);

    // La animación completa tumba el árbol hacia +X desde su base real.
    vista.actualizar(config.duracionColapsoPuente);
    expect(vista.progresoCaidaArbol('arbol_caidible_01')).toBe(1);
    const transformacionArbol = objetoArbol1.matrix
      .clone()
      .multiply(originalArbol1.matriz.clone().invert());
    const copa = new THREE.Vector3(
      arbol1.x,
      arbol1.y + arbol1.altura,
      arbol1.z,
    ).applyMatrix4(transformacionArbol);
    expect(copa.x).toBeCloseTo(arbol1.x + arbol1.altura, 4);
    expect(copa.y).toBeCloseTo(arbol1.y, 4);
    expect(copa.z).toBeCloseTo(arbol1.z, 4);

    // El puente queda colapsado, oculto y con matrices distintas a las iniciales.
    datos.piezasPuente.forEach((elemento, indice) => {
      expect(elemento.objeto.visible).toBe(false);
      expect(
        elemento.objeto.matrix.equals(originalesPuenteCopiados[indice] as THREE.Matrix4),
      ).toBe(false);
    });

    // Segunda aparición: el puente ya está destruido; cae otro árbol.
    const arbol2 = buscarArbolDatos(datos, 'arbol_caidible_02');
    vista.impacto({
      puenteDestruido: false,
      arbol: arbol2,
      direccionCaida: { x: 0, z: 1 },
    });
    expect(vista.puenteDestruido).toBe(true);
    expect(vista.arbolesCaidos).toEqual([
      'arbol_caidible_01',
      'arbol_caidible_02',
    ]);
    expect(fisica.piezasPuente.every((pieza) => !pieza.activa)).toBe(true);
    expect(fisica.arbolCaidible('arbol_caidible_02')?.activa).toBe(false);
    expect(fisica.arbolCaidible('arbol_caidible_03')?.activa).toBe(true);
    expect(vista.progresoCaidaArbol('arbol_caidible_02')).toBe(0);
    vista.actualizar(config.duracionCaidaArbol);
    expect(vista.progresoCaidaArbol('arbol_caidible_02')).toBe(1);

    // Impacto sin árbol (ya no queda ninguno) no altera los árboles caídos.
    vista.impacto({ puenteDestruido: false, arbol: null, direccionCaida: null });
    expect(vista.arbolesCaidos).toEqual([
      'arbol_caidible_01',
      'arbol_caidible_02',
    ]);

    // Reinicio: todo vuelve a estar en pie y visible con sus matrices originales.
    vista.reiniciar();
    expect(vista.temblorActivo).toBe(false);
    expect(vista.puenteDestruido).toBe(false);
    expect(vista.arbolesCaidos).toEqual([]);
    expect(vista.progresoCaidaArbol('arbol_caidible_01')).toBe(0);
    expect(vista.progresoCaidaArbol('arbol_caidible_02')).toBe(0);
    expect(camara.llamadas[camara.llamadas.length - 1]).toBeNull();
    expect(fisica.piezasPuente.every((pieza) => pieza.activa)).toBe(true);
    expect(fisica.arbolesCaibles.every((arbol) => arbol.activa)).toBe(true);
    originalesPuente.forEach((original) => {
      expect(original.objeto.visible).toBe(original.visible);
      expect(original.objeto.matrix.equals(original.matriz)).toBe(true);
      expect(original.objeto.matrixAutoUpdate).toBe(original.matrixAutoUpdate);
    });
    originalesArboles.forEach((original) => {
      expect(original.objeto.visible).toBe(original.visible);
      expect(original.objeto.matrix.equals(original.matriz)).toBe(true);
      expect(original.objeto.matrixAutoUpdate).toBe(original.matrixAutoUpdate);
    });
  });

  it('VistaTsunami: retira y restaura el mar, barre el sector y limpia la zona', () => {
    const mallaMar = datos.mallaMar;
    if (mallaMar === null) {
      throw new Error('El escenario real no tiene malla de mar.');
    }
    const yOriginal = mallaMar.position.y;
    const contenedor = new THREE.Scene();
    const vista = new VistaTsunami({ contenedor, datos });
    const ola = vista.objetoOla;
    const config = CONFIG.peligros.tsunami;
    const isla = datos.isla;

    // Estado inicial: ola oculta, sin zona y mar a su nivel.
    expect(ola.name).toBe('ola-tsunami');
    expect(ola.parent).toBe(contenedor);
    expect(vista.olaVisible).toBe(false);
    expect(vista.olaActiva).toBe(false);
    expect(vista.zona).toBeNull();
    expect(vista.retiradaMar).toBe(0);
    expect(vista.alturaMar).toBe(yOriginal);
    expect(ola.children.map((hijo) => hijo.name).sort()).toEqual([
      'ola-cuerpo',
      'ola-espuma-base',
      'ola-espuma-cresta',
    ]);

    // La ola se construye con el sector de π/2 (un cuarto de la isla).
    // Los vértices son float32: las medidas angulares tienen ~1e-7 rad.
    const cuerpo = mallaHija(ola, 'ola-cuerpo');
    expect(bordeLargoDe(cuerpo)).toBeCloseTo(Math.PI / 2, 5);
    expect(rangoAngular(cuerpo).min).toBeCloseTo(-Math.PI / 4, 5);
    expect(rangoAngular(cuerpo).max).toBeCloseTo(Math.PI / 4, 5);

    const zona: ZonaTsunami = {
      centro: { x: isla.centro.x, z: isla.centro.z },
      radio: isla.radio + config.margenRadio,
      anguloCentro: Math.PI / 2,
      apertura: config.anguloSector,
    };

    // Aviso: se fija la zona, la ola sigue oculta y el mar baja suavemente.
    const zonaEntrada: ZonaTsunami = {
      centro: { ...zona.centro },
      radio: zona.radio,
      anguloCentro: zona.anguloCentro,
      apertura: zona.apertura,
    };
    vista.iniciarAviso(2, zonaEntrada);
    // La vista copia la zona recibida: mutar la entrada no la cambia.
    (zonaEntrada.centro as { x: number }).x = 999;
    expect(vista.zona).toEqual(zona);
    expect(vista.zona).not.toBe(zonaEntrada);
    expect(vista.olaActiva).toBe(false);
    expect(vista.olaVisible).toBe(false);
    expect(vista.retiradaMar).toBe(0);
    expect(vista.alturaMar).toBe(yOriginal);
    expect(ola.rotation.y).toBeCloseTo(-zona.anguloCentro, 10);
    expect(ola.position.x).toBeCloseTo(isla.centro.x, 10);
    expect(ola.position.y).toBeCloseTo(config.nivelMar, 10);
    expect(ola.position.z).toBeCloseTo(isla.centro.z, 10);

    // actualizar con dt no positivo no cambia nada.
    vista.actualizar(0);
    vista.actualizar(-1);
    expect(vista.retiradaMar).toBe(0);
    expect(vista.alturaMar).toBe(yOriginal);

    // Mitad del aviso: retirada suavizada del agua (0,5).
    vista.actualizar(1);
    expect(vista.retiradaMar).toBeCloseTo(0.5, 10);
    expect(vista.alturaMar ?? Number.NaN).toBeCloseTo(
      yOriginal - config.retiradaAgua * 0.5,
      10,
    );
    expect(mallaMar.position.y).toBeCloseTo(
      yOriginal - config.retiradaAgua * 0.5,
      10,
    );
    expect(vista.olaVisible).toBe(false);

    // Fin del aviso: el agua está retirada del todo y la ola aún no se ve.
    vista.actualizar(1);
    expect(vista.retiradaMar).toBeCloseTo(1, 10);
    expect(mallaMar.position.y).toBeCloseTo(yOriginal - config.retiradaAgua, 10);
    expect(vista.olaVisible).toBe(false);
    expect(vista.olaActiva).toBe(false);

    // Impacto: restaura el mar de inmediato y barre el sector desde fuera.
    vista.impacto(zona);
    expect(mallaMar.position.y).toBe(yOriginal);
    expect(vista.alturaMar).toBe(yOriginal);
    expect(vista.olaActiva).toBe(true);
    expect(vista.olaVisible).toBe(true);
    expect(vista.progresoOla).toBe(0);
    expect(vista.zona).toEqual(zona);
    const radioInicial = config.radioInicialOla * isla.radio;
    const radioFinal = config.radioFinalOla * isla.radio;
    expect(vista.radioOla).toBeCloseTo(radioInicial, 8);
    expect(ola.scale.x).toBeCloseTo(radioInicial, 8);
    expect(ola.scale.z).toBeCloseTo(radioInicial, 8);
    expect(ola.scale.y).toBeCloseTo(config.alturaOla * 0.65, 8);
    expect(ola.rotation.y).toBeCloseTo(-zona.anguloCentro, 10);
    expect(ola.position.x).toBeCloseTo(isla.centro.x, 10);
    expect(ola.position.y).toBeCloseTo(config.nivelMar, 10);
    expect(ola.position.z).toBeCloseTo(isla.centro.z, 10);
    expect(opacidadDeMaterial(mallaHija(ola, 'ola-cuerpo'))).toBeCloseTo(0.82, 10);
    expect(
      opacidadDeMaterial(mallaHija(ola, 'ola-espuma-cresta')),
    ).toBeCloseTo(0.92, 10);

    // Mitad del barrido: la ola avanza hacia el centro y aún es opaca.
    vista.actualizar(config.duracionOla * 0.5);
    expect(vista.olaActiva).toBe(true);
    expect(vista.progresoOla).toBeCloseTo(0.5, 10);
    const radioMedio = radioInicial + (radioFinal - radioInicial) * 0.5;
    expect(vista.radioOla).toBeCloseTo(radioMedio, 8);
    expect(ola.scale.x).toBeCloseTo(radioMedio, 8);
    expect(ola.scale.z).toBeCloseTo(radioMedio, 8);
    expect(opacidadDeMaterial(mallaHija(ola, 'ola-cuerpo'))).toBeCloseTo(0.82, 10);

    // Al 75 % el desvanecimiento ya ha empezado, pero la ola sigue activa.
    vista.actualizar(config.duracionOla * 0.25);
    expect(vista.progresoOla).toBeCloseTo(0.75, 10);
    expect(vista.olaActiva).toBe(true);
    const opacidad75 = opacidadDeMaterial(mallaHija(ola, 'ola-cuerpo'));
    expect(opacidad75).toBeLessThan(0.82);
    expect(opacidad75).toBeGreaterThan(0.7);
    expect(opacidadDeMaterial(mallaHija(ola, 'ola-espuma-cresta'))).toBeLessThan(0.92);

    // Fin del barrido: ola oculta, materiales restaurados y zona a null.
    vista.actualizar(config.duracionOla * 0.25);
    expect(vista.olaActiva).toBe(false);
    expect(vista.olaVisible).toBe(false);
    expect(vista.zona).toBeNull();
    expect(vista.progresoOla).toBe(0);
    expect(vista.radioOla).toBe(0);
    expect(ola.scale.x).toBe(1);
    expect(ola.scale.y).toBe(1);
    expect(ola.scale.z).toBe(1);
    expect(opacidadDeMaterial(mallaHija(ola, 'ola-cuerpo'))).toBeCloseTo(0.82, 10);
    expect(
      opacidadDeMaterial(mallaHija(ola, 'ola-espuma-cresta')),
    ).toBeCloseTo(0.92, 10);
    expect(vista.alturaMar).toBe(yOriginal);

    // `reiniciar` durante un aviso restaura el mar y elimina la zona.
    vista.iniciarAviso(1, zona);
    vista.actualizar(0.5);
    expect(vista.retiradaMar).toBeGreaterThan(0);
    expect(vista.zona).toEqual(zona);
    vista.reiniciar();
    expect(vista.retiradaMar).toBe(0);
    expect(vista.alturaMar).toBe(yOriginal);
    expect(mallaMar.position.y).toBe(yOriginal);
    expect(vista.zona).toBeNull();
    expect(vista.olaVisible).toBe(false);
    expect(vista.olaActiva).toBe(false);

    // `detenerAviso` a mitad de la ola la oculta y limpia la zona.
    vista.iniciarAviso(1, zona);
    vista.actualizar(0.5);
    vista.impacto(zona);
    vista.actualizar(0.2);
    expect(vista.olaActiva).toBe(true);
    expect(vista.olaVisible).toBe(true);
    expect(vista.zona).toEqual(zona);
    vista.detenerAviso();
    expect(vista.olaActiva).toBe(false);
    expect(vista.olaVisible).toBe(false);
    expect(vista.zona).toBeNull();
    expect(vista.progresoOla).toBe(0);
    expect(vista.radioOla).toBe(0);
    expect(ola.scale.x).toBe(1);
    expect(vista.alturaMar).toBe(yOriginal);

    // Un sector con otra apertura reconstruye la malla de la ola con esa apertura.
    const zonaAncha: ZonaTsunami = { ...zona, apertura: Math.PI / 3 };
    vista.iniciarAviso(1, zonaAncha);
    expect(ola.children).toHaveLength(3);
    const cuerpoAncho = mallaHija(ola, 'ola-cuerpo');
    expect(bordeLargoDe(cuerpoAncho)).toBeCloseTo(Math.PI / 3, 5);
    expect(rangoAngular(cuerpoAncho).min).toBeCloseTo(-Math.PI / 6, 5);
    expect(rangoAngular(cuerpoAncho).max).toBeCloseTo(Math.PI / 6, 5);
  });

  it('VistaSerpiente: sombra pulsante, ataque con mandíbula abierta, ocultación y reinicio', () => {
    const contenedor = new THREE.Scene();
    const vista = new VistaSerpiente({ contenedor });
    const config = CONFIG.peligros.serpiente;
    const sombra = vista.objetoSombra;
    const serpiente = vista.objetoSerpiente;

    // Estado inicial: todo oculto y la serpiente low-poly tiene 14 segmentos.
    expect(sombra.name).toBe('serpiente-sombra');
    expect(sombra.parent).toBe(contenedor);
    expect(serpiente.name).toBe('serpiente-gigante');
    expect(serpiente.parent).toBe(contenedor);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.opacidadSombra).toBe(0);
    expect(vista.progresoAtaque).toBe(0);
    expect(vista.sombraPunto).toBeNull();
    expect(sombra.geometry).toBeInstanceOf(THREE.CircleGeometry);
    if (sombra.geometry instanceof THREE.CircleGeometry) {
      expect(sombra.geometry.parameters.radius).toBeCloseTo(config.radioSombra, 10);
    }
    expect(serpiente.children).toHaveLength(15); // 14 segmentos + cabeza
    for (let i = 1; i <= 14; i++) {
      expect(
        serpiente.getObjectByName(`serpiente-segmento-${i}`),
      ).toBeInstanceOf(THREE.Mesh);
    }
    expect(serpiente.getObjectByName('serpiente-segmento-15')).toBeUndefined();
    const cabeza = serpiente.getObjectByName('serpiente-cabeza');
    const mandibula = serpiente.getObjectByName('serpiente-mandibula');
    expect(cabeza).toBeInstanceOf(THREE.Group);
    expect(mandibula).toBeInstanceOf(THREE.Group);
    expect(serpiente.getObjectByName('serpiente-craneo')).toBeInstanceOf(THREE.Mesh);
    expect(serpiente.getObjectByName('serpiente-paladar')).toBeInstanceOf(THREE.Mesh);
    expect(
      serpiente.getObjectByName('serpiente-ojo-izquierdo'),
    ).toBeInstanceOf(THREE.Mesh);
    expect(
      serpiente.getObjectByName('serpiente-colmillo-derecho'),
    ).toBeInstanceOf(THREE.Mesh);

    // Aviso: la sombra aparece fija en el punto (copia) y pulsa; la serpiente no se ve.
    const punto = { x: 3, y: 1.5, z: -2 };
    const entrada = { ...punto };
    vista.iniciarAviso(2, entrada);
    (entrada as { x: number }).x = 99;
    expect(vista.sombraVisible).toBe(true);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.sombraPunto).toEqual(punto);
    expect(vista.sombraPunto).not.toBe(entrada);
    expect(sombra.position.x).toBeCloseTo(punto.x, 10);
    expect(sombra.position.y).toBeCloseTo(punto.y + config.alturaSombra, 10);
    expect(sombra.position.z).toBeCloseTo(punto.z, 10);
    expect(opacidadDeMaterial(sombra)).toBeCloseTo(vista.opacidadSombra, 10);
    const opacidadInicial = vista.opacidadSombra;
    expect(opacidadInicial).toBeGreaterThan(0.35);
    expect(opacidadInicial).toBeLessThan(0.7);

    // actualizar con dt no positivo no cambia la pulsación.
    vista.actualizar(0);
    vista.actualizar(-2);
    expect(vista.opacidadSombra).toBe(opacidadInicial);

    vista.actualizar(0.5);
    expect(vista.sombraVisible).toBe(true);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.opacidadSombra).toBeGreaterThanOrEqual(0.38);
    expect(vista.opacidadSombra).toBeLessThanOrEqual(0.66);
    expect(vista.opacidadSombra).not.toBe(opacidadInicial);
    expect(opacidadDeMaterial(sombra)).toBeCloseTo(vista.opacidadSombra, 10);

    // Un aviso sin punto oculta la sombra y no muestra nada.
    vista.iniciarAviso(2, null);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.sombraPunto).toBeNull();
    expect(vista.opacidadSombra).toBe(0);

    // Impacto: la sombra se desvanece mientras emerge y ataca la serpiente.
    vista.impacto(punto);
    expect(vista.sombraVisible).toBe(true);
    expect(vista.opacidadSombra).toBeCloseTo(0.55, 10);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.progresoAtaque).toBe(0);
    expect(vista.sombraPunto).toEqual(punto);
    expect(serpiente.position.x).toBeCloseTo(punto.x, 10);
    expect(serpiente.position.y).toBeCloseTo(punto.y, 10);
    expect(serpiente.position.z).toBeCloseTo(punto.z, 10);
    expect(sombra.position.x).toBeCloseTo(punto.x, 10);
    expect(sombra.position.z).toBeCloseTo(punto.z, 10);

    const primerSegmento = serpiente.getObjectByName('serpiente-segmento-1');
    if (!(primerSegmento instanceof THREE.Mesh)) {
      throw new Error('Falta el primer segmento de la serpiente.');
    }
    const posicionSegmentoInicial = primerSegmento.position.clone();

    // Primer tramo (10 %): la sombra se desvanece y la serpiente ya asoma.
    vista.actualizar(config.duracionAparicion * 0.1);
    expect(vista.progresoAtaque).toBeCloseTo(0.1, 10);
    expect(vista.sombraVisible).toBe(true);
    expect(vista.opacidadSombra).toBeLessThan(0.55);
    expect(vista.opacidadSombra).toBeGreaterThan(0);
    expect(opacidadDeMaterial(sombra)).toBeCloseTo(vista.opacidadSombra, 10);
    expect(vista.serpienteVisible).toBe(true);

    // Al 60 %: la sombra ya se ocultó, el cuerpo se arquea y la mandíbula se abre.
    vista.actualizar(config.duracionAparicion * 0.5);
    expect(vista.progresoAtaque).toBeCloseTo(0.6, 10);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.opacidadSombra).toBe(0);
    expect(vista.serpienteVisible).toBe(true);
    expect(primerSegmento.position.equals(posicionSegmentoInicial)).toBe(false);
    if (!(mandibula instanceof THREE.Group)) {
      throw new Error('La mandíbula no es un grupo.');
    }
    expect(mandibula.rotation.z).toBeLessThan(-0.4);

    // Fin de la aparición: se oculta todo y se restablece el progreso.
    vista.actualizar(config.duracionAparicion);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.progresoAtaque).toBe(0);
    expect(vista.opacidadSombra).toBe(0);

    // Un impacto sin punto no muestra nada.
    vista.impacto(null);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.progresoAtaque).toBe(0);

    // Cancelación a mitad del ataque: se oculta la serpiente y se corta el ataque.
    vista.iniciarAviso(2, punto);
    vista.actualizar(0.5);
    expect(vista.sombraVisible).toBe(true);
    vista.detenerAviso();
    expect(vista.sombraVisible).toBe(false);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.opacidadSombra).toBe(0);
    expect(vista.progresoAtaque).toBe(0);

    vista.impacto(punto);
    vista.actualizar(config.duracionAparicion * 0.6);
    expect(vista.serpienteVisible).toBe(true);
    vista.detenerAviso();
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.sombraVisible).toBe(false);
    expect(vista.progresoAtaque).toBe(0);

    // Reinicio: oculta todo y olvida el último punto de sombra.
    vista.iniciarAviso(2, punto);
    vista.impacto(punto);
    vista.reiniciar();
    expect(vista.sombraVisible).toBe(false);
    expect(vista.serpienteVisible).toBe(false);
    expect(vista.sombraPunto).toBeNull();
    expect(vista.opacidadSombra).toBe(0);
    expect(vista.progresoAtaque).toBe(0);
  });
});
