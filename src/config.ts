/*
 * Parámetros numéricos de Epic Survival.
 *
 * Aquí viven los parámetros AJUSTABLES del juego, agrupados por
 * sistema: entrada, cámara, movimiento, animación, suelo y bucle.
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
 *   puente, tolerancias, magnitudes derivadas como el radio y la
 *   inclinación inicial de la cámara): no son ajustes de juego.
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

  /** Mundo físico con Rapier (src/fisica/mundo.ts). */
  fisica: {
    /**
     * Aceleración de la gravedad en m/s² sobre el eje Y (negativa, hacia
     * abajo). Todavía no actúa sobre el personaje: la física todavía no
     * está conectada al bucle ni a la consulta del suelo.
     */
    gravedad: -9.81,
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
