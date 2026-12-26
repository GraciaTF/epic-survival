import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { CamaraTerceraPersona } from './camara';
import type { ConsultaObstaculoCamara, PuntoMundo, SacudidaCamara } from './camara';
import type { Entrada } from './entrada';

/*
 * Pruebas de la sacudida de cámara de Epic Survival (docs/diseno.md §3.5,
 * aviso de terremoto) sobre `CamaraTerceraPersona`:
 *
 * - `fijarSacudida` activa la oscilación y `fijarSacudida(null)` la
 *   detiene restaurando exactamente la posición y orientación estables;
 * - el desplazamiento queda acotado por amplitud (1 ×, 0,65 × y 0,6 ×
 *   según el eje) y el balanceo por `giro`, sin acumularse entre pasos;
 * - la mirada sigue apuntando al foco y el balanceo se aplica alrededor
 *   del eje de mira;
 * - cambiar la intensidad mientras está activa no reinicia la fase,
 *   pero detenerla y volver a activarla sí;
 * - amplitud y giro a 0 desactivan la sacudida; las opciones inválidas
 *   se rechazan sin alterar el estado;
 * - las opciones de encuadre de la cámara y el giro/inclinación siguen
 *   funcionando igual con la sacudida.
 *
 * La cámara solo lee `giroCamara`, `inclinacionCamara` y `girar` de
 * `Entrada`; como las pruebas corren en Node (sin DOM), se inyecta una
 * entrada falsa con esas tres propiedades.
 */

interface EjesEntrada {
  giroCamara: number;
  inclinacionCamara: number;
  girar: number;
}

function crearEntradaFalsa(): { entrada: Entrada; ejes: EjesEntrada } {
  const ejes: EjesEntrada = { giroCamara: 0, inclinacionCamara: 0, girar: 0 };
  const entrada = {
    get giroCamara(): number {
      return ejes.giroCamara;
    },
    get inclinacionCamara(): number {
      return ejes.inclinacionCamara;
    },
    get girar(): number {
      return ejes.girar;
    },
  } as unknown as Entrada;
  return { entrada, ejes };
}

interface Banco {
  readonly objetivo: THREE.Object3D;
  /** Cámara con sacudida. */
  readonly perspectiva: THREE.PerspectiveCamera;
  /** Cámara gemela sin sacudida: posición estable de referencia. */
  readonly perspectivaEstable: THREE.PerspectiveCamera;
  readonly camara: CamaraTerceraPersona;
  readonly camaraEstable: CamaraTerceraPersona;
  readonly ejes: EjesEntrada;
}

function crearBanco(yaw = 0): Banco {
  const { entrada, ejes } = crearEntradaFalsa();
  const objetivo = new THREE.Object3D();
  objetivo.position.set(1, 2, 3);
  objetivo.rotation.y = yaw;
  const perspectiva = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const perspectivaEstable = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const camaraEstable = new CamaraTerceraPersona(perspectivaEstable, objetivo, entrada);
  const camara = new CamaraTerceraPersona(perspectiva, objetivo, entrada);
  return { objetivo, perspectiva, perspectivaEstable, camara, camaraEstable, ejes };
}

/** Avanza ambas cámaras (con y sin sacudida) el mismo paso. */
function avanzar(banco: Banco, paso: number): void {
  banco.camara.actualizar(paso);
  banco.camaraEstable.actualizar(paso);
}

/** Punto de mira al que apunta la cámara (foco sin suavizado). */
function focoDe(objetivo: THREE.Object3D): THREE.Vector3 {
  return new THREE.Vector3(
    objetivo.position.x,
    objetivo.position.y + CONFIG.camara.puntoMira,
    objetivo.position.z,
  );
}

/**
 * Balanceo aplicado alrededor del eje de mira local, en rad.
 *
 * Reconstruye con `lookAt` la orientación sin balanceo desde la misma
 * posición y compara con la orientación real: la diferencia debe ser una
 * rotación pura alrededor del eje Z local.
 */
function balanceoAplicado(
  camara: THREE.PerspectiveCamera,
  foco: THREE.Vector3,
): number {
  const referencia = new THREE.PerspectiveCamera();
  referencia.position.copy(camara.position);
  referencia.up.copy(camara.up);
  referencia.lookAt(foco);
  const relativa = referencia.quaternion.clone().invert().multiply(camara.quaternion);
  let angulo = 2 * Math.atan2(relativa.z, relativa.w);
  if (angulo > Math.PI) {
    angulo -= 2 * Math.PI;
  } else if (angulo < -Math.PI) {
    angulo += 2 * Math.PI;
  }
  return angulo;
}

const SACUDIDA_BASE: SacudidaCamara = {
  amplitud: 0.4,
  frecuencia: 25,
  giro: 0.08,
};

