/*
 * Parámetros numéricos de Epic Survival.
 *
 * Aquí viven los parámetros AJUSTABLES del juego, agrupados por
 * sistema: entrada, cámara, movimiento, animación, suelo,
 * transitabilidad, física, control del personaje y bucle.
 * Cada módulo importa `CONFIG` y lo usa como valor por defecto de sus
 * opciones (`opciones.x ?? CONFIG.seccion.x`), de modo que las pruebas
 * y los futuros ajustes pueden sobrescribir cualquier parámetro sin
 * tocar el código del sistema.
 *
 * Quedan FUERA, por naturaleza:
 *
 * - Las luces y la configuración gráfica (escena.ts, texturas.ts,
 *   cielo.ts, entorno.ts): son parámetros del renderer, no del juego.
 * - Los códigos de tecla y de botón (entrada.ts): identificadores del
 *   contrato con el dispositivo, no números ajustables.
 * - Los invariantes de validez (p. ej. el tope 0,9 de la zona muerta
 *   del mando) y los valores de geometría o algoritmo (sondas del
 *   puente, tolerancias, la inclinación inicial de la cámara): no son
 *   ajustes de juego. La geometría de la cápsula SÍ está aquí porque
 *   es el volumen con el que el personaje choca (hitbox): determina
 *   qué huecos atraviesa y contra qué se detiene.
 */
