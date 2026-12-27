import './style.css';
import { CONFIG } from './config';
import { crearEscena } from './mundo/escena';
import { iniciarBucle } from './nucleo/bucle';
import type { Juego } from './nucleo/bucle';
import { CamaraTerceraPersona } from './nucleo/camara';
import { Entrada } from './nucleo/entrada';
import { ControladorMovimiento } from './nucleo/movimiento';
import { crearConsultaSuelo } from './mundo/suelo';
import { crearConsultaTransitable, crearConsultaZonaJugable } from './mundo/transitable';
import { crearConsultaAlturaRio } from './mundo/rio';
import { DetectorRio } from './mundo/deteccionRio';
import { crearMundoFisico } from './fisica/mundo';
import { crearConsultaObstaculoCamara } from './fisica/consultaCamara';
import { crearControladorPersonaje } from './jugador/control';
import { CONFIGURACIONES, buscarConfiguracion } from './personajes/configuraciones';
import { Personaje } from './personajes/personaje';
import { CicloVida } from './personajes/cicloVida';
import { actualizarPartida, crearPartida } from './reglas/partida';
import type { EstadoPartida, IdParticipante, Protector, Suceso } from './reglas/partida';
import type { Coordenadas } from './jugador/control';
import { Bot } from './bots/bot';
import type { CofreObjetivo } from './bots/cerebro';
import { crearHud } from './ui/hud';
import { crearPantallaResultado } from './ui/pantallaResultado';
import { crearPantallaInicial } from './ui/pantallaInicial';
import { crearPantallaMuerte } from './ui/pantallaMuerte';
import { Cofre } from './objetos/cofre';
import type { ParticipantePosicion } from './objetos/contacto';
import { sincronizarEsprintParticipantes } from './objetos/botas';
import { crearValidadorUbicacionCofre } from './objetos/ubicacionCofre';
import { VistaCofre } from './objetos/vistaCofre';
import type { VistaContenidoCofre } from './objetos/vistaCofre';
import { VistaSalvavidas } from './objetos/vistaSalvavidas';
import { VistaCasco } from './objetos/vistaCasco';
import { VistaBotas } from './objetos/vistaBotas';
import { crearEscenarioPeligros } from './peligros/escenarioPeligros';
import { ControlPeligros } from './peligros/controlPeligros';
import type { EventoControlPeligros } from './peligros/controlPeligros';
import type { ParticipantePeligro, TipoPeligro } from './peligros/tipos';
import { VistaTerremoto } from './peligros/vistaTerremoto';
import { VistaTsunami } from './peligros/vistaTsunami';
import { VistaSerpiente } from './peligros/vistaSerpiente';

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

// --- Límite invisible del mar (barrera de zona jugable) ---
// El mar no causa daño: el personaje puede vadear hasta la profundidad
// máxima configurada; más allá (o fuera de la malla del terreno) la
// consulta devuelve false y el controlador físico recorta el avance. Se
// aplica al jugador y a los bots con la misma consulta geométrica real.
const zonaJugable = crearConsultaZonaJugable(escena.escenario);

// --- Superficie del río y detector de caída/entrada ---
// La consulta lee solo la malla semántica del río (tipo 'rio'), no el
// mar. El detector compara cada paso la posición de los PIES de cada
// participante con esa superficie y avisa solo al entrar (fuera ->
// dentro), con histéresis para no repetir el suceso mientras se está
// dentro (src/mundo/rio.ts y src/mundo/deteccionRio.ts).
const alturaRio = crearConsultaAlturaRio(escena.escenario);
const detectorRio = new DetectorRio(alturaRio);