describe('CamaraTerceraPersona: encuadre inicial', () => {
  it('se coloca detrás del personaje con el encuadre configurado y mira al foco', () => {
    const { perspectiva, camara, objetivo } = crearBanco(0.3);
    const { distancia, altura, puntoMira } = CONFIG.camara;

    expect(camara.orientacion).toBeCloseTo(0.3, 12);
    expect(camara.inclinacion).toBeCloseTo(
      Math.atan2(altura - puntoMira, distancia),
      12,
    );
    expect(perspectiva.position.x).toBeCloseTo(
      objetivo.position.x - Math.sin(0.3) * distancia,
      10,
    );
    expect(perspectiva.position.y).toBeCloseTo(objetivo.position.y + altura, 10);
    expect(perspectiva.position.z).toBeCloseTo(
      objetivo.position.z - Math.cos(0.3) * distancia,
      10,
    );

    const foco = new THREE.Vector3(
      objetivo.position.x,
      objetivo.position.y + puntoMira,
      objetivo.position.z,
    );
    const direccion = perspectiva.getWorldDirection(new THREE.Vector3());
    const esperada = foco.sub(perspectiva.position).normalize();
    expect(direccion.dot(esperada)).toBeCloseTo(1, 10);
    expect(camara.sacudidaActiva).toBe(false);
  });

  it('acepta opciones personalizadas y aplica giro e inclinación al leer los ejes', () => {
    const { entrada, ejes } = crearEntradaFalsa();
    const objetivo = new THREE.Object3D();
    objetivo.position.set(1, 2, 3);
    objetivo.rotation.y = 0.2;
    const perspectiva = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    const camara = new CamaraTerceraPersona(perspectiva, objetivo, entrada, {
      distancia: 6,
      altura: 5,
      puntoMira: 2,
      sensibilidadGiro: 2,
    });

    // Radio = hipot(6, 3) → 6 m horizontales y 3 m verticales sobre el foco.
    expect(perspectiva.position.x).toBeCloseTo(1 - Math.sin(0.2) * 6, 10);
    expect(perspectiva.position.y).toBeCloseTo(2 + 2 + 3, 10);
    expect(perspectiva.position.z).toBeCloseTo(3 - Math.cos(0.2) * 6, 10);

    // Eje de cámara a tope durante 0,5 s: yaw −= 1 × 2 × 0,5 e inclinación
    // += 1 × 2 × 0,5, que supera el máximo y se limita a pitchMax.
    ejes.giroCamara = 1;
    ejes.inclinacionCamara = 1;
    camara.actualizar(0.5);
    expect(camara.orientacion).toBeCloseTo(0.2 - 1, 10);
    expect(Math.atan2(3, 6) + 1).toBeGreaterThan(CONFIG.camara.pitchMax);
    expect(camara.inclinacion).toBeCloseTo(CONFIG.camara.pitchMax, 10);

    // Las flechas usan la velocidad de giro del personaje, no la del ratón.
    ejes.giroCamara = 0;
    ejes.inclinacionCamara = 0;
    ejes.girar = 1;
    const yawAntes = camara.orientacion;
    camara.actualizar(0.25);
    expect(camara.orientacion).toBeCloseTo(
      yawAntes - CONFIG.movimiento.velocidadGiro * 0.25,
      10,
    );
  });
});

