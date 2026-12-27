import * as RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import type { Coordenadas } from '../jugador/control';
import type { ConfiguracionPersonaje } from '../personajes/configuraciones';

/*
 * Pruebas de integración del adaptador Bot (con Personaje simulado y
 * Rapier real para la cápsula):
 *
 * - el bot usa el mismo CicloVida que el jugador: iniciarMuerte frena y
 *   reproduce Death01;
 * - mientras dura Death01 el cerebro y el movimiento no avanzan (no se
 *   mueve ni cambia de animación) y las muertes duplicadas se ignoran;
 * - solo el fin de Death01 provoca la reaparición en su aparición, una
 *   sola vez, y después el bot vuelve a moverse;
 * - con la última vida Death01 se reproduce igualmente y el bot queda
 *   eliminado sin reaparecer.
 */

const PASO = CONFIG.bucle.paso;

const registro = vi.hoisted(() => {
  interface ObjetoFalso {
    position: {
      x: number;
      y: number;
      z: number;
      set(x: number, y: number, z: number): void;
    };
    rotation: { y: number };
  }

  class PersonajeFalso {
    static creados: PersonajeFalso[] = [];
    readonly objeto: ObjetoFalso;
    readonly clips: string[] = [];
    private readonly oyentes: Array<(clip: string) => void> = [];

    constructor() {
      const posicion: ObjetoFalso['position'] = {
        x: 0,
        y: 0,
        z: 0,
        set(x, y, z) {
          posicion.x = x;
          posicion.y = y;
          posicion.z = z;
        },
      };
      this.objeto = { position: posicion, rotation: { y: 0 } };
    }

    static async crear(): Promise<PersonajeFalso> {
      const personaje = new PersonajeFalso();
      PersonajeFalso.creados.push(personaje);
      return personaje;
    }

    reproducir(clip: string): void {
      this.clips.push(clip);
    }

    actualizar(): void {}

    alTerminarClip(oyente: (clip: string) => void): () => void {
      this.oyentes.push(oyente);
      return () => {
        const indice = this.oyentes.indexOf(oyente);
        if (indice !== -1) {
          this.oyentes.splice(indice, 1);
        }
      };
    }

    /** Simula el evento `finished` del AnimationMixer. */
    terminarClip(clip: string): void {
      for (const oyente of [...this.oyentes]) {
        oyente(clip);
      }
    }

    contar(clip: string): number {
      return this.clips.filter((nombre) => nombre === clip).length;
    }
  }

  return { PersonajeFalso };
});

vi.mock('../personajes/personaje', () => ({ Personaje: registro.PersonajeFalso }));

import { Bot } from './bot';

beforeAll(async () => {
  await RAPIER.init();
});

function crearMundoConSuelo(): { mundo: RAPIER.World; suelo: RAPIER.RigidBody } {
  const mundo = new RAPIER.World({ x: 0, y: CONFIG.fisica.gravedad, z: 0 });
  const suelo = mundo.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
  );
  mundo.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100), suelo);
  mundo.step();
  return { mundo, suelo };
}

async function crearBot(
  aparicion: Coordenadas = { x: 0, y: 0, z: 0 },
  esZonaJugable?: (x: number, z: number) => boolean,
) {
  const { mundo, suelo } = crearMundoConSuelo();
  const indice = registro.PersonajeFalso.creados.length;
  const bot = await Bot.crear({
    id: `cpu-${indice}`,
    configuracion: {} as unknown as ConfiguracionPersonaje,
    mundo,
    aparicion,
    semilla: 1234 + indice,
    esTransitable: () => true,
    ...(esZonaJugable === undefined ? {} : { esZonaJugable }),
  });
  const personaje = registro.PersonajeFalso.creados.at(-1);
  if (personaje === undefined) {
    throw new Error('No se creó el personaje falso del bot.');
  }
  return { bot, personaje, mundo, suelo };
}

function cuerposNoSuelo(mundo: RAPIER.World, suelo: RAPIER.RigidBody): RAPIER.RigidBody[] {
  const cuerpos: RAPIER.RigidBody[] = [];
  mundo.forEachRigidBody((cuerpo) => {
    if (cuerpo.handle !== suelo.handle) {
      cuerpos.push(cuerpo);
    }
  });
  return cuerpos;
}

