import { describe, expect, it } from 'vitest';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import { CerebroBot, crearGeneradorAleatorio } from './cerebro';
import type { SensorTransitable } from './cerebro';

/*
 * Pruebas unitarias del cerebro de los bots (lógica pura).
 *
 * El azar se inyecta siempre con un generador controlado para que las
 * pruebas sean deterministas: rumbo inicial, cambios periódicos de
 * rumbo, reacción ante bloqueo y rodeo de zonas no transitables (agua o
 * borde del terreno). También se comprueba que la intención cumple
 * `IntencionMovimiento`, que el esprint sigue desactivado, que los bots
 * no avanzan hacia zonas no transitables y que ya no existe el antiguo
 * límite circular de 26 m.
 *
 * No se prueban Three.js, Rapier ni el adaptador Bot: este módulo no los
 * conoce. El sensor de transitabilidad se inyecta como función pura.
 */

const PASO = 1 / 60;

/** Generador inyectado que recorre una secuencia fija de valores. */
function generadorFijo(valores: readonly number[]): () => number {
  let indice = 0;
  return () => {
    const valor = valores[Math.min(indice, valores.length - 1)] ?? 0.5;
    indice++;
    return valor;
  };
}

/** Diferencia angular más corta entre dos ángulos. */
function diferencia(objetivo: number, actual: number): number {
  return Math.atan2(Math.sin(objetivo - actual), Math.cos(objetivo - actual));
}

/** Normaliza un ángulo a (-π, π]. */
function normalizar(angulo: number): number {
  return Math.atan2(Math.sin(angulo), Math.cos(angulo));
}

/**
 * Mismas sondas delanteras que el cerebro, para comprobar desde fuera
 * que un rumbo es transitable.
 */
function rumboTransitable(
  esTransitable: SensorTransitable,
  x: number,
  z: number,
  rumbo: number,
  distancia = 1.5,
  muestras = 4,
): boolean {
  const dx = Math.sin(rumbo);
  const dz = Math.cos(rumbo);
  for (let i = 1; i <= muestras; i++) {
    const d = (distancia * i) / muestras;
    if (!esTransitable(x + dx * d, z + dz * d)) {
      return false;
    }
  }
  return true;
}

