import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { ControlPersonaje, Coordenadas, EstadoVertical } from '../jugador/control';
import { ControladorMovimiento } from '../nucleo/movimiento';
import type { IntencionMovimiento } from '../nucleo/movimiento';
import type { Personaje } from '../personajes/personaje';
import type { NombreClip } from '../pruebas/carga';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida, Suceso } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import type { ParticipanteHud } from '../ui/hud';
import { DetectorRio } from '../mundo/deteccionRio';
import type { ConsultaAlturaRio } from '../mundo/rio';
import { CicloVida } from './cicloVida';

/*
 * Integración del ciclo de daño, muerte y reaparición del JUGADOR con
 * las reglas puras y el detector del río, sin Three.js/Rapier reales en
 * la física (dobles de Personaje y ControlPersonaje):
 *
 * - entrar en el agua emite un único peligro de río, resta una vida y
 *   reproduce Death01;
 * - mientras dura Death01 no se mueve por el cauce, no se consulta el
 *   río ni se pierden más vidas, y no se reinicia la animación;
 * - al terminar Death01 reaparece en su punto inicial (tierra), el
 *   detector sale del río sin generar otro peligro y recupera el control;
 * - no hay reapariciones múltiples ni animaciones repetidas;
 * - con la última vida Death01 se reproduce igualmente y queda
 *   eliminado, sin reaparecer;
 * - con salvavidas las reglas emiten `protegido`: no hay Death01 ni
 *   bloqueo;
 * - el HUD (vista pura) refleja cada vida perdida y la eliminación.
 */

const ID_JUGADOR = 'jugador';
const PASO = CONFIG.bucle.paso;
const APARICION: Coordenadas = { x: 10, y: 1, z: 0 };
const DENTRO_RIO: Coordenadas = { x: 0, y: 0.3, z: 0 };

/** Río sintético: Y = 0,4 dentro de [-2, 2] × [-2, 2]. */
const alturaRioBase: ConsultaAlturaRio = (x, z) =>
  x >= -2 && x <= 2 && z >= -2 && z <= 2 ? 0.4 : null;

class PersonajeFalso {
  readonly objeto = new THREE.Object3D();
  readonly clips: NombreClip[] = [];
  private readonly oyentes: Array<(clip: NombreClip) => void> = [];

  reproducir(clip: NombreClip, _fundido?: number): void {
    this.clips.push(clip);
  }

  actualizar(_dt: number): void {}

  alTerminarClip(oyente: (clip: NombreClip) => void): () => void {
    this.oyentes.push(oyente);
    return () => {
      const indice = this.oyentes.indexOf(oyente);
      if (indice !== -1) {
        this.oyentes.splice(indice, 1);
      }
    };
  }

  /** Simula el evento `finished` del AnimationMixer. */
  terminarClip(clip: NombreClip): void {
    for (const oyente of [...this.oyentes]) {
      oyente(clip);
    }
  }

  contarClip(clip: NombreClip): number {
    return this.clips.filter((nombre) => nombre === clip).length;
  }
}

class ControlFalso implements ControlPersonaje {
  posicion: Coordenadas;
  enSuelo = true;
  estadoVertical: EstadoVertical = 'apoyado';
  velocidadVertical = 0;
  velocidadImpacto = 0;
  readonly reubicaciones: Coordenadas[] = [];

  constructor(inicial: Coordenadas) {
    this.posicion = { x: inicial.x, y: inicial.y, z: inicial.z };
  }

  desplazar(delta: Coordenadas, _paso?: number): void {
    this.posicion = {
      x: this.posicion.x + delta.x,
      y: this.posicion.y + delta.y,
      z: this.posicion.z + delta.z,
    };
  }

  reubicar(posicion: Coordenadas): void {
    this.reubicaciones.push({ x: posicion.x, y: posicion.y, z: posicion.z });
    this.posicion = { x: posicion.x, y: posicion.y, z: posicion.z };
    this.enSuelo = false;
    this.estadoVertical = 'en_aire';
    this.velocidadVertical = 0;
    this.velocidadImpacto = 0;
  }
}