describe('Bot: mismo ciclo de daño, muerte y reaparición que el jugador', () => {
  it('reproduce Death01, bloquea movimiento y daños, y reaparece una sola vez', async () => {
    const { bot, personaje, mundo } = await crearBot();

    // Con control activo explora y se desplaza desde su aparición.
    for (let i = 0; i < 20; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(Math.hypot(bot.posicion.x, bot.posicion.z)).toBeGreaterThan(0.05);

    // Pierde una vida (no es la última).
    expect(bot.iniciarMuerte(false)).toBe(true);
    expect(bot.estadoVida).toBe('muriendo');
    expect(bot.bloqueado).toBe(true);
    expect(bot.puedeRecibirDano).toBe(false);
    expect(personaje.contar('Death01')).toBe(1);

    // Muertes duplicadas durante Death01 se ignoran.
    expect(bot.iniciarMuerte(false)).toBe(false);
    expect(bot.iniciarMuerte(true)).toBe(false);
    expect(personaje.contar('Death01')).toBe(1);

    // Bloqueado: no se desplaza ni cambia de animación aunque el
    // cerebro siga teniendo intención de avanzar.
    const posicionBloqueada = { ...bot.posicion };
    const clipsAntes = personaje.clips.length;
    for (let i = 0; i < 30; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.posicion.x).toBeCloseTo(posicionBloqueada.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionBloqueada.z, 8);
    expect(personaje.clips.length).toBe(clipsAntes);
    expect(bot.estadoVida).toBe('muriendo');

    // Un clip distinto de Death01 no dispara la reaparición.
    personaje.terminarClip('Idle_Loop');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('muriendo');
    expect(bot.posicion.x).toBeCloseTo(posicionBloqueada.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionBloqueada.z, 8);

    // Fin de Death01: reaparece en su aparición (0, 0, 0) y recupera el
    // control en los pasos siguientes.
    personaje.terminarClip('Death01');
    expect(bot.estadoVida).toBe('muriendo');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('activo');
    expect(bot.bloqueado).toBe(false);
    expect(bot.puedeRecibirDano).toBe(true);
    expect(bot.posicion.x).toBeCloseTo(0, 6);
    expect(bot.posicion.z).toBeCloseTo(0, 6);
    expect(bot.objeto.position.x).toBeCloseTo(0, 6);
    expect(bot.objeto.position.z).toBeCloseTo(0, 6);

    // Vuelve a moverse y no se repite la reaparición ni Death01.
    for (let i = 0; i < 20; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(Math.hypot(bot.posicion.x, bot.posicion.z)).toBeGreaterThan(0.05);
    expect(bot.estadoVida).toBe('activo');
    expect(personaje.contar('Death01')).toBe(1);
  });

  it('muere lejos de su aparición y reaparece exactamente en sus coordenadas iniciales', async () => {
    const aparicion = { x: -3, y: 0, z: 2 };
    const { bot, personaje, mundo, suelo } = await crearBot(aparicion);

    // El bot se aleja bastante de su aparición antes de morir.
    for (let i = 0; i < 120; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    const posicionMuerte = { ...bot.posicion };
    expect(
      Math.hypot(posicionMuerte.x - aparicion.x, posicionMuerte.z - aparicion.z),
    ).toBeGreaterThan(0.5);

    // Pierde una vida no definitiva: Death01 y bloqueo.
    expect(bot.iniciarMuerte(false)).toBe(true);
    expect(bot.estadoVida).toBe('muriendo');
    expect(bot.bloqueado).toBe(true);
    expect(personaje.contar('Death01')).toBe(1);

    // Durante Death01 permanece en el lugar donde murió.
    for (let i = 0; i < 20; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.posicion.x).toBeCloseTo(posicionMuerte.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionMuerte.z, 8);

    // Fin de Death01: reaparece exactamente en su aparición, con el
    // estado vertical reiniciado y sin inercia.
    personaje.terminarClip('Death01');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('activo');
    expect(bot.bloqueado).toBe(false);
    expect(bot.puedeRecibirDano).toBe(true);
    expect(bot.posicion).toEqual(aparicion);
    expect(bot.objeto.position.x).toBe(aparicion.x);
    expect(bot.objeto.position.y).toBe(aparicion.y);
    expect(bot.objeto.position.z).toBe(aparicion.z);
    expect(bot.enSuelo).toBe(false);
    expect(bot.estadoVertical).toBe('en_aire');

    // La cápsula física también está en la posición inicial, sincronizada
    // con el modelo.
    const cuerpos = cuerposNoSuelo(mundo, suelo);
    expect(cuerpos).toHaveLength(1);
    const centro = cuerpos[0]?.translation();
    expect(centro?.x).toBeCloseTo(aparicion.x, 6);
    expect(centro?.y).toBeCloseTo(aparicion.y + CONFIG.jugador.alto / 2, 6);
    expect(centro?.z).toBeCloseTo(aparicion.z, 6);

    // En el paso siguiente vuelve a apoyarse en la aparición (no sigue
    // cayendo con estado heredado) y el ciclo no se repite.
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.enSuelo).toBe(true);
    expect(bot.estadoVertical).toBe('apoyado');
    expect(Math.abs(bot.posicion.y - aparicion.y)).toBeLessThan(0.02);
    expect(personaje.contar('Death01')).toBe(1);
  });

  it('con la última vida reproduce Death01 y queda eliminado sin reaparecer', async () => {
    const { bot, personaje, mundo } = await crearBot();

    for (let i = 0; i < 20; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    const posicionAntes = { ...bot.posicion };
    expect(Math.hypot(posicionAntes.x, posicionAntes.z)).toBeGreaterThan(0.05);

    // Última vida: Death01 se reproduce igualmente.
    expect(bot.iniciarMuerte(true)).toBe(true);
    expect(bot.estadoVida).toBe('muriendo');
    expect(personaje.contar('Death01')).toBe(1);

    // Bloqueado mientras dura la animación.
    for (let i = 0; i < 15; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.posicion.x).toBeCloseTo(posicionAntes.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionAntes.z, 8);

    // Al terminar Death01 queda eliminado en el lugar, sin volver a la
    // aparición.
    personaje.terminarClip('Death01');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('eliminado');
    expect(bot.bloqueado).toBe(true);
    expect(bot.puedeRecibirDano).toBe(false);
    expect(bot.posicion.x).toBeCloseTo(posicionAntes.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionAntes.z, 8);
    expect(Math.hypot(bot.posicion.x, bot.posicion.z)).toBeGreaterThan(0.05);

    // Eliminado: no admite nuevas muertes, no se mueve ni anima.
    expect(bot.iniciarMuerte(false)).toBe(false);
    expect(personaje.contar('Death01')).toBe(1);
    const clipsEliminado = personaje.clips.length;
    for (let i = 0; i < 30; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.estadoVida).toBe('eliminado');
    expect(bot.posicion.x).toBeCloseTo(posicionAntes.x, 8);
    expect(bot.posicion.z).toBeCloseTo(posicionAntes.z, 8);
    expect(personaje.clips.length).toBe(clipsEliminado);
    expect(personaje.contar('Death01')).toBe(1);
  });
});

describe('Bot: límite invisible de la zona jugable', () => {
  it('respeta la barrera aunque su cerebro pida avanzar hacia fuera', async () => {
    const radio = 0.15;
    const { bot, mundo } = await crearBot({ x: 0, y: 0, z: 0 }, (x, z) =>
      Math.hypot(x, z) <= radio,
    );

    // Con el cerebro tratando toda la superficie como transitable, sin la
    // barrera recorrería varios metros en estos pasos; con ella no puede
    // salir de la zona jugable.
    for (let i = 0; i < 180; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }

    const distancia = Math.hypot(bot.posicion.x, bot.posicion.z);
    expect(distancia).toBeLessThanOrEqual(radio + 1e-6);
    expect(distancia).toBeGreaterThan(radio * 0.5);
  });
});

describe('Bot: esprint y efecto de las botas de velocidad', () => {
  it('esprinta automáticamente al avanzar con espera de 5 s sin botas y duración de 1,5 s', async () => {
    const { bot, mundo } = await crearBot();

    // Primer paso: el cerebro avanza y el esprint se activa solo.
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.sprintActivo).toBe(true);
    expect(bot.sprintRestante).toBeCloseTo(1.5);
    expect(bot.esperaRestante).toBeCloseTo(5);
    expect(bot.esperaSprint).toBe(CONFIG.entrada.esperaSprint);
    expect(bot.sprintDisponible).toBe(false);

    // A los 1,5 s termina el esprint pero sigue la espera de 5 s.
    for (let i = 0; i < 91; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.sprintActivo).toBe(false);
    expect(bot.esperaRestante).toBeGreaterThan(3);

    // A los 5 s desde la activación vuelve a estar disponible y, como
    // sigue avanzando, se reactiva con la misma duración y espera.
    let reactivado = false;
    for (let i = 0; i < 250 && !reactivado; i++) {
      bot.actualizar(PASO);
      mundo.step();
      reactivado = bot.sprintActivo;
    }
    expect(reactivado).toBe(true);
    expect(bot.sprintRestante).toBeGreaterThan(1.4);
    expect(bot.esperaRestante).toBeGreaterThan(4.9);
  });

  it('con botas reduce su espera a 3 s sin cambiar la duración de 1,5 s', async () => {
    const { bot, mundo } = await crearBot();

    // Adquiere las botas: la espera configurada pasa a 3 s.
    bot.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
    expect(bot.esperaSprint).toBe(3);

    // Primera activación: duración 1,5 s y espera 3 s.
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.sprintActivo).toBe(true);
    expect(bot.sprintRestante).toBeCloseTo(1.5);
    expect(bot.esperaRestante).toBeCloseTo(3);

    // A los 1,5 s termina el esprint; antes de 3 s aún no se reactiva.
    for (let i = 0; i < 91; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.sprintActivo).toBe(false);
    expect(bot.esperaRestante).toBeGreaterThan(1.4);
    for (let i = 0; i < 60; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.sprintActivo).toBe(false);

    // Al cumplirse los 3 s se reactiva (antes que con la espera de 5 s).
    let pasosHastaReactivar = 0;
    while (!bot.sprintActivo && pasosHastaReactivar < 60) {
      bot.actualizar(PASO);
      mundo.step();
      pasosHastaReactivar++;
    }
    expect(bot.sprintActivo).toBe(true);
    expect(pasosHastaReactivar).toBeLessThanOrEqual(35);
    expect(bot.esperaRestante).toBeGreaterThan(2.9);
  });

  it('reiniciarEsprint deja el temporizador como al inicio de una partida', async () => {
    const { bot, mundo } = await crearBot();
    bot.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.sprintActivo).toBe(true);

    bot.reiniciarEsprint();
    expect(bot.sprintActivo).toBe(false);
    expect(bot.esperaRestante).toBe(0);
    expect(bot.sprintDisponible).toBe(true);
    // La espera configurada no cambia con el reinicio.
    expect(bot.esperaSprint).toBe(3);
  });
});