describe('CerebroBot: intención y exploración', () => {
  it('genera una intención compatible con la entrada humana y sin esprint', () => {
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable: () => true,
    });
    const intencion: IntencionMovimiento = cerebro;

    // Con aleatorio = 0,25 el rumbo inicial es 2π × 0,25 = π/2 (+X).
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(intencion.sprintActivo).toBe(false);

    cerebro.actualizar(PASO, 0, 0, Math.PI / 2);
    expect(intencion.avanzar).toBe(1);
    expect(intencion.girar).toBe(0);
    expect(intencion.sprintActivo).toBe(false);

    // Al moverse realmente por su rumbo no se considera bloqueado.
    cerebro.actualizar(PASO, 2 * PASO, 0, Math.PI / 2);
    expect(intencion.avanzar).toBe(1);
    expect(intencion.girar).toBe(0);
    expect(Number.isFinite(intencion.avanzar)).toBe(true);
    expect(Number.isFinite(intencion.girar)).toBe(true);
  });

  it('gira hacia el rumbo objetivo por el camino corto y frena si el desfase es grande', () => {
    // Rumbo inicial π/2: desde orientación 0 hay que aumentar el yaw
    // (girar en negativo, según la convención de movimiento.ts).
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable: () => true,
    });
    cerebro.actualizar(PASO, 0, 0, 0);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBeLessThan(0);
    expect(cerebro.girar).toBeGreaterThanOrEqual(-1);

    // Un desfase pequeño (0,1 rad) da un giro proporcional y avanza.
    cerebro.actualizar(PASO, 0, 0, Math.PI / 2 - 0.1);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBeCloseTo(-0.2, 10);

    // Un desfase de casi π supera el umbral: gira en el sitio (avanzar = 0).
    cerebro.actualizar(PASO, 0, 0, -Math.PI / 2);
    expect(cerebro.avanzar).toBe(0);
    expect(Math.abs(cerebro.girar)).toBe(1);
  });

  it('cambia de rumbo periódicamente tras el intervalo usando el azar inyectado', () => {
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25, 0.75]),
      esTransitable: () => true,
      intervaloCambioRumbo: 1,
      giroMaximoCambio: Math.PI / 2,
      tiempoReaccionBloqueo: 1000, // aísla el cambio periódico del bloqueo
    });

    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);

    // Antes de cumplirse el segundo no cambia el rumbo ni se gira.
    cerebro.actualizar(0.5, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);

    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(cerebro.girar).toBe(0);

    // Al completar 1 s: desvío = (2×0,75−1) × π/2 = +π/4 → 3π/4.
    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo((3 * Math.PI) / 4, 10);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBeLessThan(0);
  });

  it('es determinista con la misma semilla e independiente entre cerebros', () => {
    const salidaA: number[] = [];
    const salidaB: number[] = [];
    const cerebroA = new CerebroBot({
      aleatorio: crearGeneradorAleatorio(12345),
      esTransitable: () => true,
    });
    const cerebroB = new CerebroBot({
      aleatorio: crearGeneradorAleatorio(12345),
      esTransitable: () => true,
    });

    let x = 0;
    let z = 0;
    let orientacion = 0;
    for (let i = 0; i < 600; i++) {
      // Entrada idéntica para ambos cerebros: misma posición y orientación.
      cerebroA.actualizar(PASO, x, z, orientacion);
      cerebroB.actualizar(PASO, x, z, orientacion);
      salidaA.push(cerebroA.rumboObjetivo, cerebroA.avanzar, cerebroA.girar);
      salidaB.push(cerebroB.rumboObjetivo, cerebroB.avanzar, cerebroB.girar);

      // Simulación cinemática sencilla para no provocar bloqueos: avanza
      // a 2 m/s y gira a π rad/s según la intención.
      orientacion -= cerebroA.girar * Math.PI * PASO;
      const velocidad = cerebroA.avanzar * 2;
      x += Math.sin(orientacion) * velocidad * PASO;
      z += Math.cos(orientacion) * velocidad * PASO;
      // La orientación del personaje se mantiene en (-π, π].
      orientacion = normalizar(orientacion);
    }

    expect(salidaA).toEqual(salidaB);
    // El generador de la misma semilla también es reproducible.
    const g1 = crearGeneradorAleatorio(7);
    const g2 = crearGeneradorAleatorio(7);
    for (let i = 0; i < 20; i++) {
      const v = g1();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(v).toBe(g2());
    }
  });

  it('explora más allá del antiguo círculo seguro de 26 m', () => {
    // Sin límite circular: con todo transitable y rumbo fijo +X, el bot
    // recorre 40 m en 20 s a 2 m/s y supera ampliamente los 26 m.
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });
    let x = 0;
    let z = 0;
    let orientacion = Math.PI / 2;
    for (let i = 0; i < 20 * 60; i++) {
      cerebro.actualizar(PASO, x, z, orientacion);
      expect(cerebro.avanzar).toBe(1);
      orientacion = normalizar(orientacion - cerebro.girar * Math.PI * PASO);
      x += Math.sin(orientacion) * 2 * PASO;
      z += Math.cos(orientacion) * 2 * PASO;
    }
    expect(Math.hypot(x, z)).toBeGreaterThan(26);
    expect(x).toBeGreaterThan(30);
  });
});

