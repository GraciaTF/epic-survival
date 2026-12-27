import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { TIPOS_ELEMENTO } from './escenario';
import type { ElementoEscenario, Escenario, TipoElemento } from './escenario';
import {
  PARAMETROS_CORRIENTE,
  avanzarFaseCorriente,
  crearCorrienteRio,
  crearMapasCorriente,
  generarUvsCorrienteRio,
} from './rioVisual';

/*
 * Pruebas de la corriente visual procedural del río:
 *
 * - los mapas de color, normal y rugosidad son deterministas, variados y
 *   envolventes (sin costura en los bordes);
 * - la fase de animación avanza aguas abajo y envuelve en [0, 1);
 * - las UV de la malla real del río se generan desde su geometría, con
 *   u a lo largo del cauce (negativa en la cabecera) y v a lo ancho, sin
 *   modificar posiciones ni índices;
 * - `crearCorrienteRio` solo cambia el material de la malla de tipo
 *   `rio`: el mar (`tipo 'agua'`), el puente y el resto quedan intactos,
 *   y la animación desplaza las tres texturas de forma sincronizada.
 */

const RUTA_GLB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../public/modelos/jungla.glb',
);

function esTipoElemento(valor: unknown): valor is TipoElemento {
  return typeof valor === 'string' && (TIPOS_ELEMENTO as readonly string[]).includes(valor);
}

