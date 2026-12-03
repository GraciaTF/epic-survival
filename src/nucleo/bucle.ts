import type { Escena } from '../mundo/escena';

/*
 * Por qué la lógica avanza con un paso fijo y el dibujo se hace aparte:
 *
 * - Lógica a paso fijo (1/60 s): el estado del juego solo cambia en
 *   incrementos iguales de tiempo. Así el resultado es determinista
 *   (mismas entradas -> mismos resultados) e independiente de los FPS:
 *   el cubo, por ejemplo, gira a la misma velocidad real a 30, 60 o
 *   144 FPS. Si la lógica usara el tiempo transcurrido real de cada
 *   fotograma, en un equipo lento el juego iría más despacio y en uno
 *   rápido más deprisa.
 *
 * - Dibujo separado: representar la escena no exige un ritmo fijo; se
 *   dibuja una vez por fotograma a la frecuencia que permita el
 *   equipo (requestAnimationFrame). El acumulador de tiempo permite
 *   que ambos ritmos convivan: el tiempo real transcurre y se consume
 *   en pasos de lógica de 1/60 s, mientras el dibujo ocurre exactamente
 *   una vez por fotograma, con los controles de cámara actualizados.
 */

/** Duración de cada paso fijo de lógica: 1/60 de segundo. */
export const PASO_SEGUNDOS = 1 / 60;

/** Velocidad de giro del cubo de demostración (radianes por segundo). */
const VELOCIDAD_ROTACION_CUBO = 1;

/** Duración máxima admitida para un fotograma (segundos). */
const DURACION_MAXIMA_FOTOGRAMA = 0.25;

/** Máximo de pasos de lógica que se ejecutan en un mismo fotograma. */
const MAX_PASOS_POR_FOTOGRAMA = 5;

/** Control del bucle, para poder detenerlo. */
export interface Bucle {
  detener(): void;
}

/**
 * Inicia el bucle de ejecución de Epic Survival a partir de una escena
 * ya creada. La lógica avanza a pasos fijos de 1/60 s y el dibujo se
 * realiza una sola vez por fotograma.
 */
export function iniciarBucle(escena: Escena): Bucle {
  const { scene, camera, renderer, controls, cubo } = escena;

  // --- Contador de FPS (mide la frecuencia de dibujo) ---
  const contadorFps = document.createElement('div');
  contadorFps.textContent = 'FPS: --';
  contadorFps.style.position = 'fixed';
  contadorFps.style.top = '8px';
  contadorFps.style.left = '8px';
  contadorFps.style.padding = '4px 8px';
  contadorFps.style.fontFamily = 'monospace';
  contadorFps.style.fontSize = '12px';
  contadorFps.style.color = '#e8e8ec';
  contadorFps.style.backgroundColor = 'rgba(0, 0, 0, 0.55)';
  contadorFps.style.pointerEvents = 'none';
  contadorFps.style.zIndex = '1000';
  document.body.appendChild(contadorFps);

  let idFotograma = 0;
  let tiempoAnterior = performance.now();
  let acumuladorTiempo = 0;
  let fotogramasDibujados = 0;
  let tiempoUltimoContador = performance.now();

  /** Avanza la lógica del juego un paso fijo de tiempo. */
  function actualizar(paso: number): void {
    // Demostración: el cubo gira a velocidad constante (radianes/s * s).
    cubo.rotation.y += VELOCIDAD_ROTACION_CUBO * paso;
  }

  function fotograma(tiempoActual: number): void {
    idFotograma = requestAnimationFrame(fotograma);

    // --- 1) Lógica: pasos fijos gestionados con acumulador de tiempo ---
    let tiempoTranscurrido = (tiempoActual - tiempoAnterior) / 1000;
    tiempoAnterior = tiempoActual;

    // Tras una pestaña en segundo plano o un cuelgue, el primer
    // fotograma llega con un salto enorme de tiempo: se limita para
    // que el acumulador no provoque una avalancha de pasos de lógica.
    if (tiempoTranscurrido > DURACION_MAXIMA_FOTOGRAMA) {
      tiempoTranscurrido = DURACION_MAXIMA_FOTOGRAMA;
    } else if (tiempoTranscurrido < 0) {
      tiempoTranscurrido = 0;
    }

    acumuladorTiempo += tiempoTranscurrido;

    let pasosEjecutados = 0;
    while (acumuladorTiempo >= PASO_SEGUNDOS && pasosEjecutados < MAX_PASOS_POR_FOTOGRAMA) {
      actualizar(PASO_SEGUNDOS);
      acumuladorTiempo -= PASO_SEGUNDOS;
      pasosEjecutados++;
    }

    // Si aun así quedara tiempo pendiente, se descarta para no
    // acumular deuda de lógica (evita la "espiral de la muerte").
    if (acumuladorTiempo >= PASO_SEGUNDOS) {
      acumuladorTiempo %= PASO_SEGUNDOS;
    }

    // --- 2) Dibujo: una sola representación por fotograma ---
    controls.update();
    renderer.render(scene, camera);

    // --- 3) Contador de FPS sobre la frecuencia de dibujo ---
    fotogramasDibujados++;
    const transcurridoContador = tiempoActual - tiempoUltimoContador;
    if (transcurridoContador >= 1000) {
      const fps = (fotogramasDibujados * 1000) / transcurridoContador;
      contadorFps.textContent = `FPS: ${fps.toFixed(0)}`;
      fotogramasDibujados = 0;
      tiempoUltimoContador = tiempoActual;
    }
  }

  idFotograma = requestAnimationFrame(fotograma);

  return {
    detener(): void {
      cancelAnimationFrame(idFotograma);
      contadorFps.remove();
    },
  };
}