describe('CamaraTerceraPersona: sacudida de cámara', () => {
  it('activa la sacudida y fijarSacudida(null) restaura exactamente la posición estable', () => {
    const banco = crearBanco();
    const { camara, perspectiva, perspectivaEstable } = banco;

    expect(camara.sacudidaActiva).toBe(false);
    // Sin sacudida activa, fijar null no altera nada.
    camara.fijarSacudida(null);
    expect(camara.sacudidaActiva).toBe(false);

    camara.fijarSacudida(SACUDIDA_BASE);
    expect(camara.sacudidaActiva).toBe(true);

    let seHaMovido = false;
    for (let i = 0; i < 20; i++) {
      avanzar(banco, 1 / 60);
      if (perspectiva.position.distanceTo(perspectivaEstable.position) > 1e-4) {
        seHaMovido = true;
        break;
      }
    }
    expect(seHaMovido).toBe(true);

    camara.fijarSacudida(null);
    expect(camara.sacudidaActiva).toBe(false);
    avanzar(banco, 1 / 60);
    expect(perspectiva.position.x).toBeCloseTo(perspectivaEstable.position.x, 12);
    expect(perspectiva.position.y).toBeCloseTo(perspectivaEstable.position.y, 12);
    expect(perspectiva.position.z).toBeCloseTo(perspectivaEstable.position.z, 12);
    expect(
      Math.abs(perspectiva.quaternion.dot(perspectivaEstable.quaternion)),
    ).toBeCloseTo(1, 12);
    // En los pasos siguientes sigue siendo idéntica a la estable.
    avanzar(banco, 0.2);
    expect(perspectiva.position.x).toBeCloseTo(perspectivaEstable.position.x, 12);
    expect(perspectiva.position.y).toBeCloseTo(perspectivaEstable.position.y, 12);
    expect(perspectiva.position.z).toBeCloseTo(perspectivaEstable.position.z, 12);
    expect(
      Math.abs(perspectiva.quaternion.dot(perspectivaEstable.quaternion)),
    ).toBeCloseTo(1, 12);
  });

  it('acota el desplazamiento por amplitud, no lo acumula y conserva la mirada al foco', () => {
    const banco = crearBanco();
    const { camara, perspectiva, perspectivaEstable, objetivo } = banco;
    const amplitud = 0.5;
    const giro = 0.1;
    camara.fijarSacudida({ amplitud, frecuencia: 17, giro });

    const foco = focoDe(objetivo);
    const direccion = new THREE.Vector3();
    const esperada = new THREE.Vector3();
    let maxX = 0;
    let maxY = 0;
    let maxZ = 0;
    let maxBalanceo = 0;

    for (let i = 0; i < 300; i++) {
      avanzar(banco, 1 / 60);

      const dx = Math.abs(perspectiva.position.x - perspectivaEstable.position.x);
      const dy = Math.abs(perspectiva.position.y - perspectivaEstable.position.y);
      const dz = Math.abs(perspectiva.position.z - perspectivaEstable.position.z);
      expect(dx).toBeLessThanOrEqual(amplitud + 1e-9);
      expect(dy).toBeLessThanOrEqual(amplitud * 0.65 + 1e-9);
      expect(dz).toBeLessThanOrEqual(amplitud * 0.6 + 1e-9);
      maxX = Math.max(maxX, dx);
      maxY = Math.max(maxY, dy);
      maxZ = Math.max(maxZ, dz);

      // La mirada sigue apuntando al foco desde la posición desplazada y
      // el balanceo no supera el máximo configurado.
      perspectiva.getWorldDirection(direccion);
      esperada.copy(foco).sub(perspectiva.position).normalize();
      expect(direccion.dot(esperada)).toBeCloseTo(1, 9);
      const balanceo = Math.abs(balanceoAplicado(perspectiva, foco));
      expect(balanceo).toBeLessThanOrEqual(giro + 1e-9);
      maxBalanceo = Math.max(maxBalanceo, balanceo);
    }

    // En 5 s la oscilación recorre todo el rango: no se queda pegada al
    // primer desplazamiento ni se acumula fuera de los límites.
    expect(maxX).toBeGreaterThan(amplitud * 0.9);
    expect(maxY).toBeGreaterThan(amplitud * 0.65 * 0.9);
    expect(maxZ).toBeGreaterThan(amplitud * 0.6 * 0.9);
    expect(maxBalanceo).toBeGreaterThan(giro * 0.9);
  });

  it('cambiar la intensidad mientras está activa no reinicia la fase', () => {
    const banco = crearBanco();
    const { camara, perspectiva, perspectivaEstable, objetivo } = banco;
    const foco = focoDe(objetivo);
    camara.fijarSacudida({ amplitud: 0.4, frecuencia: 10, giro: 0.1 });
    avanzar(banco, 0.25);

    // Se re-fija con otra amplitud y giro: el tiempo acumulado sigue y la
    // fase total es 0,25 + 0,15 = 0,4 s (no 0,15 s).
    camara.fijarSacudida({ amplitud: 0.2, frecuencia: 10, giro: 0.05 });
    expect(camara.sacudidaActiva).toBe(true);
    avanzar(banco, 0.15);

    const tiempo = 0.25 + 0.15;
    const fase = tiempo * 10;
    expect(
      perspectiva.position.x - perspectivaEstable.position.x,
    ).toBeCloseTo(Math.sin(fase) * 0.2, 10);
    expect(
      perspectiva.position.y - perspectivaEstable.position.y,
    ).toBeCloseTo(Math.cos(fase * 1.31) * 0.2 * 0.65, 10);
    expect(
      perspectiva.position.z - perspectivaEstable.position.z,
    ).toBeCloseTo(Math.sin(fase * 0.73) * 0.2 * 0.6, 10);
    expect(balanceoAplicado(perspectiva, foco)).toBeCloseTo(
      Math.sin(fase * 0.91) * 0.05,
      10,
    );

    // Re-fijar exactamente los mismos parámetros tampoco reinicia la fase.
    const antes = perspectiva.position.clone();
    const faseAntes = balanceoAplicado(perspectiva, foco);
    camara.fijarSacudida({ amplitud: 0.2, frecuencia: 10, giro: 0.05 });
    expect(camara.sacudidaActiva).toBe(true);
    expect(perspectiva.position.equals(antes)).toBe(true);
    expect(balanceoAplicado(perspectiva, foco)).toBe(faseAntes);
  });

  it('detener y volver a activar reinicia la fase desde cero', () => {
    const banco = crearBanco();
    const { camara, perspectiva, perspectivaEstable, objetivo } = banco;
    const foco = focoDe(objetivo);
    camara.fijarSacudida({ amplitud: 0.4, frecuencia: 10, giro: 0.1 });
    avanzar(banco, 0.4);

    camara.fijarSacudida(null);
    expect(camara.sacudidaActiva).toBe(false);
    avanzar(banco, 0.02);
    expect(perspectiva.position.distanceTo(perspectivaEstable.position)).toBeCloseTo(
      0,
      12,
    );

    // Nueva activación: el tiempo vuelve a 0 y tras 0,1 s la fase es 1 rad.
    camara.fijarSacudida({ amplitud: 0.2, frecuencia: 10, giro: 0.05 });
    expect(camara.sacudidaActiva).toBe(true);
    avanzar(banco, 0.1);
    const fase = 0.1 * 10;
    expect(
      perspectiva.position.x - perspectivaEstable.position.x,
    ).toBeCloseTo(Math.sin(fase) * 0.2, 10);
    expect(
      perspectiva.position.y - perspectivaEstable.position.y,
    ).toBeCloseTo(Math.cos(fase * 1.31) * 0.2 * 0.65, 10);
    expect(
      perspectiva.position.z - perspectivaEstable.position.z,
    ).toBeCloseTo(Math.sin(fase * 0.73) * 0.2 * 0.6, 10);
    expect(balanceoAplicado(perspectiva, foco)).toBeCloseTo(
      Math.sin(fase * 0.91) * 0.05,
      10,
    );
  });

  it('amplitud 0 y giro 0 desactiva; amplitud 0 con giro mantiene solo el balanceo', () => {
    const banco = crearBanco();
    const { camara, perspectiva, perspectivaEstable, objetivo } = banco;
    const foco = focoDe(objetivo);

    camara.fijarSacudida({ amplitud: 0, frecuencia: 20, giro: 0 });
    expect(camara.sacudidaActiva).toBe(false);

    camara.fijarSacudida({ amplitud: 0, frecuencia: 20, giro: 0.1 });
    expect(camara.sacudidaActiva).toBe(true);
    avanzar(banco, 0.1);

    // Sin amplitud no hay desplazamiento, pero sí balanceo alrededor de la mira.
    expect(perspectiva.position.x).toBeCloseTo(perspectivaEstable.position.x, 12);
    expect(perspectiva.position.y).toBeCloseTo(perspectivaEstable.position.y, 12);
    expect(perspectiva.position.z).toBeCloseTo(perspectivaEstable.position.z, 12);
    const direccion = perspectiva.getWorldDirection(new THREE.Vector3());
    const direccionEstable = perspectivaEstable.getWorldDirection(new THREE.Vector3());
    expect(direccion.dot(direccionEstable)).toBeCloseTo(1, 10);
    expect(balanceoAplicado(perspectiva, foco)).toBeCloseTo(
      Math.sin(0.1 * 20 * 0.91) * 0.1,
      10,
    );

    // Giro 0 con amplitud: hay desplazamiento, pero la cámara no se balancea
    // (su eje derecho local sigue siendo horizontal, como en lookAt).
    camara.fijarSacudida({ amplitud: 0.3, frecuencia: 20, giro: 0 });
    expect(camara.sacudidaActiva).toBe(true);
    avanzar(banco, 0.2);
    expect(
      Math.abs(perspectiva.position.x - perspectivaEstable.position.x) +
        Math.abs(perspectiva.position.y - perspectivaEstable.position.y) +
        Math.abs(perspectiva.position.z - perspectivaEstable.position.z),
    ).toBeGreaterThan(0.01);
    const derechaLocal = new THREE.Vector3(1, 0, 0).applyQuaternion(
      perspectiva.quaternion,
    );
    expect(derechaLocal.y).toBeCloseTo(0, 10);
  });

  it('el balanceo es una rotación pura alrededor del eje de mira local', () => {
    const banco = crearBanco(0.7);
    const { camara, perspectiva, perspectivaEstable, objetivo } = banco;
    camara.fijarSacudida({ amplitud: 0, frecuencia: 20, giro: 0.1 });
    avanzar(banco, 0.1);

    const relativa = perspectivaEstable.quaternion
      .clone()
      .invert()
      .multiply(perspectiva.quaternion);
    // Solo componente Z (giro alrededor de la mirada), sin cabeceo ni alabeo.
    expect(relativa.x).toBeCloseTo(0, 12);
    expect(relativa.y).toBeCloseTo(0, 12);
    expect(relativa.length()).toBeCloseTo(1, 12);
    expect(Math.abs(relativa.z)).toBeGreaterThan(0.01);
    // El ángulo relativo es el balanceo esperado.
    expect(balanceoAplicado(perspectiva, focoDe(objetivo))).toBeCloseTo(
      Math.sin(0.1 * 20 * 0.91) * 0.1,
      10,
    );
  });
});

