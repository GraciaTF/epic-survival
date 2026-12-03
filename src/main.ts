import './style.css';
import { crearEscena } from './mundo/escena';
import { iniciarBucle } from './nucleo/bucle';

// Epic Survival — punto de entrada.
// Se crea la escena y se arranca el bucle de ejecución: la lógica
// avanza a pasos fijos de 1/60 s y el dibujo se realiza una vez por
// fotograma (ver src/nucleo/bucle.ts).

const escena = crearEscena();

const app = document.querySelector<HTMLDivElement>('#app');
if (app === null) {
  throw new Error('No se encontró el contenedor #app en el documento.');
}
app.appendChild(escena.renderer.domElement);

const bucle = iniciarBucle(escena);

console.log('Epic Survival — bucle de ejecución iniciado.', { escena, bucle });