// --- Mundo físico del escenario (Rapier) ---
// Colisionador trimesh estático base (terreno, troncos de los árboles en
// pie y rocas obstáculo) más una pieza física independiente por cada
// elemento del puente, para poder desactivar su colisión de una en una
// (src/fisica/mundo.ts). Se crea antes que el personaje porque su
// cápsula vivirá dentro de este mundo.
const fisica = await crearMundoFisico(escena.escenario);
const t = fisica.triangulos;
console.log(
  `Mundo físico: ${t.total} triángulos ` +
    `(terreno=${t.terreno}, puente=${t.puente} en ${fisica.piezasPuente.length} piezas, ` +
    `arbol=${t.arbol}, roca=${t.roca}).`,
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
// Punto inicial seguro del jugador: es también su reaparición tras Death01.
const aparicionJugador = { x: 0, y: alturaAparicion, z: -1.5 };

// Una cápsula y un KinematicCharacterController propios (cada
// personaje llama a esta función con su punto de aparición; ver
// src/jugador/control.ts).
const control = crearControladorPersonaje(fisica.mundo, aparicionJugador, {
  esZonaJugable: zonaJugable,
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
// Colisión de cámara (paso 8): consulta con raycast el mundo Rapier ya
// creado (tras el `step` inicial, su índice está fresco) desde el foco
// hacia la posición deseada; solo ve el escenario (terreno, troncos,
// rocas, puente y árboles caíbles activos), no las cápsulas.
const consultaObstaculoCamara = crearConsultaObstaculoCamara(fisica.mundo);
const camara = new CamaraTerceraPersona(escena.camera, personaje.objeto, entrada, {
  consultaObstaculo: consultaObstaculoCamara,
});
const movimiento = new ControladorMovimiento(
  personaje,
  entrada,
  control,
  () => camara.orientacion,
);

// --- Peligros y catástrofes (docs/diseno.md §3.5) ---
// Geometría real: centro/radio de la isla emergida, los 8 árboles caíbles
// (base del tronco y altura total), la malla del mar y las 7 piezas del
// puente. El controlador puro selecciona terremoto, tsunami o serpiente
// con la misma probabilidad, reparte avisos y esperas decrecientes y
// resuelve impactos; las vistas Three.js los representan y retiran las
// colisiones correspondientes (árboles y puente).
const escenarioPeligros = crearEscenarioPeligros(escena.escenario);
const controlPeligros = new ControlPeligros({
  isla: escenarioPeligros.isla,
  arboles: escenarioPeligros.arboles,
  aleatorio: Math.random,
});
const vistaTerremoto = new VistaTerremoto({
  datos: escenarioPeligros,
  fisica,
  camara,
});
const vistaTsunami = new VistaTsunami({
  contenedor: escena.scene,
  datos: escenarioPeligros,
});
const vistaSerpiente = new VistaSerpiente({
  contenedor: escena.scene,
});
console.log(
  `Peligros: isla de radio ${escenarioPeligros.isla.radio.toFixed(2)} m en ` +
    `(${escenarioPeligros.isla.centro.x.toFixed(2)}, ${escenarioPeligros.isla.centro.z.toFixed(2)}), ` +
    `${escenarioPeligros.arboles.length} árboles caíbles, ` +
    `${escenarioPeligros.piezasPuente.length} piezas de puente` +
    `${escenarioPeligros.mallaMar === null ? ' (sin malla de mar)' : ''}.`,
);

/** Conecta los eventos del controlador puro con las vistas de cada peligro. */
function aplicarEventoPeligro(evento: EventoControlPeligros): void {
  if (evento.tipo === 'aviso') {
    if (evento.peligro === 'terremoto') {
      vistaTerremoto.iniciarAviso(evento.duracion);
    } else if (evento.peligro === 'tsunami') {
      vistaTsunami.iniciarAviso(evento.duracion, evento.zona);
    } else {
      vistaSerpiente.iniciarAviso(evento.duracion, evento.sombra);
    }
    return;
  }
  if (evento.peligro === 'terremoto') {
    vistaTerremoto.impacto({
      puenteDestruido: evento.puenteDestruido,
      arbol: evento.arbol,
      direccionCaida: evento.direccionCaida,
    });
  } else if (evento.peligro === 'tsunami') {
    vistaTsunami.impacto(evento.zona);
  } else {
    vistaSerpiente.impacto(evento.sombra);
  }
}

// --- Ciclo de daño, muerte y reaparición del jugador ---
// El MISMO CicloVida que usa cada Bot (src/personajes/cicloVida.ts):
// al perder una vida se frena el movimiento y se reproduce Death01;
// mientras dura, el jugador no recibe daño ni Camina; al terminar,
// reaparece en su punto inicial o queda eliminado si era la última vida.
const cicloJugador = new CicloVida({
  aparicion: aparicionJugador,
  alIniciarMuerte: () => {
    movimiento.detener();
    personaje.reproducir('Death01');
  },
  reubicar: (posicion) => {
    movimiento.reubicar(posicion);
  },
  alQuedarEliminado: () => {
    // El jugador local ha agotado sus vidas tras Death01: se limpia su
    // entrada y se muestra «HAS MUERTO» sin tocar la partida de los
    // demás (los bots siguen jugando mientras se decide observador/salir).
    entrada.reiniciar();
    pantallaMuerte.mostrar(partida);
  },
});
personaje.alTerminarClip((clip) => cicloJugador.notificarClipTerminado(clip));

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
    esZonaJugable: zonaJugable,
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

// --- Sincronización del esprint con los protectores ---
// Aplica a CADA participante (jugador y bots) la espera que le
// corresponde según su inventario en las reglas: 5 s sin botas y 3 s con
// botas. La duración del esprint (1,5 s) no cambia. Se llama al crear la
// partida y siempre que el estado de reglas cambie, de modo que adquirir
// o perder las botas y empezar una partida nueva restablecen la espera.
function sincronizarEsprint(estado: EstadoPartida): void {
  sincronizarEsprintParticipantes(estado, (participante, segundos) => {
    if (participante === ID_JUGADOR) {
      entrada.fijarEsperaSprint(segundos);
    } else {
      botsPorId.get(participante)?.fijarEsperaSprint(segundos);
    }
  });
}
sincronizarEsprint(partida);

// --- Cofres: salvavidas, casco y botas ocultos ---
// Hay exactamente un cofre por objeto protector. Cada uno sortea UNA
// ubicación válida al comenzar la partida (terreno transitable, accesible
// y fuera de río, mar y puente) con la geometría real del escenario. En la
// partida real el azar es Math.random; la lógica acepta un generador
// inyectable para pruebas deterministas. La ubicación queda fija durante
// la partida; `reiniciarPartida()` la vuelve a sortear en una nueva.
// Todos los cofres son visualmente idénticos y su contenido permanece
// oculto hasta el primer contacto; el segundo contacto (tras salir y
// volver a entrar) lo recoge y retira cofre y objeto de la escena.
interface CofreEnEscena {
  readonly cofre: Cofre;
  readonly vista: VistaCofre;
}

const validadorCofre = crearValidadorUbicacionCofre(escena.escenario, {
  transitable,
  alturaRio,
  suelo,
});

function crearCofreEnEscena(
  contenido: Protector,
  crearContenido: (posicion: Coordenadas) => VistaContenidoCofre,
): CofreEnEscena {
  const cofre = new Cofre({
    contenido,
    limites: validadorCofre.limites,
    esUbicacionValida: validadorCofre.esValida,
    aleatorio: Math.random,
  });
  const { x, z } = cofre.ubicacion;
  const posicion: Coordenadas = {
    x,
    y: validadorCofre.altura(x, z),
    z,
  };
  const vista = new VistaCofre(posicion, crearContenido(posicion));
  vista.colocarEn(escena.scene, posicion);
  console.log(
    `Cofre de ${contenido} en (${x.toFixed(2)}, ${posicion.y.toFixed(2)}, ${z.toFixed(2)}).`,
  );
  return { cofre, vista };
}

const cofres: readonly CofreEnEscena[] = [
  crearCofreEnEscena('salvavidas', (posicion) => new VistaSalvavidas(posicion)),
  crearCofreEnEscena('casco', (posicion) => new VistaCasco(posicion)),
  crearCofreEnEscena('botas', (posicion) => new VistaBotas(posicion)),
];

// --- Marcador de vidas e inventario (HUD) ---
// Se monta una sola vez sobre el lienzo y se alimenta del estado real de
// las reglas (src/ui/hud.ts). El jugador controlado se destaca con
// `ID_JUGADOR`; los nombres son los de los personajes ya configurados.
const hud = crearHud({
  idJugador: ID_JUGADOR,
  nombres: nombresParticipantes,
});
hud.actualizar(partida);
// Al arrancar se muestra la pantalla inicial: el marcador queda oculto
// hasta pulsar «Jugar partida».
hud.elemento.hidden = true;

// --- Pantalla de resultados y reinicio de partida ---
// Se monta una vez y permanece oculta mientras se juega. Al finalizar se
// muestra con la lógica pura de src/ui/pantallaResultado.ts; el botón
// «Volver a jugar» llama a `reiniciarPartida`, que reutiliza las mismas
// entidades (personaje, bots, cofres, vistas y física) reiniciando su
// estado en lugar de crear duplicados.
const pantallaResultado = crearPantallaResultado({
  idJugador: ID_JUGADOR,
  personajes: nombresParticipantes,
  alVolverAJugar: () => {
    reiniciarPartida();
  },
});

// --- Pantallas inicial y de muerte ---
// Al arrancar la aplicación el bucle de lógica está en pausa y solo se ve
// la pantalla inicial con «Jugar partida». En partida, si el jugador
// agota sus vidas y termina Death01, aparece «HAS MUERTO» con «Seguir como
// observador» (oculta el aviso y la partida de los bots continúa) y
// «Salir» (vuelve a la pantalla inicial para empezar de cero).
let enPantallaInicial = true;

const pantallaInicial = crearPantallaInicial({
  alJugar: () => {
    reiniciarPartida();
  },
});

const pantallaMuerte = crearPantallaMuerte({
  idJugador: ID_JUGADOR,
  alSeguirComoObservador: () => {
    // Observador: sin control del personaje (ya eliminado), se limpia la
    // entrada acumulada en el diálogo y se deja correr la partida.
    entrada.reiniciar();
    pantallaMuerte.ocultar();
  },
  alSalir: () => {
    volverAPantallaInicial();
  },
});

pantallaInicial.mostrar();

/**
 * Pulsa «Salir» en la pantalla de muerte: oculta los avisos y el HUD,
 * limpia la entrada, pausa la lógica y vuelve a la pantalla inicial.
 * «Jugar partida» llamará a `reiniciarPartida()` para una partida nueva
 * desde cero.
 */
function volverAPantallaInicial(): void {
  enPantallaInicial = true;
  pantallaMuerte.ocultar();
  pantallaResultado.ocultar();
  hud.elemento.hidden = true;
  entrada.reiniciar();
  movimiento.detener();
  pantallaInicial.mostrar();
}

/**
 * Reinicia la partida desde cero reutilizando los sistemas ya creados:
 * reglas nuevas, entrada limpia, jugador y bots en sus apariciones,
 * cofres y objetos recolocados, río y peligros reiniciados, cámara
 * restablecida y un paso físico para refrescar el índice de Rapier.
 */
function reiniciarPartida(): void {
  enPantallaInicial = false;
  partida = crearPartida({
    participantes: [{ id: ID_JUGADOR, tipo: 'humano' }],
  });

  // Entrada limpia: sin teclas, ratón, mando ni esprint de la partida anterior.
  entrada.reiniciar();

  // Jugador: ciclo de vida activo, movimiento detenido y en su aparición.
  cicloJugador.reiniciar();
  movimiento.reiniciar(aparicionJugador);
  personaje.reproducir('Idle_Loop', 0);

  // Bots: mismo reinicio completo con su cerebro, esprint y animación.
  for (const bot of bots) {
    bot.reiniciar();
  }

  // Detector del río: olvida el estado fuera/dentro anterior.
  detectorRio.reiniciar();

  // Peligros: director, terremoto y avisos/impactos visuales vueltos a empezar.
  controlPeligros.reiniciar();
  vistaTerremoto.reiniciar();
  vistaTsunami.reiniciar();
  vistaSerpiente.reiniciar();

  // Cofres: nueva ubicación sorteada y cofre cerrado con su contenido oculto.
  for (const { cofre, vista } of cofres) {
    const { x, z } = cofre.reiniciarPartida();
    const posicion: Coordenadas = {
      x,
      y: validadorCofre.altura(x, z),
      z,
    };
    vista.colocarEn(escena.scene, posicion);
  }

  // Un paso físico refresca el índice de consultas de Rapier con las
  // cápsulas, piezas del puente y árboles ya recolocados; después se
  // reinicia la cámara para que su raycast vea el estado nuevo y recupere
  // el encuadre inicial sin sacudida ni distancia acortada heredada.
  fisica.mundo.step();
  camara.reiniciar();

  // Esprint (espera de 5 s sin botas), HUD y pantallas superpuestas: la
  // partida nueva se juega con el marcador visible y sin avisos previos.
  sincronizarEsprint(partida);
  hud.actualizar(partida);
  hud.elemento.hidden = false;
  pantallaInicial.ocultar();
  pantallaMuerte.ocultar();
  pantallaResultado.ocultar();
}

const juego: Juego = {
  actualizar(paso) {
    // Pantalla inicial o partida finalizada: la lógica queda congelada. No
    // se mueven los personajes, no avanzan peligros, no hay daños ni
    // interacciones nuevas; `dibujar` sigue animando lo que ya estaba en
    // curso.
    if (enPantallaInicial || partida.fase === 'finalizada') {
      return;
    }

    // Orden obligatorio: la entrada renueva los ejes, el mando y los
    // temporizadores del esprint ANTES de que la cámara y el
    // movimiento los lean. La cámara se actualiza DESPUÉS de la
    // entrada y ANTES del movimiento: produce la orientación de la
    // que depende el desplazamiento (paso fijo, en sincronía con el
    // personaje). Con la pantalla de muerte abierta, la partida sigue
    // para los bots pero la entrada local no avanza cámara ni control.
    if (pantallaMuerte.elemento.hidden) {
      entrada.actualizar(paso);
    }
    // Fin pendiente de Death01: si toca reaparecer, la nueva posición
    // queda aplicada antes de que la cámara y el movimiento la lean.
    const finDeMuerteJugador = cicloJugador.actualizar();
    camara.actualizar(paso);
    if (cicloJugador.bloqueado) {
      // Muriendo (Death01) o eliminado: física y sincronía, sin control.
      movimiento.actualizarBloqueado(paso);
    } else if (!finDeMuerteJugador) {
      // En el paso en que reaparece ya se ha aplicado la reubicación
      // exacta en la aparición; el control vuelve en el siguiente paso.
      movimiento.actualizar(paso);
    }
    // Los bots comparten el controlador de movimiento y aplican su
    // intención a su propia cápsula antes del único paso físico. Reciben
    // los cofres todavía disponibles (aún no recogidos) para detectarlos
    // a menos de 5 m, abrirlos y recoger su contenido respetando el
    // doble contacto.
    const cofresDisponibles: CofreObjetivo[] = [];
    for (const { cofre } of cofres) {
      if (!cofre.disponible) {
        continue;
      }
      const { x, z } = cofre.ubicacion;
      cofresDisponibles.push({ id: cofre.contenido, x, z });
    }
    for (const bot of bots) {
      bot.actualizar(paso, cofresDisponibles);
    }
    // El mundo físico avanza UNA vez por paso fijo, DESPUÉS del
    // movimiento: cada controlador ya pidió su nueva posición
    // (setNextKinematicTranslation), incluida la altura resuelta con
    // gravedad, y `step` la aplica y refresca el índice de consultas
    // para el paso siguiente. El timestep de Rapier se sincroniza con
    // el paso fijo del bucle.
    fisica.mundo.timestep = paso;
    fisica.mundo.step();

    // --- Participantes activos y contacto con los cofres ---
    // Solo los participantes activos (ni eliminados ni reproduciendo
    // Death01) generan peligros o interactúan con los cofres. Se reúne
    // una vez la posición de los PIES de cada uno (control.posicion /
    // bot.posicion).
    const posicionesActivas = new Map<string, { x: number; y: number; z: number }>();
    for (const participante of partida.participantes) {
      if (participante.eliminado) {
        continue;
      }
      const esJugador = participante.id === ID_JUGADOR;
      const bot = botsPorId.get(participante.id);
      const puedeRecibirDano = esJugador
        ? cicloJugador.puedeRecibirDano
        : bot?.puedeRecibirDano === true;
      if (!puedeRecibirDano) {
        continue;
      }
      const pies = esJugador ? control.posicion : bot?.posicion;
      if (pies === undefined) {
        continue;
      }
      posicionesActivas.set(participante.id, pies);
    }

    const sucesos: Suceso[] = [];
    // Hay un cofre por objeto (salvavidas, casco y botas). El primer
    // contacto nuevo con un cofre lo abre y revela su contenido; un
    // contacto nuevo posterior (tras salir y volver a entrar) permite a
    // cualquier participante recogerlo. Al recogerlo se emite UN suceso
    // `adquirido` (antes que los peligros del mismo paso, para que el
    // salvavidas proteja ya del río si coincide) y cofre y objeto
    // desaparecen de la escena. Un mismo participante no recoge dos
    // objetos en el mismo paso.
    if (partida.fase === 'jugando') {
      const participantesCerca: ParticipantePosicion[] = [];
      for (const [id, pies] of posicionesActivas) {
        participantesCerca.push({ id, x: pies.x, z: pies.z });
      }
      const recogidosEstePaso = new Set<string>();

      for (const { cofre, vista } of cofres) {
        const candidatos = participantesCerca.filter(
          (participante) => !recogidosEstePaso.has(participante.id),
        );
        const resultado = cofre.actualizarContactos(candidatos);
        if (resultado === null) {
          continue;
        }
        if (resultado.tipo === 'abierto') {
          vista.abrir();
        } else {
          sucesos.push({
            tipo: 'adquirido',
            participante: resultado.participante,
            objeto: resultado.objeto,
          });
          vista.retirar();
          recogidosEstePaso.add(resultado.participante);
        }
      }
    }

    // --- Peligro del río ---
    // Se comprueba DESPUÉS del movimiento y del paso físico, con la
    // posición de los PIES (`control.posicion`, no el centro de la
    // cápsula): así cruzar el puente por la cubierta no dispara nada y
    // caer al cauce sí. Cada transición fuera -> dentro emite UN único
    // suceso de peligro `'rio'`; los eliminados quedan fuera.
    // Sucesos y detección solo para participantes activos: mientras se
    // reproduce Death01 (o ya eliminados) no se generan nuevos daños.
    // Con salvavidas el participante sigue activo: el detector emite el
    // suceso y las reglas lo convierten en `protegido`, sin muerte.
    for (const participante of partida.participantes) {
      const pies = posicionesActivas.get(participante.id);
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

    // --- Peligros y catástrofes (después de cofres y río) ---
    // Con los participantes activos y sus pies actuales. El controlador
    // puro emite eventos para las vistas (aviso/impacto) y sucesos
    // `peligro` que las reglas aplicarán en este mismo paso. El orden
    // cofres → río → peligros → reglas permite que un objeto recogido en
    // este paso (p. ej. salvavidas) proteja ya del peligro del mismo paso.
    let peligroEnAvisoTrasPaso: TipoPeligro | null = null;
    if (partida.fase === 'jugando') {
      const participantesPeligro: ParticipantePeligro[] = [];
      for (const [id, pies] of posicionesActivas) {
        participantesPeligro.push({ id, x: pies.x, y: pies.y, z: pies.z });
      }
      const pasoPeligros = controlPeligros.actualizar(paso, participantesPeligro);
      for (const evento of pasoPeligros.eventos) {
        aplicarEventoPeligro(evento);
      }
      sucesos.push(...pasoPeligros.sucesos);
      peligroEnAvisoTrasPaso = controlPeligros.peligroEnAviso;
    }

    // --- Reglas de la partida ---
    // Los sucesos llegan como DATOS desde los sistemas del mundo (cofres,
    // río y peligros). Las reglas devuelven el estado nuevo (inmutable:
    // se reasigna) y los efectos producidos.
    const estadoAnterior = partida;
    const resultado = actualizarPartida(partida, sucesos);
    partida = resultado.estado;

    // Al finalizar la partida se cancelan los avisos activos pendientes:
    // el controlador deja de emitir y la vista del peligro en aviso
    // retira su efecto (temblor, retirada del mar o sombra). Un impacto
    // que ya haya empezado en este paso conserva su animación.
    if (estadoAnterior.fase === 'jugando' && partida.fase === 'finalizada') {
      controlPeligros.cancelar();
      if (peligroEnAvisoTrasPaso === 'terremoto') {
        vistaTerremoto.detenerAviso();
      } else if (peligroEnAvisoTrasPaso === 'tsunami') {
        vistaTsunami.detenerAviso();
      } else if (peligroEnAvisoTrasPaso === 'serpiente') {
        vistaSerpiente.detenerAviso();
      }
      // Si el diálogo de muerte seguía abierto (observador sin pulsar),
      // se oculta antes de presentar los resultados finales.
      pantallaMuerte.ocultar();
      pantallaResultado.mostrar(partida);
    }

    // El marcador se repinta solo cuando las reglas producen un estado
    // nuevo (pérdida de vida, eliminación, recogida de protectores, etc.).
    if (partida !== estadoAnterior) {
      hud.actualizar(partida);
      sincronizarEsprint(partida);
    }

    // Presentación de los efectos. El marcador de vidas e inventario ya se
    // ha actualizado con el estado de las reglas (incluido el consumo del
    // casco y la recogida de las botas); aquí se inicia el MISMO ciclo de
    // muerte/reaparición para el jugador y para cada bot. `protegido`,
    // `consumir`, `adquirido` y `victoria` quedan para futuras
    // presentaciones (docs/diseno.md). Los efectos `adquirido` del
    // salvavidas, el casco y las botas ya están reflejados en el HUD, sus
    // vistas se retiraron al detectar la recogida y la espera del esprint
    // ya está sincronizada para jugador y bots.
    // Varios daños al mismo participante en un mismo paso se resuelven con
    // UNA sola muerte (una animación `Death01`): será definitiva si alguna
    // de las pérdidas deja 0 vidas, aunque el primer efecto no lo fuera.
    const muertesDelPaso = new Map<IdParticipante, boolean>();
    for (const efecto of resultado.efectos) {
      if (efecto.tipo === 'perderVida') {
        const eraDefinitiva = muertesDelPaso.get(efecto.participante) ?? false;
        muertesDelPaso.set(
          efecto.participante,
          eraDefinitiva || efecto.vidasRestantes === 0,
        );
      }
    }
    for (const [participante, eliminado] of muertesDelPaso) {
      if (participante === ID_JUGADOR) {
        cicloJugador.iniciarMuerte(eliminado);
      } else {
        botsPorId.get(participante)?.iniciarMuerte(eliminado);
      }
    }
  },
  dibujar(dt) {
    escena.corrienteRio.actualizar(dt); // Corriente del río (solo visual)
    personaje.actualizar(dt); // AnimationMixer: una vez por fotograma
    for (const bot of bots) {
      bot.actualizarAnimacion(dt);
    }
    for (const { vista } of cofres) {
      vista.actualizar(dt);
    }
    // Presentación de peligros: temblor, colapso/caída de árboles,
    // retirada del mar/ola y sombra/serpiente (una vez por fotograma).
    vistaTerremoto.actualizar(dt);
    vistaTsunami.actualizar(dt);
    vistaSerpiente.actualizar(dt);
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