/** Lee un elemento del GLB con el mismo convenio que `cargarEscenario`. */
function leerElemento(objeto: THREE.Object3D): ElementoEscenario | null {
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

function materialesDe(malla: THREE.Mesh): THREE.Material[] {
  return Array.isArray(malla.material) ? [...malla.material] : [malla.material];
}

function datosDeImagen(textura: THREE.DataTexture): {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
} {
  const imagen = textura.image as { data: Uint8Array; width: number; height: number };
  return imagen;
}

describe('Corriente visual del río', () => {
  let escenario: Escenario;
  let mallaRio: THREE.Mesh;

  beforeAll(async () => {
    escenario = await cargarEscenarioReal();
    const mallasRio = recolectarMallas(escenario, 'rio');
    expect(mallasRio.length).toBe(1);
    const primera = mallasRio[0];
    if (primera === undefined) {
      throw new Error('El GLB real no contiene malla de río.');
    }
    mallaRio = primera;
  });

  it('los mapas procedurales son deterministas, variados y envolventes', () => {
    const a = crearMapasCorriente(64);
    const b = crearMapasCorriente(64);
    expect(a.tamano).toBe(64);
    expect(a.color).toHaveLength(64 * 64 * 4);
    expect(a.normal).toHaveLength(64 * 64 * 4);
    expect(a.rugosidad).toHaveLength(64 * 64 * 4);
    expect(a.color).toEqual(b.color);
    expect(a.normal).toEqual(b.normal);
    expect(a.rugosidad).toEqual(b.rugosidad);
    expect(() => crearMapasCorriente(7)).toThrow();
    expect(() => crearMapasCorriente(10.5)).toThrow();

    const n = a.tamano;
    const canal = (datos: Uint8Array, x: number, y: number, c: number): number =>
      datos[(y * n + x) * 4 + c] ?? 0;

    let luminanciaMin = Infinity;
    let luminanciaMax = -Infinity;
    let sumaRojo = 0;
    let sumaAzul = 0;
    let alfaColor = 0;
    const colores = new Set<number>();
    let normalMin = 255;
    let normalMax = 0;
    let normalZMin = 255;
    const normales = new Set<number>();
    let alfaNormal = 0;
    let rugosidadMin = 255;
    let rugosidadMax = 0;
    let alfaRugosidad = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const r = canal(a.color, x, y, 0);
        const g = canal(a.color, x, y, 1);
        const bl = canal(a.color, x, y, 2);
        const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        luminanciaMin = Math.min(luminanciaMin, luminancia);
        luminanciaMax = Math.max(luminanciaMax, luminancia);
        sumaRojo += r;
        sumaAzul += bl;
        if (canal(a.color, x, y, 3) === 255) {
          alfaColor++;
        }
        colores.add((r << 16) | (g << 8) | bl);

        const nr = canal(a.normal, x, y, 0);
        const ng = canal(a.normal, x, y, 1);
        const nb = canal(a.normal, x, y, 2);
        normalMin = Math.min(normalMin, nr, ng);
        normalMax = Math.max(normalMax, nr, ng);
        normalZMin = Math.min(normalZMin, nb);
        if (canal(a.normal, x, y, 3) === 255) {
          alfaNormal++;
        }
        normales.add((nr << 16) | (ng << 8) | nb);

        const rug = canal(a.rugosidad, x, y, 0);
        rugosidadMin = Math.min(rugosidadMin, rug);
        rugosidadMax = Math.max(rugosidadMax, rug);
        if (
          rug === canal(a.rugosidad, x, y, 1) &&
          rug === canal(a.rugosidad, x, y, 2) &&
          canal(a.rugosidad, x, y, 3) === 255
        ) {
          alfaRugosidad++;
        }
      }
    }

    // Agua profunda oscura, vetas claras/espuma y predominio del azul.
    expect(luminanciaMin).toBeLessThan(60);
    expect(luminanciaMax).toBeGreaterThan(180);
    expect(sumaAzul).toBeGreaterThan(sumaRojo);
    expect(colores.size).toBeGreaterThan(200);
    expect(alfaColor).toBe(n * n);

    // Normales variadas (no planas) con componente Z siempre positiva.
    expect(normales.size).toBeGreaterThan(500);
    expect(normalMin).toBeLessThan(100);
    expect(normalMax).toBeGreaterThan(160);
    expect(normalZMin).toBeGreaterThanOrEqual(128);
    expect(alfaNormal).toBe(n * n);

    // Rugosidad baja en el agua brillante y alta en la espuma mate.
    expect(rugosidadMin).toBeLessThan(50);
    expect(rugosidadMax).toBeGreaterThan(120);
    expect(alfaRugosidad).toBe(n * n);

    // Envoltura: el salto en la costura no es mayor que el salto interior
    // máximo del mismo campo (no hay discontinuidad al repetir la textura).
    const diferenciaColor = (x0: number, y0: number, x1: number, y1: number): number => {
      let max = 0;
      for (let c = 0; c < 3; c++) {
        max = Math.max(max, Math.abs(canal(a.color, x0, y0, c) - canal(a.color, x1, y1, c)));
      }
      return max;
    };
    let costuraX = 0;
    let interiorX = 0;
    let costuraY = 0;
    let interiorY = 0;
    for (let y = 0; y < n; y++) {
      let maxCostura = 0;
      let maxInterior = 0;
      for (let x = 0; x < n; x++) {
        const diferencia = diferenciaColor(x, y, (x + 1) % n, y);
        if (x === n - 1) {
          maxCostura = Math.max(maxCostura, diferencia);
        } else {
          maxInterior = Math.max(maxInterior, diferencia);
        }
      }
      costuraX = Math.max(costuraX, maxCostura);
      interiorX = Math.max(interiorX, maxInterior);
    }
    for (let x = 0; x < n; x++) {
      let maxCostura = 0;
      let maxInterior = 0;
      for (let y = 0; y < n; y++) {
        const diferencia = diferenciaColor(x, y, x, (y + 1) % n);
        if (y === n - 1) {
          maxCostura = Math.max(maxCostura, diferencia);
        } else {
          maxInterior = Math.max(maxInterior, diferencia);
        }
      }
      costuraY = Math.max(costuraY, maxCostura);
      interiorY = Math.max(interiorY, maxInterior);
    }
    expect(costuraX).toBeLessThanOrEqual(interiorX);
    expect(costuraY).toBeLessThanOrEqual(interiorY);
  });

  it('la fase de corriente avanza, envuelve y ignora dt no positivos', () => {
    expect(avanzarFaseCorriente(0, 1)).toBeCloseTo(
      PARAMETROS_CORRIENTE.velocidad / PARAMETROS_CORRIENTE.metrosPorTesela,
      10,
    );
    expect(avanzarFaseCorriente(0.9, 1, 4, 8)).toBeCloseTo(0.4, 10);
    expect(avanzarFaseCorriente(0.9, -1)).toBe(0.9);
    expect(avanzarFaseCorriente(0.9, 0)).toBe(0.9);
    expect(avanzarFaseCorriente(0.9, Number.NaN)).toBe(0.9);
    expect(avanzarFaseCorriente(0.9, Number.POSITIVE_INFINITY)).toBe(0.9);
    let fase = 0;
    for (let i = 0; i < 5; i++) {
      fase = avanzarFaseCorriente(fase, 1, 4, 8);
    }
    expect(fase).toBeCloseTo(0.5, 10);
  });

  it('genera UVs de corriente desde la malla real sin tocar posiciones ni índices', () => {
    expect(mallaRio.geometry.hasAttribute('uv')).toBe(false);
    const geometria = mallaRio.geometry.clone();
    geometria.deleteAttribute('uv');
    expect(generarUvsCorrienteRio(geometria, PARAMETROS_CORRIENTE.metrosPorTesela)).toBe(true);

    const posicion = geometria.getAttribute('position');
    const indice = geometria.index;
    const uv = geometria.getAttribute('uv');
    expect(posicion).toBeDefined();
    expect(indice).not.toBeNull();
    expect(uv).toBeDefined();
    if (posicion === undefined || indice === null || uv === undefined) {
      throw new Error('La malla del río debería tener posición, índice y UV tras generarlas.');
    }
    expect(uv.count).toBe(posicion.count);

    const posicionAntes = new Float32Array(posicion.count * 3);
    const normalAntes = geometria.getAttribute('normal');
    const normalesAntes =
      normalAntes === undefined ? null : new Float32Array(normalAntes.array as Float32Array);
    const indicesAntes = Array.from({ length: indice.count }, (_, i) => indice.getX(i));
    for (let i = 0; i < posicion.count; i++) {
      posicionAntes[3 * i] = posicion.getX(i);
      posicionAntes[3 * i + 1] = posicion.getY(i);
      posicionAntes[3 * i + 2] = posicion.getZ(i);
    }

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      expect(Number.isFinite(u)).toBe(true);
      expect(Number.isFinite(v)).toBe(true);
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    // u avanza aguas abajo a lo largo de todo el cauce y es negativa en
    // la cabecera (detrás de la primera fila); v cubre el ancho lateral.
    expect(minU).toBeLessThan(-0.3);
    expect(maxU).toBeGreaterThan(10);
    expect(maxV - minV).toBeGreaterThan(0.8);
    expect(Math.abs(minV)).toBeLessThan(0.7);
    expect(Math.abs(maxV)).toBeLessThan(0.7);

    // Posiciones, índices y normales no cambian.
    for (let i = 0; i < posicionAntes.length; i++) {
      expect((posicion.array as Float32Array)[i]).toBe(posicionAntes[i]);
    }
    if (normalesAntes !== null) {
      expect(normalAntes).toBeDefined();
      const normalActual = geometria.getAttribute('normal');
      const arrayActual = normalActual?.array as Float32Array | undefined;
      expect(arrayActual).toBeDefined();
      if (arrayActual !== undefined) {
        for (let i = 0; i < normalesAntes.length; i++) {
          expect(arrayActual[i]).toBe(normalesAntes[i]);
        }
      }
    }
    expect(geometria.index).toBe(indice);
    for (let i = 0; i < indicesAntes.length; i++) {
      expect(indice.getX(i)).toBe(indicesAntes[i]);
    }

    // Sin una línea central reconocible no inventa UVs.
    expect(generarUvsCorrienteRio(new THREE.BufferGeometry(), 8)).toBe(false);
    const suelta = new THREE.BufferGeometry();
    suelta.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    expect(generarUvsCorrienteRio(suelta, 8)).toBe(false);
  });

  it('solo aplica la corriente a la malla del río y anima sus tres texturas', () => {
    const mallasRio = new Set<THREE.Mesh>(recolectarMallas(escenario, 'rio'));
    expect(mallasRio.has(mallaRio)).toBe(true);
    expect(mallaRio.geometry.hasAttribute('uv')).toBe(false);

    // Estado original del río, el mar, el puente y el resto de mallas.
    const materialRioOriginal = mallaRio.material;
    expect(materialRioOriginal).toBeInstanceOf(THREE.MeshStandardMaterial);
    if (!(materialRioOriginal instanceof THREE.MeshStandardMaterial)) {
      throw new Error('El material original del río debería ser PBR.');
    }
    expect(materialRioOriginal.name).toBe('agua_rio');
    expect(materialRioOriginal.color.getHex()).toBe(0x4b99b8);
    expect(materialRioOriginal.roughness).toBeCloseTo(0.15, 5);
    expect(materialRioOriginal.map).toBeNull();
    expect(materialRioOriginal.normalMap).toBeNull();
    expect(materialRioOriginal.roughnessMap).toBeNull();

    const mallasMar = recolectarMallas(escenario, 'agua');
    expect(mallasMar.length).toBeGreaterThan(0);
    const mallaMar = mallasMar[0];
    if (mallaMar === undefined) {
      throw new Error('El GLB real no contiene malla de mar.');
    }
    const materialMarAntes = mallaMar.material;
    expect(materialMarAntes).toBeInstanceOf(THREE.MeshStandardMaterial);
    if (!(materialMarAntes instanceof THREE.MeshStandardMaterial)) {
      throw new Error('El material del mar debería ser PBR.');
    }
    expect(materialMarAntes.name).toBe('agua');
    expect(materialMarAntes.color.getHex()).toBe(0x4b99b8);
    expect(materialMarAntes.map).toBeNull();

    const mallasPuente = recolectarMallas(escenario, 'puente');
    expect(mallasPuente.length).toBeGreaterThan(0);

    const otrasMallas: Array<{ readonly malla: THREE.Mesh; readonly materiales: THREE.Material[] }> =
      [];
    escenario.modelo.traverse((objeto) => {
      if (objeto instanceof THREE.Mesh && !mallasRio.has(objeto)) {
        otrasMallas.push({ malla: objeto, materiales: materialesDe(objeto) });
      }
    });
    expect(otrasMallas.length).toBeGreaterThan(0);

    // Instantánea de la geometría y transformación del río.
    const geometriaRio = mallaRio.geometry;
    const posicionRio = geometriaRio.getAttribute('position');
    const indiceRio = geometriaRio.index;
    if (posicionRio === undefined || indiceRio === null) {
      throw new Error('La malla del río no tiene posición o índice.');
    }
    const posicionesOriginales = new Float32Array(posicionRio.count * 3);
    for (let i = 0; i < posicionRio.count; i++) {
      posicionesOriginales[3 * i] = posicionRio.getX(i);
      posicionesOriginales[3 * i + 1] = posicionRio.getY(i);
      posicionesOriginales[3 * i + 2] = posicionRio.getZ(i);
    }
    const indicesOriginales = Array.from({ length: indiceRio.count }, (_, i) => indiceRio.getX(i));
    const normalesRio = geometriaRio.getAttribute('normal');
    const normalesOriginales =
      normalesRio === undefined ? null : new Float32Array(normalesRio.array as Float32Array);
    const userDataAntes = JSON.stringify(mallaRio.userData);
    mallaRio.updateMatrixWorld(true);
    const matrizAntes = mallaRio.matrixWorld.clone();

    const corriente = crearCorrienteRio(escenario, { tamanoTextura: 64 });
    expect(corriente.desplazamiento).toBeCloseTo(0, 10);

    // La malla del río recibe un material clonado con los mapas de corriente.
    expect(mallaRio.material).not.toBe(materialRioOriginal);
    expect(mallaRio.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    if (!(mallaRio.material instanceof THREE.MeshStandardMaterial)) {
      throw new Error('La malla del río debería conservar un material PBR.');
    }
    const materialCorriente = mallaRio.material;
    expect(materialCorriente.name).toBe('agua_rio_corriente');
    expect(materialCorriente.color.getHex()).toBe(0xffffff);
    expect(materialCorriente.roughness).toBe(1);
    expect(materialCorriente.metalness).toBe(0);
    expect(materialCorriente.normalScale.x).toBeCloseTo(PARAMETROS_CORRIENTE.fuerzaNormal, 10);
    expect(materialCorriente.normalScale.y).toBeCloseTo(PARAMETROS_CORRIENTE.fuerzaNormal, 10);

    expect(materialCorriente.map).toBeInstanceOf(THREE.DataTexture);
    expect(materialCorriente.normalMap).toBeInstanceOf(THREE.DataTexture);
    expect(materialCorriente.roughnessMap).toBeInstanceOf(THREE.DataTexture);
    if (
      !(materialCorriente.map instanceof THREE.DataTexture) ||
      !(materialCorriente.normalMap instanceof THREE.DataTexture) ||
      !(materialCorriente.roughnessMap instanceof THREE.DataTexture)
    ) {
      throw new Error('Los tres mapas de la corriente deberían ser DataTexture.');
    }
    const texturaColor = materialCorriente.map;
    const texturaNormal = materialCorriente.normalMap;
    const texturaRugosidad = materialCorriente.roughnessMap;

    const mapas = crearMapasCorriente(64);
    expect(datosDeImagen(texturaColor).width).toBe(64);
    expect(datosDeImagen(texturaColor).height).toBe(64);
    expect(datosDeImagen(texturaColor).data).toEqual(mapas.color);
    expect(datosDeImagen(texturaNormal).data).toEqual(mapas.normal);
    expect(datosDeImagen(texturaRugosidad).data).toEqual(mapas.rugosidad);

    expect(texturaColor.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(texturaNormal.colorSpace).toBe(THREE.NoColorSpace);
    expect(texturaRugosidad.colorSpace).toBe(THREE.NoColorSpace);
    for (const textura of [texturaColor, texturaNormal, texturaRugosidad]) {
      expect(textura.wrapS).toBe(THREE.RepeatWrapping);
      expect(textura.wrapT).toBe(THREE.RepeatWrapping);
      expect(textura.anisotropy).toBe(PARAMETROS_CORRIENTE.anisotropia);
      expect(textura.generateMipmaps).toBe(true);
      expect(textura.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(textura.magFilter).toBe(THREE.LinearFilter);
    }

    // El material original del río no se muta.
    expect(materialRioOriginal.name).toBe('agua_rio');
    expect(materialRioOriginal.color.getHex()).toBe(0x4b99b8);
    expect(materialRioOriginal.roughness).toBeCloseTo(0.15, 5);
    expect(materialRioOriginal.map).toBeNull();
    expect(materialRioOriginal.normalMap).toBeNull();
    expect(materialRioOriginal.roughnessMap).toBeNull();

    // El mar, el puente y cualquier otra malla conservan EXACTAMENTE sus
    // materiales originales (misma instancia y propiedades).
    expect(mallaMar.material).toBe(materialMarAntes);
    expect(materialMarAntes.name).toBe('agua');
    expect(materialMarAntes.color.getHex()).toBe(0x4b99b8);
    expect(materialMarAntes.roughness).toBeCloseTo(0.15, 5);
    expect(materialMarAntes.map).toBeNull();
    expect(materialMarAntes.normalMap).toBeNull();
    expect(materialMarAntes.roughnessMap).toBeNull();
    for (const otra of otrasMallas) {
      const despues = materialesDe(otra.malla);
      expect(despues).toHaveLength(otra.materiales.length);
      for (let i = 0; i < otra.materiales.length; i++) {
        expect(despues[i]).toBe(otra.materiales[i]);
      }
    }

    // La geometría del río gana UVs pero conserva posiciones, normales,
    // índices, transformación y userData.
    expect(geometriaRio.getAttribute('position')).toBe(posicionRio);
    expect(geometriaRio.index).toBe(indiceRio);
    expect(geometriaRio.getAttribute('normal')).toBe(normalesRio);
    for (let i = 0; i < posicionesOriginales.length; i++) {
      expect((posicionRio.array as Float32Array)[i]).toBe(posicionesOriginales[i]);
    }
    for (let i = 0; i < indicesOriginales.length; i++) {
      expect(indiceRio.getX(i)).toBe(indicesOriginales[i]);
    }
    if (normalesOriginales !== null && normalesRio !== undefined) {
      const arrayNormales = normalesRio.array as Float32Array;
      for (let i = 0; i < normalesOriginales.length; i++) {
        expect(arrayNormales[i]).toBe(normalesOriginales[i]);
      }
    }
    expect(geometriaRio.hasAttribute('uv')).toBe(true);
    expect(JSON.stringify(mallaRio.userData)).toBe(userDataAntes);
    mallaRio.updateMatrixWorld(true);
    expect(mallaRio.matrixWorld.equals(matrizAntes)).toBe(true);

    // Animación: avance aguas abajo, ignorando dt no positivos, y
    // envoltura de la fase en [0, 1) con las tres texturas sincronizadas.
    const desplazamientoDeTexturas = (): number[] => [
      texturaColor.offset.x,
      texturaNormal.offset.x,
      texturaRugosidad.offset.x,
    ];
    expect(desplazamientoDeTexturas()).toEqual([0, 0, 0]);

    corriente.actualizar(1);
    const esperadoUnSegundo =
      -PARAMETROS_CORRIENTE.velocidad / PARAMETROS_CORRIENTE.metrosPorTesela;
    expect(corriente.desplazamiento).toBeCloseTo(esperadoUnSegundo, 10);
    for (const offset of desplazamientoDeTexturas()) {
      expect(offset).toBeCloseTo(corriente.desplazamiento, 10);
    }

    const antesDeIgnorar = corriente.desplazamiento;
    corriente.actualizar(0);
    corriente.actualizar(-1);
    corriente.actualizar(Number.NaN);
    expect(corriente.desplazamiento).toBe(antesDeIgnorar);

    // A los 4 s la fase es 0,9 y a los 5 s envuelve a 0,125 (offset -0,125).
    for (let i = 0; i < 3; i++) {
      corriente.actualizar(1);
    }
    expect(corriente.desplazamiento).toBeCloseTo(-0.9, 10);
    for (const offset of desplazamientoDeTexturas()) {
      expect(offset).toBeCloseTo(-0.9, 10);
    }
    corriente.actualizar(1);
    expect(corriente.desplazamiento).toBeCloseTo(-0.125, 10);
    for (const offset of desplazamientoDeTexturas()) {
      expect(offset).toBeCloseTo(-0.125, 10);
    }

    // Muchos fotogramas: el desplazamiento sigue finito y en (-1, 0].
    for (let i = 0; i < 500; i++) {
      corriente.actualizar(0.1);
      expect(corriente.desplazamiento).toBeLessThanOrEqual(0);
      expect(corriente.desplazamiento).toBeGreaterThan(-1);
    }
    for (const offset of desplazamientoDeTexturas()) {
      expect(offset).toBeCloseTo(corriente.desplazamiento, 10);
    }
  });
});