describe('CamaraTerceraPersona: validación de la sacudida', () => {
  it('rechaza amplitud, giro y frecuencia no válidos sin alterar el estado', () => {
    const banco = crearBanco();
    const { camara } = banco;

    const invalidas: SacudidaCamara[] = [
      { ...SACUDIDA_BASE, amplitud: -0.1 },
      { ...SACUDIDA_BASE, amplitud: Number.NaN },
      { ...SACUDIDA_BASE, amplitud: Number.POSITIVE_INFINITY },
      { ...SACUDIDA_BASE, amplitud: Number.NEGATIVE_INFINITY },
      { ...SACUDIDA_BASE, giro: -0.1 },
      { ...SACUDIDA_BASE, giro: Number.NaN },
      { ...SACUDIDA_BASE, giro: Number.POSITIVE_INFINITY },
      { ...SACUDIDA_BASE, giro: Number.NEGATIVE_INFINITY },
      { ...SACUDIDA_BASE, frecuencia: 0 },
      { ...SACUDIDA_BASE, frecuencia: -5 },
      { ...SACUDIDA_BASE, frecuencia: Number.NaN },
      { ...SACUDIDA_BASE, frecuencia: Number.POSITIVE_INFINITY },
    ];

    // Sin sacudida previa: un intento inválido no la activa.
    for (const sacudida of invalidas) {
      expect(() => camara.fijarSacudida(sacudida)).toThrow(
        /Sacudida de cámara no válida/,
      );
      expect(camara.sacudidaActiva).toBe(false);
    }

    // Con una sacudida activa: un intento inválido no la altera.
    camara.fijarSacudida(SACUDIDA_BASE);
    expect(camara.sacudidaActiva).toBe(true);
    for (const sacudida of invalidas) {
      expect(() => camara.fijarSacudida(sacudida)).toThrow(
        /Sacudida de cámara no válida/,
      );
      expect(camara.sacudidaActiva).toBe(true);
    }
  });
});

