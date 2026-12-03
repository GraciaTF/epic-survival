import './style.css';
import { crearEscena } from './mundo/escena';

// Epic Survival — punto de entrada.
// En este paso solo se monta la escena 3D inicial. El bucle de
// ejecución (render por fotograma + actualización de OrbitControls)
// se implementará en el siguiente paso.

const { scene, camera, renderer, controls } = crearEscena();

const app = document.querySelector<HTMLDivElement>('#app');
if (app === null) {
  throw new Error('No se encontró el contenedor #app en el documento.');
}
app.appendChild(renderer.domElement);

// Render estático de comprobación; el bucle de animación aún no existe.
renderer.render(scene, camera);

console.log('Epic Survival — escena 3D inicial lista.', { scene, camera, controls });
