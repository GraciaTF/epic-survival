import { CONFIG } from '../config';
import type { Escena } from '../mundo/escena';

/*
 * Por qué la lógica avanza con un paso fijo y el dibujo se hace aparte:
 *
 * - Lógica a paso fijo (1/60 s): el estado del juego solo cambia en
 *   incrementos iguales de tiempo. Así el resultado es determinista
 *   (mismas entradas -> mismos resultados) e independiente de los FPS:
 *   un personaje, por ejemplo, recorre la misma distancia real a 30, 60
 *   o 144 FPS. Si la lógica usara el tiempo transcurrido real de cada
 *   fotograma, en un equipo lento el juego iría más despacio y en uno
 *   rápido más deprisa.
 *
 * - Dibujo separado: representar la escena no exige un ritmo fijo; se
 *   dibuja una vez por fotograma a la frecuencia que permita el
 *   equipo (requestAnimationFrame). El acumulador de tiempo permite
 *   que ambos ritmos convivan: el tiempo real transcurre y se consume
 *   en pasos de lógica de 1/60 s, mientras el dibujo ocurre exactamente
 *   una vez por fotograma, con la fase de presentación (animaciones y
 *   cámara) actualizada.
 */

/*
 * Los tres parámetros numéricos del bucle (paso fijo, duración
 * máxima del fotograma y máximo de pasos por fotograma) viven en
 * src/config.ts; aquí solo se leen. `PASO_SEGUNDOS` se mantiene
 * exportado como alias para no romper a sus consumidores.
 */

/** Duración de cada paso fijo de lógica (CONFIG.bucle.paso: 1/60 s). */
export const PASO_SEGUNDOS = CONFIG.bucle.paso;

/** Duración máxima admitida para un fotograma (segundos). */
const DURACION_MAXIMA_FOTOGRAMA = CONFIG.bucle.duracionMaximaFotograma;

/** Máximo de pasos de lógica que se ejecutan en un mismo fotograma. */
const MAX_PASOS_POR_FOTOGRAMA = CONFIG.bucle.maxPasosPorFotograma;

/** Control del bucle, para poder detenerlo. */
export interface Bucle {
  detener(): void;
}

/**
 * Sistemas del juego que consume el bucle (los ensambla main.ts):
 *
 * - `actualizar` es la LÓGICA: se ejecuta a pasos fijos de 1/60 s
 *   (entrada, movimiento, y en el futuro peligros y colisiones).
 * - `dibujar` es la PRESENTACIÓN: se ejecuta una vez por fotograma
 *   con el tiempo real transcurrido (animaciones y cámara), justo
 *   antes de renderizar.
 *
 * El bucle no conoce ningún sistema concreto: solo invoca estos dos
 * métodos, de modo que añadir lógica o presentación no lo modifica.
 */
export interface Juego {
  /** Lógica a paso fijo: una vez por paso de 1/60 s. */
  actualizar(paso: number): void;
  /** Presentación: una vez por fotograma, antes de renderizar. */
  dibujar(dt: number): void;
}

/**
 * Inicia el bucle de ejecución de Epic Survival a partir de una escena
 * ya creada y el juego que consume. La lógica avanza a pasos fijos de
 * 1/60 s y el dibujo se realiza una sola vez por fotograma.
 */
export function iniciarBucle(escena: Escena, juego: Juego): Bucle {
  const { scene, camera, renderer } = escena;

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
      juego.actualizar(PASO_SEGUNDOS);
      acumuladorTiempo -= PASO_SEGUNDOS;
      pasosEjecutados++;
    }

    // Si aun así quedara tiempo pendiente, se descarta para no
    // acumular deuda de lógica (evita la "espiral de la muerte").
    if (acumuladorTiempo >= PASO_SEGUNDOS) {
      acumuladorTiempo %= PASO_SEGUNDOS;
    }

    // --- 2) Dibujo: presentación del juego y una representación por fotograma ---
    juego.dibujar(tiempoTranscurrido);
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