describe('CerebroBot: bloqueo', () => {
  it('reacciona si no se desplaza pese a pedir avance: elige rumbo contrario y gira en el sitio', () => {
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0, 0.5]),
      esTransitable: () => true,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 0.5,
      velocidadMinimaBloqueo: 0.2,
    });
    expect(cerebro.rumboObjetivo).toBeCloseTo(0, 10);

    // Primera llamada: fija la posición anterior; todavía no bloqueo.
    cerebro.actualizar(0.1, 0, 0, 0);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);

    // Cuatro décimas más sin desplazarse: aún no se alcanza el umbral.
    for (let i = 0; i < 4; i++) {
      cerebro.actualizar(0.1, 0, 0, 0);
    }
    expect(cerebro.rumboObjetivo).toBeCloseTo(0, 10);
    expect(cerebro.avanzar).toBe(1);

    // Al completar 0,5 s bloqueado reacciona: azar 0,5 → rumbo opuesto.
    cerebro.actualizar(0.1, 0, 0, 0);
    expect(Math.cos(cerebro.rumboObjetivo)).toBeCloseTo(-1, 10);
    expect(Math.sin(cerebro.rumboObjetivo)).toBeCloseTo(0, 10);
    expect(cerebro.avanzar).toBe(0);
    expect(Math.abs(cerebro.girar)).toBe(1);

    // Cuando ya mira al rumbo contrario, deja de girar y vuelve a avanzar.
    const rumboContrario = cerebro.rumboObjetivo;
    cerebro.actualizar(0.1, 0, 0, rumboContrario);
    expect(cerebro.girar).toBe(0);
    expect(cerebro.avanzar).toBe(1);

    // Y si avanza de verdad alejándose, el bloqueo queda limpio.
    cerebro.actualizar(0.1, 0, -0.2, rumboContrario);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);
  });

  it('no reacciona mientras gira en el sitio (avanzar ya es 0)', () => {
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25, 0.5]),
      esTransitable: () => true,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 0.2,
      velocidadMinimaBloqueo: 0.2,
    });

    // Rumbo π/2 y orientación opuesta: gira en el sitio con avanzar = 0.
    cerebro.actualizar(0.1, 0, 0, -Math.PI / 2);
    expect(cerebro.avanzar).toBe(0);
    expect(Math.abs(cerebro.girar)).toBe(1);

    // Aunque no cambie de posición, no está "bloqueado" porque no pide avanzar.
    for (let i = 0; i < 10; i++) {
      cerebro.actualizar(0.1, 0, 0, -Math.PI / 2);
    }
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(cerebro.avanzar).toBe(0);
  });

  it('ante un bloqueo elige un rumbo transitable y no se mueve hacia el agua', () => {
    // Detrás (z < -0,4) hay agua; el resto es tierra transitable.
    const esTransitable: SensorTransitable = (_x, z) => z > -0.4;
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0, 0.5]), // rumbo 0 (+Z), desvío nulo al reaccionar
      esTransitable,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 0.2,
      velocidadMinimaBloqueo: 0.2,
      muestrasRumbo: 36,
    });

    let x = 0;
    let z = 0;
    let orientacion = 0;
    for (let i = 0; i < 90; i++) {
      cerebro.actualizar(PASO, x, z, orientacion);
      if (cerebro.avanzar > 0) {
        // Solo pide avanzar si la dirección real tiene todas sus sondas en tierra.
        expect(rumboTransitable(esTransitable, x, z, orientacion)).toBe(true);
      }
      orientacion = normalizar(orientacion - cerebro.girar * Math.PI * PASO);
      const avance = cerebro.avanzar * 2 * PASO;
      x += Math.sin(orientacion) * avance;
      z += Math.cos(orientacion) * avance;
      expect(esTransitable(x, z)).toBe(true);
    }

    // El rumbo elegido no es el contrario puro (que apuntaba al agua).
    expect(rumboTransitable(esTransitable, 0, 0, cerebro.rumboObjetivo)).toBe(true);
    expect(Math.abs(diferencia(cerebro.rumboObjetivo, Math.PI))).toBeGreaterThan(0.1);
  });
});

describe('CerebroBot: límites del terreno y agua', () => {
  it('no avanza hacia una zona no transitable y elige un rumbo seguro', () => {
    // Orilla en x = 2: todo lo que queda a la derecha es agua.
    const esTransitable: SensorTransitable = (x) => x < 2;
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]), // rumbo inicial +X
      esTransitable,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 1000,
      muestrasRumbo: 36,
    });

    // En (0,6, 0) las sondas hacia +X (hasta x = 2,1) tocan agua.
    cerebro.actualizar(0.1, 0.6, 0, Math.PI / 2);
    expect(cerebro.avanzar).toBe(0); // no intenta avanzar hacia el agua
    expect(Math.abs(cerebro.girar)).toBe(1);

    // El rumbo objetivo elegido es transitable (todas sus sondas en tierra).
    expect(rumboTransitable(esTransitable, 0.6, 0, cerebro.rumboObjetivo)).toBe(true);
    expect(diferencia(cerebro.rumboObjetivo, Math.PI / 2)).not.toBeCloseTo(0, 5);

    // Al mirar ya hacia el rumbo seguro, deja de girar y vuelve a avanzar.
    cerebro.actualizar(0.1, 0.6, 0, cerebro.rumboObjetivo);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);
  });

  it('rodea la orilla sin entrar nunca en el agua y sigue explorando', () => {
    // Mar al este (x >= 2); toda la franja oeste es tierra.
    const esTransitable: SensorTransitable = (x) => x < 2;
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 1000,
    });

    let x = 0.6;
    let z = 0;
    let orientacion = Math.PI / 2;
    for (let i = 0; i < 300; i++) {
      cerebro.actualizar(PASO, x, z, orientacion);
      if (cerebro.avanzar > 0) {
        // Mientras pide avanzar, la dirección a la que mira es transitable.
        expect(rumboTransitable(esTransitable, x, z, orientacion)).toBe(true);
      }
      orientacion = normalizar(orientacion - cerebro.girar * Math.PI * PASO);
      const avance = cerebro.avanzar * 2 * PASO;
      x += Math.sin(orientacion) * avance;
      z += Math.cos(orientacion) * avance;
      // Ni el centro del bot ni sus sondas entran en el mar.
      expect(esTransitable(x, z)).toBe(true);
      expect(x).toBeLessThan(2);
    }

    // No se queda parado en la orilla: recorre varios metros de tierra.
    expect(Math.hypot(x - 0.6, z)).toBeGreaterThan(1);
  });

  it('un cambio periódico de rumbo que apunta al agua se sustituye por uno transitable', () => {
    // Zona de agua al sureste: x > 0,8 y z < -0,8.
    const esTransitable: SensorTransitable = (x, z) => !(x > 0.8 && z < -0.8);
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25, 0.75]),
      esTransitable,
      intervaloCambioRumbo: 1,
      giroMaximoCambio: Math.PI / 2,
      tiempoReaccionBloqueo: 1000,
    });

    // Inicialmente mira a +X (tierra). Tras 1 s el azar pide 3π/4
    // (+X, −Z), que apunta al agua; debe sustituirse por un rumbo seguro.
    cerebro.actualizar(0.5, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);

    expect(rumboTransitable(esTransitable, 0, 0, cerebro.rumboObjetivo)).toBe(true);
    expect(diferencia(cerebro.rumboObjetivo, (3 * Math.PI) / 4)).not.toBeCloseTo(0, 5);
    // Sigue avanzando porque la dirección actual (+X) es transitable.
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBeLessThan(0);
  });
});

