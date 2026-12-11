import './style.css';
import { crearEscena } from './mundo/escena';
import { iniciarBucle } from './nucleo/bucle';

// Epic Survival — punto de entrada.
// Se crea la escena y se arranca el bucle de ejecución: la lógica
// avanza a pasos fijos de 1/60 s y el dibujo se realiza una vez por
// fotograma (ver src/nucleo/bucle.ts).

const escena = await crearEscena();

const app = document.querySelector<HTMLDivElement>('#app');
if (app === null) {
  throw new Error('No se encontró el contenedor #app en el documento.');
}
app.appendChild(escena.renderer.domElement);

// Resumen del escenario cargado (elementos identificados por sus
// propiedades, no por los nombres internos de Blender).
const { elementos, colisionables } = escena.escenario;
const porTipo = new Map<string, number>();
for (const elemento of elementos) {
  porTipo.set(elemento.tipo, (porTipo.get(elemento.tipo) ?? 0) + 1);
}
console.log(
  `Escenario cargado: ${elementos.length} elementos (${colisionables.length} con colisión): ` +
    [...porTipo].map(([tipo, n]) => `${tipo}=${n}`).join(', ') +
    '.',
);

const bucle = iniciarBucle(escena);

console.log('Epic Survival — bucle de ejecución iniciado.', { escena, bucle });