function crearJugador(estadoInicial?: EstadoPartida) {
  let consultasRio = 0;
  const alturaRioContada: ConsultaAlturaRio = (x, z) => {
    consultasRio++;
    return alturaRioBase(x, z);
  };
  const detector = new DetectorRio(alturaRioContada);
  const control = new ControlFalso(APARICION);
  const personaje = new PersonajeFalso();
  const intencion = { avanzar: 0, girar: 0, sprintActivo: false };
  const movimiento = new ControladorMovimiento(
    personaje as unknown as Personaje,
    intencion as IntencionMovimiento,
    control,
    () => 0,
  );
  const ciclo = new CicloVida({
    aparicion: APARICION,
    alIniciarMuerte: () => {
      movimiento.detener();
      personaje.reproducir('Death01');
    },
    reubicar: (posicion) => {
      movimiento.reubicar(posicion);
    },
  });
  personaje.alTerminarClip((clip) => ciclo.notificarClipTerminado(clip));

  let estado =
    estadoInicial ??
    crearPartida({ participantes: [{ id: ID_JUGADOR, tipo: 'humano' }] });
  let vistaHud = crearVistaHud(estado, { idJugador: ID_JUGADOR });

  const tarjetaJugador = (): ParticipanteHud => {
    const encontrada = vistaHud.participantes.find((p) => p.id === ID_JUGADOR);
    if (encontrada === undefined) {
      throw new Error('No se encontró la tarjeta del jugador en el HUD.');
    }
    return encontrada;
  };

  const participanteJugador = () => {
    const encontrado = estado.participantes.find((p) => p.id === ID_JUGADOR);
    if (encontrado === undefined) {
      throw new Error('No se encontró al jugador en la partida.');
    }
    return encontrado;
  };

  return {
    control,
    personaje,
    intencion,
    movimiento,
    ciclo,
    detector,
    get estado(): EstadoPartida {
      return estado;
    },
    get consultasRio(): number {
      return consultasRio;
    },
    get vidaJugador(): number {
      return participanteJugador().vidas;
    },
    get eliminadoJugador(): boolean {
      return participanteJugador().eliminado;
    },
    get hudJugador(): ParticipanteHud {
      return tarjetaJugador();
    },

    /** Reproduce un paso del bucle de main.ts para el jugador. */
    paso(
      opciones: {
        avanzar?: number;
        girar?: number;
        sucesosExtra?: readonly Suceso[];
      } = {},
    ) {
      if (opciones.avanzar !== undefined) {
        intencion.avanzar = opciones.avanzar;
      }
      if (opciones.girar !== undefined) {
        intencion.girar = opciones.girar;
      }

      const finDeMuerte = ciclo.actualizar();
      if (ciclo.bloqueado) {
        movimiento.actualizarBloqueado(PASO);
      } else if (!finDeMuerte) {
        movimiento.actualizar(PASO);
      }

      const sucesos: Suceso[] = [...(opciones.sucesosExtra ?? [])];
      if (ciclo.puedeRecibirDano) {
        if (detector.actualizar(ID_JUGADOR, control.posicion)) {
          sucesos.push({ tipo: 'peligro', participante: ID_JUGADOR, peligro: 'rio' });
        }
      }

      const estadoAnterior = estado;
      const resultado = actualizarPartida(estado, sucesos);
      estado = resultado.estado;
      if (estado !== estadoAnterior) {
        vistaHud = crearVistaHud(estado, { idJugador: ID_JUGADOR });
      }
      // Mismo reparto que main.ts: una muerte por participante y paso,
      // definitiva si alguna pérdida del paso deja 0 vidas.
      const muertesDelPaso = new Map<string, boolean>();
      for (const efecto of resultado.efectos) {
        if (efecto.tipo === 'perderVida') {
          muertesDelPaso.set(
            efecto.participante,
            (muertesDelPaso.get(efecto.participante) ?? false) ||
              efecto.vidasRestantes === 0,
          );
        }
      }
      for (const [participante, eliminado] of muertesDelPaso) {
        if (participante === ID_JUGADOR) {
          ciclo.iniciarMuerte(eliminado);
        }
      }
      return resultado;
    },
  };
}