describe('Bot: persecución de un cofre disponible', () => {
  it('se acerca al cofre recibido en actualizar y reduce la distancia', async () => {
    const { bot, mundo } = await crearBot({ x: 0, y: 0, z: 0 });
    const cofre = { id: 'casco', x: 3, z: 0 };
    const distanciaInicial = Math.hypot(
      bot.posicion.x - cofre.x,
      bot.posicion.z - cofre.z,
    );
    expect(distanciaInicial).toBeCloseTo(3, 6);

    let distanciaMinima = distanciaInicial;
    for (let i = 0; i < 120; i++) {
      bot.actualizar(PASO, [cofre]);
      mundo.step();
      distanciaMinima = Math.min(
        distanciaMinima,
        Math.hypot(bot.posicion.x - cofre.x, bot.posicion.z - cofre.z),
      );
    }

    // Llega al radio de contacto (abre el cofre) y después se retira.
    expect(distanciaMinima).toBeLessThan(distanciaInicial - 1);
    expect(distanciaMinima).toBeLessThanOrEqual(CONFIG.cofres.radioContacto + 0.1);
  });
});

describe('Bot: reinicio completo para una partida nueva', () => {
  it('reutiliza el bot y su única cápsula y vuelve al estado inicial sin restos de muerte ni esprint', async () => {
    const aparicion = { x: -2, y: 0, z: 1 };
    const { bot, personaje, mundo, suelo } = await crearBot(aparicion);
    bot.fijarEsperaSprint(CONFIG.reglas.esperaSprintConBotas);
    const orientacionInicial = bot.objeto.rotation.y;
    expect(cuerposNoSuelo(mundo, suelo)).toHaveLength(1);

    // Juega: se aleja de su aparición y activa el esprint automáticamente.
    for (let i = 0; i < 60; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(
      Math.hypot(bot.posicion.x - aparicion.x, bot.posicion.z - aparicion.z),
    ).toBeGreaterThan(0.1);
    expect(bot.sprintActivo).toBe(true);

    // Pierde la última vida y completa Death01: queda eliminado.
    expect(bot.iniciarMuerte(true)).toBe(true);
    personaje.terminarClip('Death01');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('eliminado');
    expect(personaje.contar('Death01')).toBe(1);
    const clipsAntes = personaje.clips.length;

    bot.reiniciar();

    expect(bot.estadoVida).toBe('activo');
    expect(bot.bloqueado).toBe(false);
    expect(bot.puedeRecibirDano).toBe(true);
    expect(bot.posicion.x).toBeCloseTo(aparicion.x, 6);
    expect(bot.posicion.y).toBeCloseTo(aparicion.y, 6);
    expect(bot.posicion.z).toBeCloseTo(aparicion.z, 6);
    expect(bot.objeto.position.x).toBeCloseTo(aparicion.x, 6);
    expect(bot.objeto.position.y).toBeCloseTo(aparicion.y, 6);
    expect(bot.objeto.position.z).toBeCloseTo(aparicion.z, 6);
    expect(bot.enSuelo).toBe(false);
    expect(bot.estadoVertical).toBe('en_aire');
    expect(bot.objeto.rotation.y).toBeCloseTo(orientacionInicial, 10);
    // El esprint vuelve al estado inicial y conserva la espera configurada
    // hasta que main.ts la sincronice con el estado de la partida nueva.
    expect(bot.sprintActivo).toBe(false);
    expect(bot.esperaRestante).toBe(0);
    expect(bot.sprintDisponible).toBe(true);
    expect(bot.esperaSprint).toBe(CONFIG.reglas.esperaSprintConBotas);
    // La animación vuelve a Idle_Loop y el reinicio no reproduce Death01.
    expect(personaje.clips).toHaveLength(clipsAntes + 1);
    expect(personaje.clips.at(-1)).toBe('Idle_Loop');
    expect(personaje.contar('Death01')).toBe(1);

    // La cápsula física reutilizada es la única y está en la aparición.
    const cuerpos = cuerposNoSuelo(mundo, suelo);
    expect(cuerpos).toHaveLength(1);
    const centro = cuerpos[0]?.translation();
    expect(centro?.x).toBeCloseTo(aparicion.x, 6);
    expect(centro?.y).toBeCloseTo(aparicion.y + CONFIG.jugador.alto / 2, 6);
    expect(centro?.z).toBeCloseTo(aparicion.z, 6);

    // Un aviso tardío de Death01 de la partida anterior se ignora: el bot
    // sigue activo, se apoya y vuelve a explorar.
    personaje.terminarClip('Death01');
    bot.actualizar(PASO);
    mundo.step();
    expect(bot.estadoVida).toBe('activo');
    expect(bot.estadoVertical).toBe('apoyado');
    for (let i = 0; i < 30; i++) {
      bot.actualizar(PASO);
      mundo.step();
    }
    expect(bot.estadoVida).toBe('activo');
    expect(
      Math.hypot(bot.posicion.x - aparicion.x, bot.posicion.z - aparicion.z),
    ).toBeGreaterThan(0.05);
    expect(personaje.contar('Death01')).toBe(1);
    expect(cuerposNoSuelo(mundo, suelo)).toHaveLength(1);
  });
});
