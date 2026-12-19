import './style.css';
import { crearEscena } from './mundo/escena';
import { iniciarBucle } from './nucleo/bucle';
import type { Juego } from './nucleo/bucle';
import { CamaraTerceraPersona } from './nucleo/camara';
import { Entrada } from './nucleo/entrada';
import { ControladorMovimiento } from './nucleo/movimiento';
import { crearConsultaSuelo } from './mundo/suelo';
import { buscarConfiguracion } from './personajes/configuraciones';
import { Personaje } from './personajes/personaje';

// Epic Survival — punto de entrada y raíz de composición.
// Aquí se ensamblan los sistemas del juego (escena, entrada, personaje,
// movimiento y cámara) y se pasan al bucle, que ejecuta la lógica a
// pasos fijos de 1/60 s y la presentación una vez por fotograma
// (ver src/nucleo/bucle.ts).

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

// --- Sistema de entrada ---
// Escucha teclado, ratón y mando desde su creación y lo traduce a ejes
// independientes del dispositivo (src/nucleo/entrada.ts).
const entrada = new Entrada();

// --- Consulta de la superficie pisable ---
// Raycast vertical contra terreno y puentes (sin agua): alimenta la
// colocación inicial y el pegado a la superficie de cada paso de
// movimiento (src/mundo/suelo.ts).
const suelo = crearConsultaSuelo(escena.escenario);

// --- Personaje jugador: Leñador ---
const configuracion = buscarConfiguracion('lenador');
if (configuracion === undefined) {
  throw new Error('No se encontró la configuración "lenador".');
}
const personaje = await Personaje.crear(configuracion);
// Punto de salida sobre el terreno: altura real en (0,0) (0,768 m) y,
// si no hubiera superficie, 0. El tercer argumento es la altura actual
// del personaje (0 al nacer; el spawn queda lejos de cualquier puente).
// Se resuelve ANTES del primer fotograma para que la primera imagen ya
// salga con el personaje encima del suelo y la cámara a su altura.
personaje.objeto.position.set(0, suelo(0, 0, 0) ?? 0, 0);
escena.scene.add(personaje.objeto);

// --- Sistemas que consume el bucle ---
// La cámara se crea ANTES que el movimiento porque éste recibe su
// orientación (paso 5, modelo C): al avanzar, el personaje se
// desplaza según la cámara y se alinea con ella. La cámara lee la
// entrada directamente (ratón/stick derecho + flechas en bloque).
const camara = new CamaraTerceraPersona(escena.camera, personaje.objeto, entrada);
const movimiento = new ControladorMovimiento(
  personaje,
  entrada,
  suelo,
  () => camara.orientacion,
);

const juego: Juego = {
  actualizar(paso) {
    // Orden obligatorio: la entrada renueva los ejes, el mando y los
    // temporizadores del esprint ANTES de que la cámara y el
    // movimiento los lean. La cámara se actualiza DESPUÉS de la
    // entrada y ANTES del movimiento: produce la orientación de la
    // que depende el desplazamiento (paso fijo, en sincronía con el
    // personaje).
    entrada.actualizar(paso);
    camara.actualizar(paso);
    movimiento.actualizar(paso);
    // Futuro: peligros, colisiones, vidas...
  },
  dibujar(dt) {
    personaje.actualizar(dt); // AnimationMixer: una vez por fotograma
    // La cámara ya no se actualiza aquí: vive en la lógica (arriba).
  },
};

const bucle = iniciarBucle(escena, juego);

console.log('Epic Survival — bucle de ejecución iniciado.', {
  escena,
  bucle,
  jugador: configuracion.nombre,
});