describe('Ciclo de vida del jugador con el río y las reglas', () => {
  it('entra en el río, pierde una vida con Death01, queda bloqueado y reaparece una sola vez', () => {
    const j = crearJugador();
    expect(j.vidaJugador).toBe(CONFIG.reglas.vidasIniciales);
    expect(j.hudJugador.corazones).toEqual([true, true, true]);

    // Con control activo camina con normalidad.
    for (let i = 0; i < 15; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.control.posicion.z).toBeGreaterThan(APARICION.z);

    // Entra en el cauce: una única pérdida de vida y Death01.
    j.control.posicion = { ...DENTRO_RIO };
    const entrada = j.paso();
    expect(entrada.efectos).toContainEqual({
      tipo: 'perderVida',
      participante: ID_JUGADOR,
      peligro: 'rio',
      vidasRestantes: 2,
    });
    expect(j.vidaJugador).toBe(2);
    expect(j.eliminadoJugador).toBe(false);
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.ciclo.bloqueado).toBe(true);
    expect(j.ciclo.puedeRecibirDano).toBe(false);
    expect(j.personaje.contarClip('Death01')).toBe(1);
    // HUD actualizado con la vida perdida.
    expect(j.hudJugador.corazones).toEqual([true, true, false]);
    expect(j.hudJugador.eliminado).toBe(false);

    // Mientras dura Death01: ni camina por el cauce, ni recibe más
    // daños, ni se vuelve a consultar el río, ni se reinicia la animación.
    const posicionEnRio = { ...j.control.posicion };
    const clipsAntes = j.personaje.clips.length;
    const consultasAntes = j.consultasRio;
    for (let i = 0; i < 40; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.control.posicion).toEqual(posicionEnRio);
    expect(j.vidaJugador).toBe(2);
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.personaje.contarClip('Death01')).toBe(1);
    expect(j.personaje.clips.length).toBe(clipsAntes);
    expect(j.consultasRio).toBe(consultasAntes);

    // El fin de otro clip no provoca reaparición.
    j.personaje.terminarClip('Idle_Loop');
    j.paso();
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.control.posicion).toEqual(posicionEnRio);

    // Fin de Death01: se procesa en el siguiente paso de lógica y
    // reaparece en el punto inicial, en tierra.
    j.intencion.avanzar = 0;
    j.personaje.terminarClip('Death01');
    expect(j.ciclo.estado).toBe('muriendo');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.ciclo.bloqueado).toBe(false);
    expect(j.ciclo.puedeRecibirDano).toBe(true);
    expect(j.control.posicion).toEqual(APARICION);
    expect(j.movimiento.velocidadActual).toBe(0);
    expect(j.control.enSuelo).toBe(false);
    expect(j.control.estadoVertical).toBe('en_aire');
    expect(j.control.velocidadVertical).toBe(0);
    expect(j.control.velocidadImpacto).toBe(0);
    expect(j.personaje.objeto.position.x).toBeCloseTo(APARICION.x, 10);
    expect(j.personaje.objeto.position.y).toBeCloseTo(APARICION.y, 10);
    expect(j.personaje.objeto.position.z).toBeCloseTo(APARICION.z, 10);
    expect(j.control.reubicaciones).toHaveLength(1);
    expect(j.vidaJugador).toBe(2);
    // El detector sale del río al reaparecer en tierra: sin nuevo peligro.
    expect(j.detector.estaDentro(ID_JUGADOR)).toBe(false);

    // Recupera el control y no se produce una reaparición múltiple.
    for (let i = 0; i < 15; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.control.posicion.z).toBeGreaterThan(APARICION.z);
    expect(j.ciclo.estado).toBe('activo');
    expect(j.personaje.contarClip('Death01')).toBe(1);
    expect(j.control.reubicaciones).toHaveLength(1);
  });

  it('a la última vida reproduce Death01 y queda eliminado sin reaparecer', () => {
    const j = crearJugador();

    // Primera vida: cae al río, muere y reaparece.
    j.control.posicion = { ...DENTRO_RIO };
    j.paso();
    expect(j.vidaJugador).toBe(2);
    j.intencion.avanzar = 0;
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.control.posicion).toEqual(APARICION);

    // Segunda vida: vuelve a entrar, muere y reaparece.
    j.control.posicion = { ...DENTRO_RIO };
    j.paso();
    expect(j.vidaJugador).toBe(1);
    expect(j.hudJugador.corazones).toEqual([true, false, false]);
    expect(j.personaje.contarClip('Death01')).toBe(2);
    j.intencion.avanzar = 0;
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.control.posicion).toEqual(APARICION);

    // Tercera y última vida: Death01 también, eliminación definitiva.
    j.control.posicion = { ...DENTRO_RIO };
    const final = j.paso();
    expect(j.vidaJugador).toBe(0);
    expect(j.eliminadoJugador).toBe(true);
    expect(final.efectos).toContainEqual({
      tipo: 'perderVida',
      participante: ID_JUGADOR,
      peligro: 'rio',
      vidasRestantes: 0,
    });
    expect(final.efectos).toContainEqual({ tipo: 'eliminar', participante: ID_JUGADOR });
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.personaje.contarClip('Death01')).toBe(3);
    expect(j.hudJugador.corazones).toEqual([false, false, false]);
    expect(j.hudJugador.eliminado).toBe(true);

    // Durante Death01 sigue bloqueado y sin daños repetidos.
    const posicionFinal = { ...j.control.posicion };
    const consultasFinal = j.consultasRio;
    for (let i = 0; i < 20; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.control.posicion).toEqual(posicionFinal);
    expect(j.vidaJugador).toBe(0);
    expect(j.consultasRio).toBe(consultasFinal);

    // Al terminar Death01 queda eliminado, sin reubicar ni reaparecer.
    j.intencion.avanzar = 0;
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('eliminado');
    expect(j.ciclo.bloqueado).toBe(true);
    expect(j.ciclo.puedeRecibirDano).toBe(false);
    expect(j.control.posicion).toEqual(posicionFinal);
    expect(j.control.reubicaciones).toHaveLength(2); // solo las 2 reapariciones
    expect(j.personaje.contarClip('Death01')).toBe(3);

    // Ya eliminado: no se mueve, no recibe daño, no reaparece ni anima.
    const clipsEliminado = j.personaje.clips.length;
    for (let i = 0; i < 20; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.ciclo.estado).toBe('eliminado');
    expect(j.control.posicion).toEqual(posicionFinal);
    expect(j.control.reubicaciones).toHaveLength(2);
    expect(j.personaje.clips.length).toBe(clipsEliminado);
    expect(j.vidaJugador).toBe(0);
  });

  it('con dos peligros en el mismo paso inicia una sola muerte y, si es la última vida, queda eliminado', () => {
    const j = crearJugador();

    // Primera vida: cae al río, muere y reaparece (queda con 2 vidas).
    j.control.posicion = { ...DENTRO_RIO };
    j.paso();
    expect(j.vidaJugador).toBe(2);
    j.intencion.avanzar = 0;
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('activo');
    expect(j.control.reubicaciones).toHaveLength(1);

    // Dos peligros simultáneos en el mismo paso: 2 → 1 → 0 vidas.
    j.control.posicion = { ...DENTRO_RIO };
    const resultado = j.paso({
      sucesosExtra: [
        { tipo: 'peligro', participante: ID_JUGADOR, peligro: 'tsunami' },
      ],
    });
    expect(
      resultado.efectos.filter((efecto) => efecto.tipo === 'perderVida'),
    ).toHaveLength(2);
    expect(resultado.efectos).toContainEqual({
      tipo: 'eliminar',
      participante: ID_JUGADOR,
    });
    expect(j.vidaJugador).toBe(0);
    expect(j.eliminadoJugador).toBe(true);
    // Una única Death01 pese a los dos efectos `perderVida`.
    expect(j.ciclo.estado).toBe('muriendo');
    expect(j.personaje.contarClip('Death01')).toBe(2);

    // Al terminar Death01 queda eliminado, sin reaparecer.
    j.personaje.terminarClip('Death01');
    j.paso();
    expect(j.ciclo.estado).toBe('eliminado');
    expect(j.control.posicion).toEqual(DENTRO_RIO);
    expect(j.control.reubicaciones).toHaveLength(1);
    expect(j.personaje.contarClip('Death01')).toBe(2);
  });

  it('respeta la protección del salvavidas: no hay perderVida ni Death01', () => {
    let estadoInicial = crearPartida({
      participantes: [{ id: ID_JUGADOR, tipo: 'humano' }],
    });
    estadoInicial = actualizarPartida(estadoInicial, [
      { tipo: 'adquirido', participante: ID_JUGADOR, objeto: 'salvavidas' },
    ]).estado;
    const j = crearJugador(estadoInicial);

    j.control.posicion = { ...DENTRO_RIO };
    const resultado = j.paso({ avanzar: 1 });

    expect(resultado.efectos).toContainEqual({
      tipo: 'protegido',
      participante: ID_JUGADOR,
      por: 'salvavidas',
      peligro: 'rio',
    });
    expect(
      resultado.efectos.some(
        (efecto) => efecto.tipo === 'perderVida' || efecto.tipo === 'eliminar',
      ),
    ).toBe(false);
    expect(j.vidaJugador).toBe(CONFIG.reglas.vidasIniciales);
    expect(j.ciclo.estado).toBe('activo');
    expect(j.ciclo.bloqueado).toBe(false);
    expect(j.ciclo.puedeRecibirDano).toBe(true);
    expect(j.personaje.contarClip('Death01')).toBe(0);
    expect(j.hudJugador.corazones).toEqual([true, true, true]);

    // El salvavidas protege sin bloquear: el jugador sigue caminando.
    const zAntes = j.control.posicion.z;
    for (let i = 0; i < 15; i++) {
      j.paso({ avanzar: 1 });
    }
    expect(j.control.posicion.z).toBeGreaterThan(zAntes);
    expect(j.ciclo.estado).toBe('activo');
    expect(j.personaje.contarClip('Death01')).toBe(0);
    expect(j.vidaJugador).toBe(CONFIG.reglas.vidasIniciales);
  });
});
