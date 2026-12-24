import { defineConfig } from 'vitest/config';

/*
 * Configuración de Vitest — SOLO para pruebas (el juego usa
 * vite.config.ts). Se separa para no mezclar la configuración del
 * juego con la del test runner, que es una herramienta de desarrollo.
 *
 * - Entorno `node`: las reglas (src/reglas/partida.ts) son lógica
 *   pura sin DOM, sin Three.js ni Rapier, así que no hace falta
 *   navegador ni jsdom.
 * - `include` limitado a los archivos `.test.ts` dentro de `src`:
 *   los tests viven junto al código que prueban y NO entran en el
 *   bundle de producción (vite.config.ts no declara
 *   build.rollupOptions: el gráfico lo arranca solo desde index.html
 *   → src/main.ts).
 *
 * Se usa `defineConfig` de `vitest/config` (que re-exporta el de Vite
 * con los tipos del bloque `test`) para que `tsc --noEmit` del build
 * conozca esa sección.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
