import './style.css';
import { CONFIG } from './config';
import { crearEscena } from './mundo/escena';
import { iniciarBucle } from './nucleo/bucle';
import type { Juego } from './nucleo/bucle';
import { CamaraTerceraPersona } from './nucleo/camara';
import { Entrada } from './nucleo/entrada';
import { ControladorMovimiento } from './nucleo/movimiento';
import { crearConsultaSuelo } from './mundo/suelo';
import { crearConsultaTransitable } from './mundo/transitable';
import { crearConsultaAlturaRio } from './mundo/rio';
import { DetectorRio } from './mundo/deteccionRio';
import { crearMundoFisico } from './fisica/mundo';
import { crearControladorPersonaje } from './jugador/control';
import { CONFIGURACIONES, buscarConfiguracion } from './personajes/configuraciones';
import { Personaje } from './personajes/personaje';
import { actualizarPartida, crearPartida } from './reglas/partida';
import type { EstadoPartida, Suceso } from './reglas/partida';
import { Bot } from './bots/bot';
import { crearHud } from './ui/hud';

// Epic Survival — punto de entrada y raíz de composición.
// Aquí se ensamblan los sistemas del juego (escena, entrada, mundo
// físico, personaje, controlador físico del personaje, movimiento,
// cámara y reglas de la partida) y se pasan al bucle, que ejecuta la
// lógica a pasos fijos de 1/60 s y la presentación una vez por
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

// --- Sistema de entrada ---
// Escucha teclado, ratón y mando desde su creación y lo traduce a ejes
// independientes del dispositivo (src/nucleo/entrada.ts).
const entrada = new Entrada();

// --- Consulta de la superficie pisable ---
// Raycast vertical contra terreno y puentes (sin agua): calcula la
// altura de aparición del personaje (src/mundo/suelo.ts). En cada
// paso de lógica la altura ya la resuelve el controlador físico
// con el trimesh del mundo de Rapier.
const suelo = crearConsultaSuelo(escena.escenario);

// --- Sensor de transitabilidad para los bots ---
// Consulta la geometría real (terreno, cubierta del puente y agua) para
// saber si un punto X/Z es tierra pisable. Sustituye al antiguo círculo
// seguro: los bots detectan con él la orilla del mar, el río y el borde
// de la isla antes de entrar (src/mundo/transitable.ts).
const transitable = crearConsultaTransitable(escena.escenario);

// --- Superficie del río y detector de caída/entrada ---
// La consulta lee solo la malla semántica del río (tipo 'rio'), no el
// mar. El detector compara cada paso la posición de los PIES de cada
// participante con esa superficie y avisa solo al entrar (fuera ->
// dentro), con histéresis para no repetir el suceso mientras se está
// dentro (src/mundo/rio.ts y src/mundo/deteccionRio.ts).
const alturaRio = crearConsultaAlturaRio(escena.escenario);
const detectorRio = new DetectorRio(alturaRio);

// --- Mundo físico del escenario (Rapier) ---
// Único trimesh estático con lo que bloquea o es pisable: terreno,
// puentes, troncos de los árboles en pie y rocas obstáculo
// (src/fisica/mundo.ts). Se crea antes que el personaje porque su
// cápsula vivirá dentro de este mundo.
const fisica = await crearMundoFisico(escena.escenario);
const t = fisica.triangulos;
console.log(
  `Mundo físico: ${t.total} triángulos ` +
    `(terreno=${t.terreno}, puente=${t.puente}, arbol=${t.arbol}, roca=${t.roca}).`,
);

// --- Personaje jugador: Leñador ---
const configuracion = buscarConfiguracion('lenador');
if (configuracion === undefined) {
  throw new Error('No se encontró la configuración "lenador".');
}
const personaje = await Personaje.crear(configuracion);

// --- Punto de aparición y control físico del personaje ---
// Aparición en (0, −1,5): 1,5 m al sur del origen y FUERA de la
// huella del puente (medido: en (0,0) la cápsula de 1,82 m queda
// bloqueada bajo la cubierta, que solo deja 1,30 m de libre). La
// altura es la del terreno en ese punto (si no hubiera, 0); el
// tercer argumento es la altura actual (0 al nacer).
// Se resuelve ANTES del primer fotograma para que la primera imagen
// ya salga con el personaje encima del suelo y la cámara a su altura.
const alturaAparicion = suelo(0, -1.5, 0) ?? 0;

// Una cápsula y un KinematicCharacterController propios (cada
// personaje llama a esta función con su punto de aparición; ver
// src/jugador/control.ts).
const control = crearControladorPersonaje(fisica.mundo, {
  x: 0,
  y: alturaAparicion,
  z: -1.5,
});
// Primer paso del mundo: Rapier solo refresca su índice de consultas
// al dar un paso; sin él, el primer desplazar no vería el escenario.
fisica.mundo.step();

// Sincronización inicial: el modelo parte exactamente de los pies de
// la cápsula.
const posicionAparicion = control.posicion;
personaje.objeto.position.set(posicionAparicion.x, posicionAparicion.y, posicionAparicion.z);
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
  control,
  () => camara.orientacion,
);

// --- Reglas de la partida (lógica pura, src/reglas/partida.ts) ---
// El jugador es el único humano del plantel: la máquina completa el
// resto con CPU hasta el mínimo de 3 participantes (8 como máximo).
// Las reglas no ven el mundo ni el DOM: solo reciben sucesos como
// datos y devuelven el estado nuevo con los efectos producidos.
const ID_JUGADOR = 'jugador';
let partida: EstadoPartida = crearPartida({
  participantes: [{ id: ID_JUGADOR, tipo: 'humano' }],
});