export const CONFIG = {
  /** Entrada: esprint, conversión del ratón y zona muerta del mando. */
  entrada: {
    /** Duración del esprint en segundos (diseno.md §4: 1,5). */
    duracionSprint: 1.5,
    /** Espera desde la activación antes de poder volver a esprintar (5). */
    esperaSprint: 5,
    /** Velocidad del ratón (px/s) que produce el eje máximo de cámara. */
    velocidadRatonMaxima: 1200,
    /** Zona muerta del stick del mando, entre 0 y 1. */
    zonaMuertaMando: 0.15,
  },

  /** Cámara en tercera persona (camara.ts). */
  camara: {
    /** Distancia horizontal detrás del personaje, en metros. */
    distancia: 4.5,
    /** Altura sobre la base del personaje, en metros. */
    altura: 2.2,
    /** Altura (sobre la base) a la que se mira al personaje, en metros. */
    puntoMira: 1.5,
    /** Inclinación mínima (rad): la cámara puede bajar un poco del foco. */
    pitchMin: -0.175,
    /** Inclinación máxima (rad): casi cenital (≈80°). */
    pitchMax: 1.396,
    /**
     * Velocidad de giro/inclinación con el eje a tope, en rad/s.
     * Eje tope = 1200 px/s de ratón o stick derecho al fondo: 180°/s
     * (la misma tasa de giro que el personaje).
     */
    sensibilidadGiro: Math.PI,
    /**
     * Constante de tiempo del seguimiento suave, en segundos. En
     * marcha constante la cámara va `velocidad × τ` por detrás del
     * personaje (0,2 m caminando a 2 m/s).
     */
    retardoSeguimiento: 0.1,
  },

  /** Movimiento del personaje (movimiento.ts). */
  movimiento: {
    /** Velocidad normal de marcha, en m/s. */
    velocidadMarcha: 2,
    /** Velocidad del esprint, en m/s (el doble que la marcha). */
    velocidadSprint: 4,
    /** Variación de velocidad al acelerar, en m/s². */
    aceleracion: 8,
    /**
     * Variación de velocidad al frenar, en m/s². Menor que la
     * aceleración: al soltar los controles el personaje se desliza.
     */
    freno: 6,
    /** Velocidad de giro con el eje a tope, en rad/s (180°/s). */
    velocidadGiro: Math.PI,
    /** Velocidad (m/s) a partir de la cual se considera que se camina. */
    umbralAnimacion: 0.05,
  },

  /** Animación del personaje (personaje.ts). */
  animacion: {
    /** Duración por defecto de los fundidos entre clips, en segundos. */
    fusionSegundos: 0.25,
  },

  /** Consulta de la superficie pisable (suelo.ts). */
  suelo: {
    /** Altura de la que se lanza el rayo vertical (sobre el terreno más alto). */
    origenRayo: 500,
    /** Longitud del rayo vertical: alcanza hasta muy por debajo del suelo. */
    longitudRayo: 1000,
    /**
     * Subida máxima al tablero de un puente en metros: la cubierta se
     * pisa si no supera `yActual + 0,75`. Medido: escalones de orilla
     * 0,36/0,46 m; lecho del río a 2,55 m por debajo.
     */
    umbralSubida: 0.75,
  },

  /**
   * Sensor de transitabilidad (src/mundo/transitable.ts): decide si un
   * punto X/Z es tierra pisable o zona no transitable (agua/sin terreno).
   */
  transitable: {
    /**
     * Margen vertical mínimo entre la superficie pisable y la lámina de
     * agua, en m. Evita que los bots pisen el borde justo al nivel del
     * mar o del río.
     */
    margenAgua: 0.1,
  },

  /**
   * Detección de entrada en el río (src/mundo/deteccionRio.ts). La
   * consulta geométrica vive en src/mundo/rio.ts y solo usa la malla
   * del río (no el mar).
   */
  rio: {
    /**
     * Margen por encima de la lámina para considerar que los pies han
     * entrado en el río, en m.
     */
    margenEntrada: 0.05,
    /**
     * Margen por encima de la lámina para considerar que se ha salido
     * del río una vez dentro, en m. Mayor que `margenEntrada`: evita
     * entradas repetidas al oscilar justo en la superficie (histéresis).
     */
    margenSalida: 0.2,
  },

  /** Mundo físico con Rapier (src/fisica/mundo.ts). */
  fisica: {
    /**
     * Aceleración de la gravedad en m/s² sobre el eje Y (negativa, hacia
     * abajo). El mundo ya avanza con el bucle, pero la gravedad solo
     * afecta a los cuerpos dinámicos: la cápsula del personaje es
     * cinemática y su altura la resuelven el snap-to-ground y el
     * autostep (sin salto ni caídas por ahora; ver docs/diseno.md).
     */
    gravedad: -9.81,
  },

  /**
   * Controlador físico del personaje (src/jugador/control.ts).
   *
   * La cápsula es el volumen con el que el personaje choca contra el
   * escenario. Su geometría (alto y radio) es un ajuste de juego:
   * cambia qué huecos atraviesa y contra qué se detiene. Los ángulos
   * y distancias son los que reparte el `KinematicCharacterController`
   * de Rapier al resolver cada desplazamiento.
   */
  jugador: {
    /** Alto total de la cápsula en m (medido: el modelo mide 1,820). */
    alto: 1.82,
    /** Radio de la cápsula en m (medido: 0,30 deja el cuerpo inscrito). */
    radio: 0.3,
    /** Separación que el controlador conserva de los obstáculos, en m. */
    offset: 0.01,
    /** Escalón que se sube de un solo movimiento (autostep), en m. */
    autostep: 0.35,
    /** Ancho mínimo de un escalón para poder subirlo, en m. */
    autostepAncho: 0.2,
    /**
     * Distancia de pegado al suelo (snap-to-ground), en m. Debe cubrir
     * el mayor salto que se pueda dar caminando: la bajada de la
     * cubierta del puente al terreno mide 1,46 m. Medido: con 0,5 o
     * 1,0 la cápsula queda flotando al pasar un borde de 1,46 m; con
     * 1,5 o más baja y sigue el suelo en todos los pasos.
     */
    snapSuelo: 2,
    /** Pendiente máxima que se puede subir, en grados (orilla: 33°). */
    pendienteSubida: 60,
    /** Pendiente a partir de la que se resbala, en grados. */
    pendienteResbalo: 80,
    /**
     * Bits de grupo de interacción (InteractionGroups de Rapier): la
     * cápsula pertenece a `personaje` y su máscara solo admite
     * `escenario`, así que dos cápsulas NO generan contacto físico (no
     * se empujan). El filtro del controlador sí incluye ambos grupos,
     * de modo que cada personaje ve a los demás como obstáculo (no se
     * atraviesan). Ver src/jugador/control.ts.
     */
    grupos: {
      escenario: 1 << 0,
      personaje: 1 << 1,
    },
  },

  /**
   * Reglas de partida (src/reglas/partida.ts): lógica pura de
   * participantes, vidas, protectores y victoria.
   */
  reglas: {
    /** Mínimo del plantel: la máquina completa con CPU hasta aquí. */
    minParticipantes: 3,
    /** Máximo de participantes por partida (diseno.md §3.1). */
    maxParticipantes: 8,
    /** Vidas con las que empieza cada participante (diseno.md §3.2). */
    vidasIniciales: 3,
    /**
     * Espera entre esprints CON BOTAS DE VELOCIDAD, en segundos
     * (diseno.md §3.4: de 5 a 3). La base (5) es
     * `CONFIG.entrada.esperaSprint` y la duración del esprint NO
     * cambia (`CONFIG.entrada.duracionSprint`, 1,5 s). La aplica
     * `entrada.fijarEsperaSprint` desde main.ts al recibir el efecto
     * `adquirido` de las reglas; la lógica del temporizador sigue
     * siendo de src/nucleo/entrada.ts.
     */
    esperaSprintConBotas: 3,
  },

  /**
   * Rivales controlados por la CPU (src/bots/cerebro.ts y src/bots/bot.ts).
   *
   * Las apariciones están en coordenadas X/Z del mundo y se midieron
   * contra la geometría real de public/modelos/jungla.glb: puntos con
   * altura de terreno >= 1,0 m, holgura de 2 m frente a troncos, rocas y
   * puente, y pendientes suaves. Son tierra transitable (por encima del
   * agua) y están a >= 13,6 m entre sí y del jugador en (0, -1,5).
   */
  bots: {
    /** Semilla base del generador determinista; cada bot usa semilla + índice. */
    semilla: 20261210,
    /**
     * Puntos de aparición de las CPU (máximo 8 participantes - 1 humano
     * = 7), en el mismo orden que los participantes CPU de la partida.
     */
    aparicionesCpu: [
      { x: -9, z: 20 },
      { x: 16, z: 15 },
      { x: 21, z: -6 },
      { x: -18, z: -12 },
      { x: 4, z: -21 },
      { x: -17, z: 2 },
      { x: 2, z: 12 },
    ],
    /** Exploración aleatoria y detección de terreno no transitable. */
    exploracion: {
      /** Segundos entre cambios de rumbo, en s. */
      intervaloCambioRumbo: 4.5,
      /** Desvío máximo de cada cambio de rumbo, en rad (±135°). */
      giroMaximoCambio: Math.PI * 0.75,
      /** Alcance de las sondas hacia delante para detectar agua/bordes, en m. */
      distanciaSonda: 1.5,
      /** Número de puntos repartidos en ese alcance (incluye el extremo). */
      muestrasSonda: 4,
      /** Direcciones candidatas al buscar un rumbo transitable (círculo). */
      muestrasRumbo: 36,
    },
    /** Seguimiento del rumbo objetivo mediante el eje `girar`. */
    direccion: {
      /** Ganancia del eje de giro por radián de desfase (rad -> [-1, 1]). */
      gananciaGiro: 2,
      /** Diferencia angular por debajo de la cual no se gira, en rad. */
      umbralRumbo: 0.05,
      /** Si el rumbo queda más lejos, se gira en el sitio sin avanzar (rad). */
      anguloMaximoAvanzando: Math.PI / 2,
    },
    /** Reacción cuando la cápsula no avanza pese a pedirlo. */
    bloqueo: {
      /** Velocidad real por debajo de la cual se considera bloqueado, m/s. */
      velocidadMinima: 0.2,
      /** Tiempo continuo bloqueado antes de reaccionar, en s. */
      tiempoReaccion: 0.5,
      /** Desvío aleatorio máximo respecto al rumbo contrario, en rad (±60°). */
      desvioMaximoReaccion: Math.PI / 3,
    },
  },

  /** Bucle de ejecución (bucle.ts). */
  bucle: {
    /** Duración de cada paso fijo de lógica, en segundos (1/60). */
    paso: 1 / 60,
    /** Duración máxima admitida para un fotograma, en segundos. */
    duracionMaximaFotograma: 0.25,
    /** Máximo de pasos de lógica que se ejecutan en un mismo fotograma. */
    maxPasosPorFotograma: 5,
  },
} as const;
