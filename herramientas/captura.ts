/*
 * Herramienta de captura de Epic Survival (paso 6, sesión 1).
 *
 * Abre el juego en Chromium sin interfaz gráfica (headless), espera a
 * que la escena esté realmente dibujada y guarda una captura de
 * pantalla en capturas/captura.png.
 *
 * Uso: npm run captura
 *
 * La herramienta es autónoma: si el servidor de desarrollo no está
 * activo, lo inicia ella misma y lo detiene al terminar. Si ya estaba
 * activo (por ejemplo, en una terminal del desarrollador), lo
 * reutiliza sin tocarlo.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';

/** URL del servidor de desarrollo de Vite. */
const URL_JUEGO = 'http://localhost:5173/';

/** Ruta de la captura (los scripts de npm se ejecutan en la raíz). */
const RUTA_CAPTURA = path.resolve('capturas', 'captura.png');

/** Tiempo máximo de espera (ms) a que el servidor de desarrollo responda. */
const ESPERA_SERVIDOR_MS = 20_000;

/** Tiempo máximo de espera (ms) a que la escena aparezca dibujada. */
const ESPERA_ESCENA_MS = 10_000;

/** Tamaño fijo de la ventana virtual, para capturas reproducibles. */
const ANCHO_VENTANA = 1280;
const ALTO_VENTANA = 720;

/** Comprueba si el servidor de desarrollo ya está respondiendo. */
async function servidorResponde(): Promise<boolean> {
  try {
    const respuesta = await fetch(URL_JUEGO, { signal: AbortSignal.timeout(2000) });
    return respuesta.ok;
  } catch {
    return false;
  }
}

/** Espera a que el servidor esté disponible, sin exceder el tiempo máximo. */
async function esperarServidor(): Promise<boolean> {
  const limite = Date.now() + ESPERA_SERVIDOR_MS;
  while (Date.now() < limite) {
    if (await servidorResponde()) {
      return true;
    }
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  return false;
}

/**
 * Detiene el árbol de procesos de un servidor iniciado por esta
 * herramienta (solo Windows y POSIX; se ignora si ya finalizó).
 */
function detenerServidor(pid: number): void {
  const enWindows = spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
    windowsHide: true,
  });
  if (enWindows.error || enWindows.status !== 0) {
    // Fuera de Windows: termina el grupo de procesos creado con detached.
    spawnSync('kill', ['-TERM', `-${pid}`]);
  }
}

/**
 * Espera a que el bucle de juego esté dibujando: el contador de FPS
 * solo muestra un número cuando han transcurrido al menos un segundo
 * de fotogramas renderizados.
 */
async function esperarEscenaDibujada(pagina: Page): Promise<boolean> {
  const limite = Date.now() + ESPERA_ESCENA_MS;
  while (Date.now() < limite) {
    const dibujando = await pagina.evaluate(() =>
      Array.from(document.querySelectorAll('div')).some((div) =>
        /^FPS: \d/.test(div.textContent ?? ''),
      ),
    );
    if (dibujando) {
      return true;
    }
    await new Promise((resolver) => setTimeout(resolver, 200));
  }
  return false;
}

async function main(): Promise<void> {
  let pidServidor: number | null = null;

  try {
    // --- 1) Servidor de desarrollo ---
    if (await servidorResponde()) {
      console.log('Se reutiliza el servidor de desarrollo ya activo.');
    } else {
      console.log('Servidor de desarrollo no detectado; se va a iniciar...');
      const servidor = spawn('npm run dev', {
        detached: true,
        stdio: 'ignore',
        shell: true,
      });
      pidServidor = servidor.pid ?? null;
      if (pidServidor === null) {
        throw new Error('No se pudo iniciar el servidor de desarrollo.');
      }
      if (!(await esperarServidor())) {
        throw new Error(`El servidor no respondió en ${ESPERA_SERVIDOR_MS} ms.`);
      }
      console.log('Servidor de desarrollo listo.');
    }

    // --- 2) Navegación y captura en Chromium (headless) ---
    const navegador = await chromium.launch({ headless: true });
    try {
      const pagina = await navegador.newPage({
        viewport: { width: ANCHO_VENTANA, height: ALTO_VENTANA },
      });

      const erroresDePagina: string[] = [];
      pagina.on('pageerror', (error) => erroresDePagina.push(error.message));
      pagina.on('console', (mensaje) => {
        if (mensaje.type() === 'error') {
          erroresDePagina.push(mensaje.text());
        }
      });

      console.log(`Abriendo ${URL_JUEGO} en Chromium (headless)...`);
      await pagina.goto(URL_JUEGO, { waitUntil: 'load', timeout: 30_000 });

      // Espera a que exista el canvas y el bucle esté renderizando.
      await pagina.waitForSelector('#app canvas', { timeout: ESPERA_ESCENA_MS });
      if (await esperarEscenaDibujada(pagina)) {
        console.log('Escena en marcha: el contador de FPS ya muestra valores.');
      } else {
        console.warn('Aviso: el contador de FPS no se actualizó; se captura igualmente.');
      }
      if (erroresDePagina.length > 0) {
        console.warn(`Aviso: errores en la página: ${erroresDePagina.join(' | ')}`);
      }

      // --- 3) Guardado de la captura ---
      mkdirSync(path.dirname(RUTA_CAPTURA), { recursive: true });
      await pagina.screenshot({ path: RUTA_CAPTURA });
      console.log(`Captura guardada en: ${RUTA_CAPTURA}`);
    } finally {
      await navegador.close();
    }
  } finally {
    // --- 4) Limpieza: solo se detiene el servidor iniciado por esta herramienta ---
    if (pidServidor !== null) {
      detenerServidor(pidServidor);
      console.log('Servidor de desarrollo detenido (lo había iniciado esta herramienta).');
    }
  }
}

// Si main() falla, la promesa rechazada termina Node con código de salida 1.
await main();