describe('CamaraTerceraPersona: reinicio para una partida nueva', () => {
  it('restaura yaw, pitch, foco y encuadre iniciales y elimina la sacudida', () => {
    const banco = crearBanco(0.5);
    const { camara, camaraEstable, objetivo, perspectiva, perspectivaEstable, ejes } = banco;

    // Estado alterado: giro, inclinación, seguimiento y sacudida activa.
    camara.fijarSacudida(SACUDIDA_BASE);
    ejes.giroCamara = 1;
    ejes.inclinacionCamara = 0.6;
    ejes.girar = -0.5;
    avanzar(banco, 0.2);
    expect(camara.sacudidaActiva).toBe(true);
    expect(camara.orientacion).not.toBeCloseTo(0.5, 4);

    // Partida nueva: el personaje se recoloca en otro punto con orientación 0.
    objetivo.position.set(-4, 1, 2);
    objetivo.rotation.y = 0;
    ejes.giroCamara = 0;
    ejes.inclinacionCamara = 0;
    ejes.girar = 0;

    camara.reiniciar();

    expect(camara.sacudidaActiva).toBe(false);
    expect(camara.orientacion).toBeCloseTo(0, 12);
    expect(camara.inclinacion).toBeCloseTo(
      Math.atan2(CONFIG.camara.altura - CONFIG.camara.puntoMira, CONFIG.camara.distancia),
      12,
    );
    // Encuadre inicial exacto alrededor del nuevo objetivo, sin retardo pendiente.
    expect(perspectiva.position.x).toBeCloseTo(-4, 10);
    expect(perspectiva.position.y).toBeCloseTo(1 + CONFIG.camara.altura, 10);
    expect(perspectiva.position.z).toBeCloseTo(2 - CONFIG.camara.distancia, 10);
    const foco = new THREE.Vector3(-4, 1 + CONFIG.camara.puntoMira, 2);
    const direccion = perspectiva.getWorldDirection(new THREE.Vector3());
    expect(direccion.dot(foco.clone().sub(perspectiva.position).normalize())).toBeCloseTo(1, 10);

    // Sin residuos de la sacudida: con los ejes a 0 coincide con una cámara
    // estable en el mismo encuadre.
    camaraEstable.reiniciar();
    avanzar(banco, 0.1);
    expect(perspectiva.position.x).toBeCloseTo(perspectivaEstable.position.x, 12);
    expect(perspectiva.position.y).toBeCloseTo(perspectivaEstable.position.y, 12);
    expect(perspectiva.position.z).toBeCloseTo(perspectivaEstable.position.z, 12);
    // `angleTo` devuelve el ángulo de cuaterniones (float32 de Three.js):
    // el residual es del orden de 1e-8, no exactamente 0.
    expect(perspectiva.quaternion.angleTo(perspectivaEstable.quaternion)).toBeLessThan(1e-6);
  });

  it('toma el yaw inicial de la orientación actual del objetivo', () => {
    const banco = crearBanco(0.5);
    banco.objetivo.position.set(5, 0, -3);
    banco.objetivo.rotation.y = -1.2;

    banco.camara.reiniciar();

    expect(banco.camara.orientacion).toBeCloseTo(-1.2, 12);
    expect(banco.perspectiva.position.x).toBeCloseTo(
      5 - Math.sin(-1.2) * CONFIG.camara.distancia,
      10,
    );
    expect(banco.perspectiva.position.y).toBeCloseTo(CONFIG.camara.altura, 10);
    expect(banco.perspectiva.position.z).toBeCloseTo(
      -3 - Math.cos(-1.2) * CONFIG.camara.distancia,
      10,
    );
  });
});

/*
 * Pruebas de la colisión de la cámara (paso 8) con una consulta de
 * obstáculos controlable:
 *
 * - sin obstáculo se conserva exactamente el encuadre habitual;
 * - un obstáculo acerca la cámara en el acto hasta el margen anterior al
 *   impacto, nunca más allá del propio impacto;
 * - al desaparecer el obstáculo la distancia se recupera suavemente y sin
 *   saltos hasta el radio original;
 * - un obstáculo fijo no provoca oscilaciones (la consulta se lanza
 *   siempre hacia la posición deseada completa);
 * - giro, inclinación y mirada al foco siguen funcionando con colisión;
 * - `reiniciar` descarta la distancia acortada y vuelve a consultar.
 */

interface LlamadaConsulta {
  readonly origen: PuntoMundo;
  readonly direccion: PuntoMundo;
  readonly distanciaMaxima: number;
}

interface ObstaculoControlable {
  distancia: number | null;
  readonly llamadas: readonly LlamadaConsulta[];
  readonly consulta: ConsultaObstaculoCamara;
}

function crearObstaculoControlable(distanciaInicial: number | null): ObstaculoControlable {
  let distancia: number | null = distanciaInicial;
  const llamadas: LlamadaConsulta[] = [];
  return {
    get distancia(): number | null {
      return distancia;
    },
    set distancia(valor: number | null) {
      distancia = valor;
    },
    llamadas,
    consulta(origen, direccion, distanciaMaxima) {
      llamadas.push({
        origen: { x: origen.x, y: origen.y, z: origen.z },
        direccion: { x: direccion.x, y: direccion.y, z: direccion.z },
        distanciaMaxima,
      });
      return distancia;
    },
  };
}

interface AjustesColision {
  yaw: number;
  margenColision: number;
  distanciaMinima: number;
  retardoRecuperacion: number;
}