describe('CerebroBot: cofres', () => {
  it('detecta el cofre más cercano solo a menos de 5 m y se orienta hacia él', () => {
    // Rumbo inicial +X (π/2): de frente hacia los cofres en +X.
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });

    // Exactamente a 5 m no se detecta: el límite es estrictamente menor.
    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, [{ id: 'limite', x: 5, z: 0 }]);
    expect(cerebro.objetivoCofre).toBeNull();
    expect(cerebro.faseCofreActual).toBe('ninguna');

    // Con varios a menos de 5 m elige el más cercano.
    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, [
      { id: 'limite', x: 5, z: 0 },
      { id: 'medio', x: 4, z: 0 },
      { id: 'cerca', x: 3, z: 0 },
    ]);
    expect(cerebro.objetivoCofre).toEqual({ id: 'cerca', x: 3, z: 0 });
    expect(cerebro.faseCofreActual).toBe('acercarse');
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);
  });

  it('se acerca, se retira al entrar en el radio y vuelve a acercarse al salir con margen', () => {
    const cofre = { id: 'casco', x: 0, z: 0 };
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.5]), // rumbo inicial π (-Z), hacia el cofre
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });

    cerebro.actualizar(PASO, 0, 3, Math.PI, [cofre]);
    expect(cerebro.objetivoCofre).toEqual(cofre);
    expect(cerebro.faseCofreActual).toBe('acercarse');
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);

    // Entrar en el radio de contacto (1,1 m) cambia a retirarse.
    cerebro.actualizar(PASO, 0, 1.05, Math.PI, [cofre]);
    expect(cerebro.faseCofreActual).toBe('retirarse');
    // El rumbo de retirada apunta en sentido contrario al cofre (+Z = 0).
    expect(cerebro.rumboObjetivo).toBeCloseTo(0, 10);

    // Mientras no se supera radio + margen (1,5 m) sigue retirándose.
    cerebro.actualizar(PASO, 0, 1.45, 0, [cofre]);
    expect(cerebro.faseCofreActual).toBe('retirarse');
    expect(cerebro.rumboObjetivo).toBeCloseTo(0, 10);

    // Al alcanzar 1,5 m vuelve a acercarse (nuevo contacto al reentrar).
    cerebro.actualizar(PASO, 0, 1.5, 0, [cofre]);
    expect(cerebro.faseCofreActual).toBe('acercarse');
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);
    expect(cerebro.objetivoCofre).toEqual(cofre);
  });

  it('olvida el cofre si deja de estar disponible y al reaparecer', () => {
    const cofre = { id: 'botas', x: 2, z: 0 };
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25]),
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });

    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, [cofre]);
    expect(cerebro.objetivoCofre).toEqual(cofre);
    expect(cerebro.faseCofreActual).toBe('acercarse');

    // Recogido por otro participante: la lista ya no lo contiene.
    cerebro.actualizar(PASO, 0.03, 0, Math.PI / 2, []);
    expect(cerebro.objetivoCofre).toBeNull();
    expect(cerebro.faseCofreActual).toBe('ninguna');

    // Vuelve a detectarlo y después lo olvida explícitamente (reaparición).
    cerebro.actualizar(PASO, 0.06, 0, Math.PI / 2, [cofre]);
    expect(cerebro.objetivoCofre).toEqual(cofre);
    cerebro.olvidarObjetivoCofre();
    expect(cerebro.objetivoCofre).toBeNull();
    expect(cerebro.faseCofreActual).toBe('ninguna');
  });

  it('hace un desvío lateral si se bloquea camino del cofre y luego retoma el rumbo', () => {
    const cofre = { id: 'salvavidas', x: 3, z: 0 };
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25, 0.25]),
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 0.2,
      velocidadMinimaBloqueo: 0.2,
      desvioMaximoReaccion: 0,
      duracionDesvioCofre: 0.3,
    });

    // Primer paso: fija posición previa y apunta directamente al cofre.
    cerebro.actualizar(0.2, 0, 0, Math.PI / 2, [cofre]);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);

    // Quieto durante 0,2 s: bloqueado, elige un desvío perpendicular.
    cerebro.actualizar(0.2, 0, 0, Math.PI / 2, [cofre]);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);

    // Durante la duración del desvío mantiene el rumbo lateral aunque se mueva
    // (0,3 m/s, por encima del umbral de bloqueo de 0,2 m/s).
    cerebro.actualizar(0.1, 0, -0.03, Math.PI / 2, [cofre]);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);
    cerebro.actualizar(0.1, 0, -0.06, Math.PI / 2, [cofre]);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);
    cerebro.actualizar(0.1, 0, -0.09, Math.PI / 2, [cofre]);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI, 10);

    // Agotado el desvío vuelve a apuntar al cofre.
    cerebro.actualizar(0.1, 0, -0.12, Math.PI, [cofre]);
    const directo = Math.atan2(cofre.x - 0, cofre.z - -0.12);
    expect(cerebro.rumboObjetivo).toBeCloseTo(directo, 6);
  });
});