// --- Bots CPU: un personaje, cápsula y animaciones por participante ---
// `crearPartida` completa el plantel con CPU hasta el mínimo (3). Cada
// CPU recibe una configuración visual distinta de la del jugador, un
// punto de aparición medido contra el terreno (CONFIG.bots) y el sensor
// de transitabilidad compartido para rodear río, mar y bordes de la isla
// sin límite circular. El cerebro y el adaptador están en src/bots/.
const participantesCpu = partida.participantes.filter(
  (participante) => participante.tipo === 'cpu',
);
const configuracionesCpu = CONFIGURACIONES.filter(
  (configuracionPersonaje) => configuracionPersonaje.id !== configuracion.id,
);
// Nombres visibles reales de los personajes por participante para el HUD.
const nombresParticipantes: Record<string, string> = {
  [ID_JUGADOR]: configuracion.nombre,
};
const bots: Bot[] = [];
for (const [indice, participante] of participantesCpu.entries()) {
  const configuracionBot = configuracionesCpu[indice];
  if (configuracionBot === undefined) {
    throw new Error(`No hay configuración de personaje para la CPU "${participante.id}".`);
  }
  const aparicion = CONFIG.bots.aparicionesCpu[indice];
  if (aparicion === undefined) {
    throw new Error(`No hay punto de aparición para la CPU "${participante.id}".`);
  }
  // Misma consulta de superficie pisable que el jugador: los pies del
  // bot nacen a la altura del terreno en su punto de aparición.
  const alturaBot = suelo(aparicion.x, aparicion.z, 0) ?? 0;
  const bot = await Bot.crear({
    id: participante.id,
    configuracion: configuracionBot,
    mundo: fisica.mundo,
    aparicion: { x: aparicion.x, y: alturaBot, z: aparicion.z },
    semilla: CONFIG.bots.semilla + indice,
    esTransitable: transitable,
  });
  escena.scene.add(bot.objeto);
  bots.push(bot);
  nombresParticipantes[participante.id] = configuracionBot.nombre;
}
// Rapier solo refresca su índice de consultas al dar un paso: con las
// cápsulas nuevas ya creadas, se actualiza antes del primer movimiento.
fisica.mundo.step();

// Bots por identificador de participante para consultar sus pies en el bucle.
const botsPorId = new Map(bots.map((bot) => [bot.id, bot]));

// --- Marcador de vidas (HUD) ---
// Se monta una sola vez sobre el lienzo y se alimenta del estado real de
// las reglas (src/ui/hud.ts). El jugador controlado se destaca con
// `ID_JUGADOR`; los nombres son los de los personajes ya configurados.
const hud = crearHud({
  idJugador: ID_JUGADOR,
  nombres: nombresParticipantes,
});
hud.actualizar(partida);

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
    // Los bots comparten el controlador de movimiento y aplican su
    // intención a su propia cápsula antes del único paso físico.
    for (const bot of bots) {
      bot.actualizar(paso);
    }
    // El mundo físico avanza UNA vez por paso fijo, DESPUÉS del
    // movimiento: el controlador ya pidió su nueva posición
    // (setNextKinematicTranslation) y `step` la aplica y refresca el
    // índice de consultas para el paso siguiente. El timestep de
    // Rapier se sincroniza con el paso fijo del bucle.
    fisica.mundo.timestep = paso;
    fisica.mundo.step();

    // --- Peligro del río ---
    // Se comprueba DESPUÉS del movimiento y del paso físico, con la
    // posición de los PIES (`control.posicion`, no el centro de la
    // cápsula): así cruzar el puente por la cubierta no dispara nada y
    // caer al cauce sí. Cada transición fuera -> dentro emite UN único
    // suceso de peligro `'rio'`; los eliminados quedan fuera.
    const sucesos: Suceso[] = [];
    for (const participante of partida.participantes) {
      if (participante.eliminado) {
        continue;
      }
      const bot = botsPorId.get(participante.id);
      const pies = participante.id === ID_JUGADOR ? control.posicion : bot?.posicion;
      if (pies === undefined) {
        continue;
      }
      if (detectorRio.actualizar(participante.id, pies)) {
        sucesos.push({
          tipo: 'peligro',
          participante: participante.id,
          peligro: 'rio',
        });
      }
    }

    // --- Reglas de la partida ---
    // Los sucesos llegan como DATOS desde los sistemas del mundo (por
    // ahora, las entradas al río). Las reglas devuelven el estado nuevo
    // (inmutable: se reasigna) y los efectos producidos.
    const estadoAnterior = partida;
    const resultado = actualizarPartida(partida, sucesos);
    partida = resultado.estado;

    // El marcador se repinta solo cuando las reglas producen un estado
    // nuevo (pérdida de vida, eliminación, etc.).
    if (partida !== estadoAnterior) {
      hud.actualizar(partida);
    }

    // Presentación de los efectos. El marcador de vidas ya se ha
    // actualizado con el estado de las reglas; aquí solo se integra el
    // efecto de botas con la entrada. `perderVida`, `eliminar` y
    // `victoria` quedan para futuras animaciones y pantallas finales
    // (docs/diseno.md).
    for (const efecto of resultado.efectos) {
      if (
        efecto.tipo === 'adquirido' &&
        efecto.participante === ID_JUGADOR &&
        efecto.objeto === 'botas'
      ) {
        entrada.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
      }
    }
  },
  dibujar(dt) {
    personaje.actualizar(dt); // AnimationMixer: una vez por fotograma
    for (const bot of bots) {
      bot.actualizarAnimacion(dt);
    }
    // La cámara ya no se actualiza aquí: vive en la lógica (arriba).
  },
};

const bucle = iniciarBucle(escena, juego);

console.log('Epic Survival — bucle de ejecución iniciado.', {
  escena,
  bucle,
  jugador: configuracion.nombre,
  bots: bots.map((bot) => bot.id),
});