const AJUSTES_COLISION_BASE: AjustesColision = {
  yaw: 0,
  margenColision: 0.2,
  distanciaMinima: 0.1,
  retardoRecuperacion: 0.3,
};

interface BancoColision {
  readonly objetivo: THREE.Object3D;
  readonly perspectiva: THREE.PerspectiveCamera;
  readonly camara: CamaraTerceraPersona;
  readonly ejes: EjesEntrada;
  readonly obstaculo: ObstaculoControlable;
  readonly radio: number;
}

function crearBancoColision(
  distanciaInicial: number | null,
  sobremesa: Partial<AjustesColision> = {},
): BancoColision {
  const { entrada, ejes } = crearEntradaFalsa();
  const yaw = sobremesa.yaw ?? AJUSTES_COLISION_BASE.yaw;
  const margenColision = sobremesa.margenColision ?? AJUSTES_COLISION_BASE.margenColision;
  const distanciaMinima = sobremesa.distanciaMinima ?? AJUSTES_COLISION_BASE.distanciaMinima;
  const retardoRecuperacion =
    sobremesa.retardoRecuperacion ?? AJUSTES_COLISION_BASE.retardoRecuperacion;
  const objetivo = new THREE.Object3D();
  objetivo.position.set(1, 2, 3);
  objetivo.rotation.y = yaw;
  const obstaculo = crearObstaculoControlable(distanciaInicial);
  const perspectiva = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const camara = new CamaraTerceraPersona(perspectiva, objetivo, entrada, {
    consultaObstaculo: obstaculo.consulta,
    margenColision,
    distanciaMinima,
    retardoRecuperacion,
  });
  const radio = Math.hypot(
    CONFIG.camara.distancia,
    CONFIG.camara.altura - CONFIG.camara.puntoMira,
  );
  return { objetivo, perspectiva, camara, ejes, obstaculo, radio };
}

/** Dirección unitaria esférica del foco hacia la cámara deseada. */
function direccionEsferica(yaw: number, pitch: number): THREE.Vector3 {
  const cosPitch = Math.cos(pitch);
  return new THREE.Vector3(
    -Math.sin(yaw) * cosPitch,
    Math.sin(pitch),
    -Math.cos(yaw) * cosPitch,
  );
}

/** Distancia de la cámara al foco suavizado (objeto quieto: el foco es fijo). */
function distanciaAlFoco(banco: BancoColision): number {
  return banco.perspectiva.position.distanceTo(focoDe(banco.objetivo));
}

/** Comprueba que la cámara mira exactamente al foco. */
function esperarMiradaAlFoco(banco: BancoColision): void {
  const foco = focoDe(banco.objetivo);
  const direccion = banco.perspectiva.getWorldDirection(new THREE.Vector3());
  const esperada = foco.clone().sub(banco.perspectiva.position).normalize();
  expect(direccion.dot(esperada)).toBeCloseTo(1, 9);
}