describe('CerebroBot: reinicio para una partida nueva', () => {
  it('vuelve al rumbo inicial, reinicia su temporizador y no consume azar', () => {
    const consumos: number[] = [];
    const valores = [0.25, 0.75, 0.25];
    const aleatorio = (): number => {
      const valor = valores[Math.min(consumos.length, valores.length - 1)] ?? 0.5;
      consumos.push(valor);
      return valor;
    };
    const cerebro = new CerebroBot({
      aleatorio,
      esTransitable: () => true,
      intervaloCambioRumbo: 1,
      giroMaximoCambio: Math.PI / 2,
      tiempoReaccionBloqueo: 1000,
    });

    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(consumos).toHaveLength(1);

    // Tras 1 s cambia de rumbo usando el segundo valor (0,75).
    cerebro.actualizar(0.5, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.25, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo((3 * Math.PI) / 4, 10);
    expect(consumos).toHaveLength(2);
    expect(cerebro.girar).not.toBe(0);

    cerebro.reiniciar();

    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    expect(cerebro.avanzar).toBe(1);
    expect(cerebro.girar).toBe(0);
    // El reinicio no consume el generador aleatorio.
    expect(consumos).toHaveLength(2);

    // El temporizador vuelve a esperar el intervalo completo: antes de 1 s
    // no cambia el rumbo.
    cerebro.actualizar(0.5, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);
    cerebro.actualizar(0.5, 0, 0, Math.PI / 2);
    // Ahora consume el siguiente valor (0,25): desvío −π/4 desde el inicial.
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 4, 10);
    expect(consumos).toHaveLength(3);
  });

  it('olvida el bloqueo y las posiciones previas de la partida anterior', () => {
    const cerebro = new CerebroBot({
      aleatorio: generadorFijo([0.25, 0.5, 0.5, 0.5]),
      esTransitable: () => true,
      intervaloCambioRumbo: 100,
      tiempoReaccionBloqueo: 0.2,
      desvioMaximoReaccion: 0,
    });

    // Quieto en la misma posición durante dos pasos: se considera bloqueado
    // y cambia a un rumbo contrario (π/2 + π → −π/2).
    cerebro.actualizar(0.1, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.1, 0, 0, Math.PI / 2);
    cerebro.actualizar(0.1, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(-Math.PI / 2, 10);

    cerebro.reiniciar();
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);

    // Primer paso tras reiniciar: no hay posición previa con la que medir
    // desplazamiento, así que no se detecta bloqueo aunque siga quieto.
    cerebro.actualizar(0.2, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(Math.PI / 2, 10);

    // Pasos posteriores quietos sí acumulan bloqueo desde cero.
    cerebro.actualizar(0.2, 0, 0, Math.PI / 2);
    expect(cerebro.rumboObjetivo).toBeCloseTo(-Math.PI / 2, 10);
  });
});
