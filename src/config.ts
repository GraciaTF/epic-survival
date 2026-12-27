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
    /**
     * Colisión de la cámara: margen que se deja entre la cámara y el
     * obstáculo para no atravesarlo ni recortarlo con el plano cercano,
     * en metros (0,2).
     */
    margenColision: 0.2,
    /**
     * Distancia mínima al foco cuando hay un obstáculo pegado, en metros
     * (0,1). Evita que la cámara llegue al propio foco (mira degenerada);
     * si el impacto está aún más cerca, la cámara se queda en el impacto
     * porque nunca lo atraviesa.
     */
    distanciaMinima: 0.1,
    /**
     * Constante de tiempo para recuperar la distancia habitual cuando
     * desaparece el obstáculo, en segundos (0,3). Acercarse es inmediato
     * para no atravesar nunca la geometría.
     */
    retardoRecuperacion: 0.3,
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
     * Subida máxima a la superficie de un puente en metros: se pisa si
     * no supera `yActual + 0,75`. Las rampas de acceso conectan las
     * orillas con la cubierta sin escalón; el umbral sigue evitando que
     * desde el lecho del río (2,55 m por debajo) se pise la cubierta
     * (2,23 m).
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

  /**
   * Límite invisible del mar (src/mundo/transitable.ts y src/jugador/control.ts).
   * El mar NO causa daño y se puede vadear hasta cierta profundidad; más
   * allá una barrera invisible impide avanzar y salir de la zona jugable,
   * igual para el jugador y para los bots. El tsunami sigue siendo un
   * peligro independiente que resta vidas.
   */
  limiteMar: {
    /**
     * Profundidad máxima vadeable del mar, en m, medida desde la lámina
     * de agua hasta el lecho marino. A partir de este valor la zona deja
     * de ser jugable y la barrera invisible frena el avance.
     */
    profundidadMaxima: 1,
  },

  /** Mundo físico con Rapier (src/fisica/mundo.ts). */
  fisica: {
    /**
     * Aceleración de la gravedad en m/s² sobre el eje Y (negativa, hacia
     * abajo). La usan tanto el mundo Rapier (cuerpos dinámicos) como el
     * controlador físico de TODOS los personajes (jugador y bots):
     * integra la velocidad vertical y deja que el personaje caiga
     * cuando no hay superficie bajo sus pies.
     */
    gravedad: -9.81,
    /**
     * Magnitud máxima de la velocidad de caída, en m/s. Limita la
     * velocidad vertical que integra el controlador del personaje para
     * que una caída muy alta no crezca sin límite.
     */
    velocidadMaximaCaida: 50,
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
     * Distancia de pegado al suelo (snap-to-ground), en m. Cubre
     * pendientes suaves, juntas y escalones pequeños mientras el
     * personaje está apoyado, sin teletransportarlo desde alturas: al
     * superar esta distancia la cápsula deja de estar apoyada y empieza
     * a caer por gravedad. Solo se activa cuando el paso parte del
     * suelo; en el aire queda desactivado.
     */
    snapSuelo: 0.4,
    /**
     * Velocidad de impacto mínima (m/s) para que un contacto con el
     * suelo tras una caída se marque como estado `aterrizando` en vez
     * de `apoyado` (p. ej. el ajuste inicial al aparecer no aterriza).
     */
    velocidadAterrizajeMinima: 0.5,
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
    /**
     * Búsqueda y recogida de cofres por los bots: detectan un cofre
     * disponible a menos de la distancia indicada, se acercan hasta el
     * radio de contacto, se retiran y vuelven a entrar para respetar la
     * mecánica de apertura y segundo contacto.
     */
    cofres: {
      /** Distancia horizontal máxima de detección, en m (se detecta a < 5). */
      distanciaDeteccion: 5,
      /**
       * Margen adicional más allá del radio de contacto para considerar
       * que el bot ha salido del cofre antes de volver a entrar, en m.
       */
      margenRetirada: 0.4,
      /**
       * Duración del desvío lateral cuando el bot queda bloqueado camino
       * del cofre, en s.
       */
      duracionDesvio: 0.6,
    },
  },

  /**
   * Objetos del escenario (src/objetos/): salvavidas, casco y botas, los
   * tres objetos protectores implementados. Los parámetros de sorteo,
   * recogida y vista viven aquí para poder ajustarlos sin tocar la
   * lógica. En partida cada uno aparece oculto dentro de un cofre.
   */
  objetos: {
    salvavidas: {
      /** Radio horizontal de recogida, en m (distancia XZ a los pies). */
      radioRecogida: 1.0,
      /**
       * Separación mínima horizontal respecto a obstáculos colisionables
       * (troncos, rocas, puente), en m: garantiza que el objeto sea
       * accesible y no quede dentro de un obstáculo.
       */
      margenObstaculo: 0.6,
      /**
       * Margen alrededor del punto que también debe ser tierra fuera de
       * río y mar, en m: evita colocar el salvavidas medio en el agua o
       * colgado de un borde.
       */
      margenOrilla: 0.35,
      /** Intentos de sorteo aleatorio antes de recorrer la rejilla de respaldo. */
      intentosSorteo: 2000,
      /** Paso de la rejilla de respaldo, en m. */
      pasoRejilla: 1,
      /** Altura del centro del flotador sobre la superficie del terreno, en m. */
      alturaVisual: 0.35,
      /** Radio del flotador, en m. */
      radioVisual: 0.42,
      /** Grosor del tubo del flotador, en m. */
      grosorVisual: 0.13,
      /** Velocidad de giro del flotador, en rad/s. */
      velocidadGiro: 1.2,
      /** Amplitud del balanceo vertical, en m. */
      amplitudBalanceo: 0.08,
      /** Frecuencia del balanceo vertical, en rad/s. */
      frecuenciaBalanceo: 2.4,
    },
    casco: {
      /** Radio horizontal de recogida, en m (distancia XZ a los pies). */
      radioRecogida: 1.0,
      /**
       * Separación mínima horizontal respecto a obstáculos colisionables
       * (troncos, rocas, puente), en m: garantiza que el casco sea
       * accesible y no quede dentro de un obstáculo.
       */
      margenObstaculo: 0.6,
      /**
       * Margen alrededor del punto que también debe ser tierra fuera de
       * río y mar, en m: evita colocar el casco medio en el agua o
       * colgado de un borde.
       */
      margenOrilla: 0.35,
      /** Intentos de sorteo aleatorio antes de recorrer la rejilla de respaldo. */
      intentosSorteo: 2000,
      /** Paso de la rejilla de respaldo, en m. */
      pasoRejilla: 1,
      /** Altura del centro visual del casco sobre el terreno, en m. */
      alturaVisual: 0.28,
      /** Radio de la cúpula del casco, en m. */
      radioVisual: 0.27,
      /** Grosor del ala del casco, en m. */
      grosorAlaVisual: 0.035,
      /** Velocidad de giro del casco, en rad/s. */
      velocidadGiro: 1.0,
      /** Amplitud del balanceo vertical, en m. */
      amplitudBalanceo: 0.07,
      /** Frecuencia del balanceo vertical, en rad/s. */
      frecuenciaBalanceo: 2.2,
    },
    botas: {
      /** Radio horizontal de recogida, en m (distancia XZ a los pies). */
      radioRecogida: 1.0,
      /**
       * Separación mínima horizontal respecto a obstáculos colisionables
       * (troncos, rocas, puente), en m: garantiza que las botas sean
       * accesibles y no queden dentro de un obstáculo.
       */
      margenObstaculo: 0.6,
      /**
       * Margen alrededor del punto que también debe ser tierra fuera de
       * río y mar, en m: evita colocar las botas medio en el agua o
       * colgadas de un borde.
       */
      margenOrilla: 0.35,
      /** Intentos de sorteo aleatorio antes de recorrer la rejilla de respaldo. */
      intentosSorteo: 2000,
      /** Paso de la rejilla de respaldo, en m. */
      pasoRejilla: 1,
      /** Altura del centro visual de las botas sobre el terreno, en m. */
      alturaVisual: 0.22,
      /** Separación entre la bota izquierda y la derecha, en m. */
      separacionVisual: 0.15,
      /** Ancho de la caña de cada bota, en m. */
      anchoCana: 0.11,
      /** Alto de la caña de cada bota, en m. */
      altoCana: 0.2,
      /** Fondo (grosor) de la caña de cada bota, en m. */
      fondoCana: 0.12,
      /** Ancho del pie de cada bota, en m. */
      anchoPie: 0.12,
      /** Alto del pie de cada bota, en m. */
      altoPie: 0.09,
      /** Largo del pie de cada bota, en m. */
      largoPie: 0.24,
      /** Grosor de la suela de cada bota, en m. */
      grosorSuela: 0.035,
      /** Velocidad de giro de las botas, en rad/s. */
      velocidadGiro: 1.1,
      /** Amplitud del balanceo vertical, en m. */
      amplitudBalanceo: 0.07,
      /** Frecuencia del balanceo vertical, en rad/s. */
      frecuenciaBalanceo: 2.3,
    },
  },

  /**
   * Cofres que ocultan los objetos protectores (src/objetos/cofre.ts y
   * src/objetos/vistaCofre.ts). Todos los cofres son idénticos: no
   * revelan su contenido hasta el primer contacto.
   */
  cofres: {
    /** Radio horizontal de contacto con el cofre, en m. */
    radioContacto: 1.1,
    /**
     * Separación mínima horizontal respecto a obstáculos colisionables
     * (troncos, rocas, puente), en m: garantiza que el cofre sea
     * accesible y no quede dentro de un obstáculo.
     */
    margenObstaculo: 0.7,
    /**
     * Margen alrededor del punto que también debe ser tierra fuera de
     * río y mar, en m: evita colocar el cofre medio en el agua o colgado
     * de un borde.
     */
    margenOrilla: 0.4,
    /** Intentos de sorteo aleatorio antes de recorrer la rejilla de respaldo. */
    intentosSorteo: 2000,
    /** Paso de la rejilla de respaldo, en m. */
    pasoRejilla: 1,
    /** Ancho del cofre, en m. */
    ancho: 0.72,
    /** Alto de la caja del cofre (sin tapa), en m. */
    alto: 0.34,
    /** Fondo del cofre, en m. */
    fondo: 0.5,
    /** Grosor de la tapa, en m. */
    grosorTapa: 0.11,
    /** Ancho de los refuerzos metálicos, en m. */
    anchoRefuerzo: 0.075,
    /** Altura a la que se revela el contenido sobre el terreno, en m. */
    alturaContenido: 0.34,
    /** Ángulo máximo de apertura de la tapa, en rad. */
    anguloApertura: 1.95,
    /** Duración de la animación de apertura de la tapa, en s. */
    duracionApertura: 0.45,
  },

  /**
   * Peligros y catástrofes de Epic Survival (docs/diseno.md §3.5;
   * src/peligros/). El mínimo jugable son tres fenómenos con la misma
   * probabilidad de aparecer y posibilidad de repetirse: terremoto,
   * tsunami y serpiente gigante.
   *
   * Los avisos previos y las esperas entre fenómenos se acortan con el
   * avance de la partida: el director puro reparte las apariciones y
   * `main.ts` conecta cada aviso con su vista (temblor de cámara, retirada
   * del agua/ola y sombra de la serpiente).
   */
  peligros: {
    /** Peligros del mínimo jugable; se eligen equiprobablemente. */
    tipos: ['terremoto', 'tsunami', 'serpiente'] as const,
    /** Aviso previo de la PRIMERA aparición de cualquier peligro, en s (4). */
    avisoInicial: 4,
    /** Aviso mínimo cuando los fenómenos ya se han repetido, en s (0,5). */
    avisoMinimo: 0.5,
    /** Reducción del aviso por cada aparición adicional, en s (0,5). */
    reduccionAviso: 0.5,
    /**
     * Horquilla de espera hasta la primera aparición, en s (14–18). La
     * segunda aparición usa 12–16, la tercera 10–14, la cuarta 8–12… al
     * restar cada vez `reduccionIntervalo` a ambos extremos.
     */
    intervaloInicial: { min: 14, max: 18 },
    /** Reducción de ambos extremos de la horquilla por aparición, en s (2). */
    reduccionIntervalo: 2,
    /**
     * Suelo de la horquilla cuando ya se ha reducido todo lo posible, en s
     * (2–5): las esperas siguen acortándose hasta estabilizarse aquí.
     */
    intervaloMinimo: { min: 2, max: 5 },
    /** Terremoto: colapso del puente y caída de un árbol aleatorio. */
    terremoto: {
      /** Amplitud máxima del temblor de cámara durante el aviso, en m (0,12). */
      amplitudTemblor: 0.12,
      /** Frecuencia angular del temblor de cámara, en rad/s (30). */
      frecuenciaTemblor: 30,
      /** Balanceo máximo (roll) de la cámara por el temblor, en rad (0,025). */
      giroTemblor: 0.025,
      /** Radio horizontal de impacto del árbol al caer, en m (1,2). */
      radioImpactoArbol: 1.2,
      /** Duración de la caída visual de un árbol, en s (0,9). */
      duracionCaidaArbol: 0.9,
      /** Duración del colapso visual del puente, en s (1,2). */
      duracionColapsoPuente: 1.2,
    },
    /** Tsunami: una ola alcanza un cuarto de la isla. */
    tsunami: {
      /** Apertura angular del sector afectado, en rad (π/2 = 1/4 de la isla). */
      anguloSector: Math.PI / 2,
      /** Nivel del mar/terreno emergido usado para medir la isla (0 m). */
      nivelMar: 0,
      /** Descenso temporal del mar durante el aviso, en m (1,1). */
      retiradaAgua: 1.1,
      /**
       * Margen exterior sobre el radio de tierra que alcanza la zona
       * afectada, en m (2): incluye toda la costa y la playa.
       */
      margenRadio: 2,
      /** Altura de la cresta de la ola, en m (5,5). */
      alturaOla: 5.5,
      /** Radio inicial de la ola respecto al radio de la isla (1,15). */
      radioInicialOla: 1.15,
      /** Radio final del barrido de la ola respecto al radio de la isla (0,15). */
      radioFinalOla: 0.15,
      /** Duración del barrido visual de la ola, en s (1,3). */
      duracionOla: 1.3,
    },
    /** Serpiente gigante: sombra previa y ataque por engullimiento. */
    serpiente: {
      /** Radio horizontal de engullimiento en el punto de ataque, en m (1,7). */
      radioAtaque: 1.7,
      /** Radio visual de la sombra previa, en m (1,35). */
      radioSombra: 1.35,
      /** Altura visual de la sombra sobre los pies, en m (0,06). */
      alturaSombra: 0.06,
      /** Duración de la aparición/retirada visual de la serpiente, en s (1,4). */
      duracionAparicion: 1.4,
      /** Radio máximo del cuerpo de la serpiente, en m (0,55). */
      radioCuerpo: 0.55,
      /** Longitud visual de la serpiente, en m (6). */
      longitud: 6,
      /** Altura máxima de la serpiente al emerger, en m (2,6). */
      alturaMaxima: 2.6,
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