describe('CamaraTerceraPersona: colisión con obstáculos', () => {
  it('sin obstáculo conserva la distancia y el encuadre habituales y consulta hacia la cámara deseada', () => {
    const banco = crearBancoColision(null);
    const { camara, perspectiva, objetivo, obstaculo, radio } = banco;
    const { distancia, altura } = CONFIG.camara;
    const foco = focoDe(objetivo);

    // El constructor ya consulta y, sin impacto, deja el encuadre histórico.
    expect(obstaculo.llamadas).toHaveLength(1);
    expect(camara.distanciaEfectiva).toBeCloseTo(radio, 12);
    expect(distanciaAlFoco(banco)).toBeCloseTo(radio, 10);
    expect(perspectiva.position.x).toBeCloseTo(objetivo.position.x, 10);
    expect(perspectiva.position.y).toBeCloseTo(objetivo.position.y + altura, 10);
    expect(perspectiva.position.z).toBeCloseTo(objetivo.position.z - distancia, 10);
    esperarMiradaAlFoco(banco);

    // La consulta sale del foco, con dirección unitaria hacia la cámara
    // deseada y alcance igual al radio completo.
    const primera = obstaculo.llamadas[0];
    expect(primera).toBeDefined();
    if (primera === undefined) {
      return;
    }
    expect(primera.origen.x).toBeCloseTo(foco.x, 10);
    expect(primera.origen.y).toBeCloseTo(foco.y, 10);
    expect(primera.origen.z).toBeCloseTo(foco.z, 10);
    expect(primera.distanciaMaxima).toBeCloseTo(radio, 12);
    const direccion = new THREE.Vector3(
      primera.direccion.x,
      primera.direccion.y,
      primera.direccion.z,
    );
    expect(direccion.length()).toBeCloseTo(1, 12);
    const direccionDeseada = perspectiva.position.clone().sub(foco).normalize();
    expect(direccion.dot(direccionDeseada)).toBeCloseTo(1, 10);

    // Durante muchos pasos se mantiene exactamente igual y se consulta
    // una vez por paso.
    for (let i = 0; i < 120; i++) {
      camara.actualizar(1 / 60);
      expect(camara.distanciaEfectiva).toBeCloseTo(radio, 12);
    }
    expect(obstaculo.llamadas).toHaveLength(121);
    expect(perspectiva.position.x).toBeCloseTo(objetivo.position.x, 10);
    expect(perspectiva.position.y).toBeCloseTo(objetivo.position.y + altura, 10);
    expect(perspectiva.position.z).toBeCloseTo(objetivo.position.z - distancia, 10);
    esperarMiradaAlFoco(banco);
  });

  it('con un obstáculo acerca la cámara en el acto hasta antes del impacto y nunca lo atraviesa', () => {
    const margen = 0.2;
    const banco = crearBancoColision(2.4, {
      margenColision: margen,
      distanciaMinima: 0.1,
    });
    const { camara, perspectiva, objetivo, radio } = banco;
    const foco = focoDe(objetivo);

    // Desde el constructor: 2,4 − 0,2 = 2,2 m; misma dirección esférica.
    expect(camara.distanciaEfectiva).toBeCloseTo(2.2, 12);
    expect(distanciaAlFoco(banco)).toBeCloseTo(2.2, 10);
    const direccion = direccionEsferica(camara.orientacion, camara.inclinacion);
    expect(
      perspectiva.position.clone().sub(foco).normalize().dot(direccion),
    ).toBeCloseTo(1, 10);
    esperarMiradaAlFoco(banco);

    // El obstáculo se acerca: la cámara se acerca en el mismo paso y
    // queda siempre antes del impacto.
    banco.obstaculo.distancia = 1.1;
    camara.actualizar(1 / 60);
    expect(camara.distanciaEfectiva).toBeCloseTo(1.1 - margen, 12);
    expect(perspectiva.position.distanceTo(foco)).toBeCloseTo(1.1 - margen, 10);
    expect(distanciaAlFoco(banco)).toBeLessThan(1.1);
    expect(
      perspectiva.position.clone().sub(foco).normalize().dot(direccion),
    ).toBeCloseTo(1, 10);
    esperarMiradaAlFoco(banco);

    // Impacto tan cerca que el margen quedaría por detrás del mínimo:
    // manda la distancia mínima, todavía antes del impacto.
    banco.obstaculo.distancia = 0.2;
    camara.actualizar(1 / 60);
    expect(camara.distanciaEfectiva).toBeCloseTo(0.1, 12);
    expect(camara.distanciaEfectiva).toBeLessThan(0.2);

    // Impacto aún más cerca que el mínimo: la cámara se queda en el
    // impacto, nunca más allá de él.
    banco.obstaculo.distancia = 0.05;
    camara.actualizar(1 / 60);
    expect(camara.distanciaEfectiva).toBeCloseTo(0.05, 12);
    expect(camara.distanciaEfectiva).toBeLessThanOrEqual(0.05);
    esperarMiradaAlFoco(banco);

    // Un obstáculo justo en el radio completo también acerca (deja el
    // margen); uno más allá del alcance se ignora.
    const bancoBorde = crearBancoColision(radio, { margenColision: margen });
    expect(bancoBorde.camara.distanciaEfectiva).toBeCloseTo(radio - margen, 12);
    const bancoLejos = crearBancoColision(radio + 1, { margenColision: margen });
    expect(bancoLejos.camara.distanciaEfectiva).toBeCloseTo(radio, 12);
  });

  it('ignora impactos no finitos o fuera del alcance', () => {
    for (const valor of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      const banco = crearBancoColision(valor);
      expect(banco.camara.distanciaEfectiva).toBeCloseTo(banco.radio, 12);
    }
  });

  it('al desaparecer el obstáculo recupera la distancia original suavemente y sin saltos', () => {
    const banco = crearBancoColision(2.4);
    const { camara, perspectiva, objetivo, radio } = banco;
    const foco = focoDe(objetivo);
    const paso = 1 / 60;
    expect(camara.distanciaEfectiva).toBeCloseTo(2.2, 12);

    // Desaparece el obstáculo: la recuperación es gradual, monótona y
    // cada paso avanza menos que el anterior (exponencial).
    banco.obstaculo.distancia = null;
    let anterior = camara.distanciaEfectiva;
    let incrementoAnterior = Number.POSITIVE_INFINITY;
    let primerIncremento = 0;
    for (let i = 0; i < 150; i++) {
      camara.actualizar(paso);
      const actual = camara.distanciaEfectiva;
      expect(actual).toBeLessThanOrEqual(radio + 1e-12);
      expect(actual).toBeGreaterThan(anterior);
      const incremento = actual - anterior;
      if (i === 0) {
        primerIncremento = incremento;
      }
      expect(incremento).toBeLessThanOrEqual(incrementoAnterior + 1e-12);
      expect(perspectiva.position.distanceTo(foco)).toBeCloseTo(actual, 10);
      esperarMiradaAlFoco(banco);
      anterior = actual;
      incrementoAnterior = incremento;
    }

    // Ni salto instantáneo al desaparecer ni estancamiento: el primer
    // paso solo recorre una fracción pequeña del hueco y a los 2,5 s casi
    // se ha restablecido el radio completo.
    expect(primerIncremento).toBeGreaterThan(0);
    expect(primerIncremento).toBeLessThan((radio - 2.2) * 0.1);
    expect(anterior).toBeLessThan(radio);
    expect(anterior).toBeCloseTo(radio, 2);
    expect(anterior).toBeGreaterThan(radio - 0.01);

    // Con tiempo suficiente vuelve exactamente al radio original.
    camara.actualizar(30);
    expect(camara.distanciaEfectiva).toBeCloseTo(radio, 12);
    expect(distanciaAlFoco(banco)).toBeCloseTo(radio, 10);
    esperarMiradaAlFoco(banco);
  });

  it('un obstáculo fijo no provoca oscilaciones y, si reaparece, vuelve a acercar sin atravesarlo', () => {
    const banco = crearBancoColision(2.0);
    const { camara, perspectiva, obstaculo, radio } = banco;
    expect(camara.distanciaEfectiva).toBeCloseTo(1.8, 12);

    // 2 s con el obstáculo fijo: distancia y posición constantes, sin
    // vibración; la consulta siempre apunta a la cámara deseada completa.
    const posicionInicial = perspectiva.position.clone();
    for (let i = 0; i < 120; i++) {
      camara.actualizar(1 / 60);
      expect(camara.distanciaEfectiva).toBeCloseTo(1.8, 12);
      expect(perspectiva.position.distanceTo(posicionInicial)).toBeLessThan(1e-12);
    }
    const ultima = obstaculo.llamadas[obstaculo.llamadas.length - 1];
    expect(ultima).toBeDefined();
    expect(ultima?.distanciaMaxima).toBeCloseTo(radio, 12);

    // Desaparece y empieza a recuperarse; antes de completar, reaparece el
    // mismo obstáculo: se acorta de nuevo en el acto y no lo atraviesa.
    obstaculo.distancia = null;
    for (let i = 0; i < 10; i++) {
      camara.actualizar(1 / 60);
    }
    expect(camara.distanciaEfectiva).toBeGreaterThan(1.8);
    expect(camara.distanciaEfectiva).toBeLessThan(radio);

    obstaculo.distancia = 2.0;
    camara.actualizar(1 / 60);
    expect(camara.distanciaEfectiva).toBeCloseTo(1.8, 12);
    expect(camara.distanciaEfectiva).toBeLessThan(2.0);
    expect(perspectiva.position.distanceTo(posicionInicial)).toBeLessThan(1e-10);
  });

  it('conserva giro, inclinación y mirada al foco con un obstáculo activo', () => {
    const banco = crearBancoColision(2.4, { yaw: 0.4 });
    const { camara, perspectiva, objetivo, ejes, obstaculo, radio } = banco;
    const foco = focoDe(objetivo);
    expect(camara.distanciaEfectiva).toBeCloseTo(2.2, 12);

    ejes.giroCamara = 0.7;
    ejes.inclinacionCamara = 0.2;
    ejes.girar = -0.3;
    const paso = 0.5;
    camara.actualizar(paso);

    const yawEsperado =
      0.4 - (0.7 * CONFIG.camara.sensibilidadGiro + -0.3 * CONFIG.movimiento.velocidadGiro) * paso;
    const pitchEsperado =
      Math.atan2(CONFIG.camara.altura - CONFIG.camara.puntoMira, CONFIG.camara.distancia) +
      0.2 * CONFIG.camara.sensibilidadGiro * paso;
    expect(camara.orientacion).toBeCloseTo(yawEsperado, 12);
    expect(camara.inclinacion).toBeCloseTo(pitchEsperado, 12);

    // La colisión se aplica en la nueva dirección, a la distancia acortada
    // por el obstáculo, sin alterar el encuadre angular.
    expect(camara.distanciaEfectiva).toBeCloseTo(2.2, 12);
    const direccion = direccionEsferica(yawEsperado, pitchEsperado);
    const desdeFoco = perspectiva.position.clone().sub(foco);
    expect(desdeFoco.length()).toBeCloseTo(2.2, 10);
    expect(desdeFoco.normalize().dot(direccion)).toBeCloseTo(1, 10);
    esperarMiradaAlFoco(banco);

    const ultima = obstaculo.llamadas[obstaculo.llamadas.length - 1];
    expect(ultima).toBeDefined();
    if (ultima === undefined) {
      return;
    }
    expect(ultima.distanciaMaxima).toBeCloseTo(radio, 12);
    const direccionConsultada = new THREE.Vector3(
      ultima.direccion.x,
      ultima.direccion.y,
      ultima.direccion.z,
    );
    expect(direccionConsultada.dot(direccion)).toBeCloseTo(1, 10);
  });

  it('reiniciar descarta la distancia acortada y vuelve a consultar el obstáculo', () => {
    const banco = crearBancoColision(2.4);
    const { camara, perspectiva, objetivo, obstaculo, radio } = banco;
    expect(camara.distanciaEfectiva).toBeCloseTo(2.2, 12);

    // Sin obstáculo, el reinicio recupera el radio completo en el acto
    // (sin esperar la recuperación suave).
    obstaculo.distancia = null;
    objetivo.position.set(-4, 1, 2);
    objetivo.rotation.y = 0;
    camara.reiniciar();
    expect(camara.distanciaEfectiva).toBeCloseTo(radio, 12);
    expect(perspectiva.position.x).toBeCloseTo(-4, 10);
    expect(perspectiva.position.y).toBeCloseTo(1 + CONFIG.camara.altura, 10);
    expect(perspectiva.position.z).toBeCloseTo(2 - CONFIG.camara.distancia, 10);
    esperarMiradaAlFoco(banco);

    // Con obstáculo, el reinicio vuelve a aplicar la colisión ya mismo.
    obstaculo.distancia = 1.5;
    camara.reiniciar();
    expect(camara.distanciaEfectiva).toBeCloseTo(1.3, 12);
    expect(perspectiva.position.distanceTo(focoDe(objetivo))).toBeCloseTo(1.3, 10);
    esperarMiradaAlFoco(banco);
  });
});
