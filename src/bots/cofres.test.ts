import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { Cofre } from '../objetos/cofre';
import { actualizarPartida, crearPartida } from '../reglas/partida';
import type { EstadoPartida } from '../reglas/partida';
import { crearVistaHud } from '../ui/hud';
import { crearVistaInventarioPrivado } from '../ui/inventarioPrivado';
import { CerebroBot } from './cerebro';

/*
 * Integración pura bot + cofre + reglas (sin Three.js ni Rapier):
 *
 * - el cerebro detecta el cofre a menos de 5 m y se acerca;
 * - el primer contacto nuevo abre el cofre y el bot sigue dentro sin
 *   recogerlo (permanecer dentro no cuenta);
 * - el cerebro se retira más allá del radio de contacto y vuelve a entrar;
 * - el segundo contacto nuevo recoge el contenido para el bot;
 * - el objeto acaba en el inventario del bot en las reglas, el HUD
 *   público no lo revela y el inventario privado del jugador local no
 *   muestra objetos ajenos.
 */

const PASO = CONFIG.bucle.paso;
const JUGADOR = 'jugador';
const BOT = 'cpu-1';

function normalizar(angulo: number): number {
  return Math.atan2(Math.sin(angulo), Math.cos(angulo));
}

function crearEstado(): EstadoPartida {
  return crearPartida({
    participantes: [
      { id: JUGADOR, tipo: 'humano' },
      { id: BOT, tipo: 'cpu' },
      { id: 'cpu-2', tipo: 'cpu' },
    ],
  });
}

describe('Bot y cofres: apertura, retirada y recogida con inventario privado', () => {
  it('abre el cofre, sale, vuelve a entrar y guarda el objeto en el inventario del bot', () => {
    const radio = CONFIG.cofres.radioContacto;
    const cofre = new Cofre({
      contenido: 'salvavidas',
      limites: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 },
      esUbicacionValida: () => true,
      aleatorio: () => 0.5,
    });
    expect(cofre.ubicacion).toEqual({ x: 5, z: 5 });
    expect(cofre.estado).toBe('cerrado');

    // Bot a 3 m del cofre, mirando hacia él (−X): dentro de los 5 m de
    // detección pero fuera del radio de contacto.
    const cerebro = new CerebroBot({
      aleatorio: () => 0.75, // rumbo inicial −π/2 (−X)
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });
    let x = 8;
    let z = 5;
    let orientacion = -Math.PI / 2;
    expect(Math.hypot(x - cofre.ubicacion.x, z - cofre.ubicacion.z)).toBe(3);

    let estado = crearEstado();
    const secuencia: string[] = [];
    let abierto = false;
    let distanciaMaximaTrasAbrir = 0;
    let pasosDentroSinRecoger = 0;

    for (let i = 0; i < 900 && cofre.estado !== 'recogido'; i++) {
      const disponibles = cofre.disponible
        ? [{ id: cofre.contenido, x: cofre.ubicacion.x, z: cofre.ubicacion.z }]
        : [];
      cerebro.actualizar(PASO, x, z, orientacion, disponibles);

      // Cinemática sencilla con la misma convención que el movimiento real.
      orientacion = normalizar(
        orientacion - cerebro.girar * CONFIG.movimiento.velocidadGiro * PASO,
      );
      const avance =
        cerebro.avanzar * CONFIG.movimiento.velocidadMarcha * PASO;
      x += Math.sin(orientacion) * avance;
      z += Math.cos(orientacion) * avance;

      const distancia = Math.hypot(x - cofre.ubicacion.x, z - cofre.ubicacion.z);
      const resultado = cofre.actualizarContactos([{ id: BOT, x, z }]);
      if (resultado === null) {
        if (abierto && cofre.estado === 'abierto' && distancia <= radio) {
          pasosDentroSinRecoger++;
        }
        if (abierto && cofre.estado === 'abierto') {
          distanciaMaximaTrasAbrir = Math.max(distanciaMaximaTrasAbrir, distancia);
        }
        continue;
      }

      if (resultado.tipo === 'abierto') {
        secuencia.push('abierto');
        abierto = true;
        expect(resultado.participante).toBe(BOT);
        expect(resultado.contenido).toBe('salvavidas');
        continue;
      }

      secuencia.push('recogido');
      expect(resultado.participante).toBe(BOT);
      expect(resultado.objeto).toBe('salvavidas');
      estado = actualizarPartida(estado, [
        {
          tipo: 'adquirido',
          participante: resultado.participante,
          objeto: resultado.objeto,
        },
      ]).estado;
    }

    // Respetó la mecánica: abrir, permanecer dentro sin recoger, salir
    // más allá del radio y volver a entrar para recoger.
    expect(secuencia).toEqual(['abierto', 'recogido']);
    expect(pasosDentroSinRecoger).toBeGreaterThan(0);
    expect(distanciaMaximaTrasAbrir).toBeGreaterThan(radio);
    expect(cofre.estado).toBe('recogido');
    expect(cofre.portador).toBe(BOT);

    // El objeto queda en las reglas solo para el bot.
    const botEstado = estado.participantes.find((p) => p.id === BOT);
    const jugadorEstado = estado.participantes.find((p) => p.id === JUGADOR);
    const otroBot = estado.participantes.find((p) => p.id === 'cpu-2');
    expect(botEstado?.protectores).toEqual(['salvavidas']);
    expect(jugadorEstado?.protectores).toEqual([]);
    expect(otroBot?.protectores).toEqual([]);

    // El HUD público no revela inventarios ni protectores ajenos.
    const hud = crearVistaHud(estado, {
      idJugador: JUGADOR,
      nombres: { [JUGADOR]: 'Leñador', [BOT]: 'Boy Scout' },
    });
    expect(JSON.stringify(hud)).not.toContain('salvavidas');
    for (const participante of hud.participantes) {
      expect(Object.prototype.hasOwnProperty.call(participante, 'protectores')).toBe(false);
    }

    // El inventario privado local del jugador no muestra el objeto del bot.
    const inventarioJugador = crearVistaInventarioPrivado(estado, {
      idJugador: JUGADOR,
      nombres: { [JUGADOR]: 'Leñador' },
    });
    expect(inventarioJugador.objetos).toEqual([]);
    expect(inventarioJugador.vacio).toBe(true);
  });

  it('no persigue un cofre que está a 5 m o más y vuelve a explorar si desaparece', () => {
    const cerebro = new CerebroBot({
      aleatorio: () => 0.25,
      esTransitable: () => true,
      intervaloCambioRumbo: 1000,
      tiempoReaccionBloqueo: 1000,
    });

    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, [{ id: 'lejos', x: 5, z: 0 }]);
    expect(cerebro.objetivoCofre).toBeNull();

    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, [{ id: 'cerca', x: 4, z: 0 }]);
    expect(cerebro.objetivoCofre?.id).toBe('cerca');
    expect(cerebro.faseCofreActual).toBe('acercarse');

    // Otro participante lo recoge: el cofre sale de la lista disponible.
    cerebro.actualizar(PASO, 0, 0, Math.PI / 2, []);
    expect(cerebro.objetivoCofre).toBeNull();
    expect(cerebro.faseCofreActual).toBe('ninguna');
  });
});
