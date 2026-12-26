import * as RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { crearControladorPersonaje } from './control';

/*
 * Pruebas del controlador físico de personajes con la barrera invisible
 * de la zona jugable (Rapier real, suelo plano sintético):
 *
 * - un personaje que camina hacia la barrera se detiene justo en el
 *   borde y no puede atravesarla aunque siga pidiendo avanzar;
 * - el movimiento oblicuo contra la barrera desliza a lo largo de ella
 *   sin penetrarla;
 * - desde la barrera se puede volver atrás, y la gravedad/estado de
 *   suelo siguen funcionando con normalidad;
 * - sin predicado (opción ausente) el controlador no recorta nada.
 */

const PASO = CONFIG.bucle.paso;

beforeAll(async () => {
  await RAPIER.init();
});

function crearMundoPlano(): RAPIER.World {
  const mundo = new RAPIER.World({ x: 0, y: CONFIG.fisica.gravedad, z: 0 });
  const suelo = mundo.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
  );
  mundo.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100), suelo);
  return mundo;
}

describe('crearControladorPersonaje: barrera invisible de zona jugable', () => {
  it('frena el avance en el borde, permite retroceder y conserva el apoyo en el suelo', () => {
    const mundo = crearMundoPlano();
    const control = crearControladorPersonaje(
      mundo,
      { x: 0, y: 0, z: 0 },
      { esZonaJugable: (x) => x <= 2 },
    );
    mundo.timestep = PASO;
    mundo.step();

    for (let i = 0; i < 120; i++) {
      control.desplazar({ x: 0.1, y: 0, z: 0 }, PASO);
      mundo.step();
    }

    expect(control.posicion.x).toBeLessThanOrEqual(2 + 1e-6);
    expect(control.posicion.x).toBeGreaterThan(1.9);
    expect(control.enSuelo).toBe(true);
    expect(Math.abs(control.posicion.y)).toBeLessThan(0.02);

    // Desde el borde se puede volver hacia el interior de la zona.
    for (let i = 0; i < 20; i++) {
      control.desplazar({ x: -0.1, y: 0, z: 0 }, PASO);
      mundo.step();
    }
    expect(control.posicion.x).toBeLessThan(1.8);
    expect(control.posicion.x).toBeGreaterThanOrEqual(-1e-6);
  });

  it('desliza a lo largo de la barrera en un avance oblicuo sin atravesarla', () => {
    const mundo = crearMundoPlano();
    const control = crearControladorPersonaje(
      mundo,
      { x: 1.8, y: 0, z: 0 },
      { esZonaJugable: (x) => x <= 2 },
    );
    mundo.timestep = PASO;
    mundo.step();

    for (let i = 0; i < 60; i++) {
      control.desplazar({ x: 0.1, y: 0, z: 0.1 }, PASO);
      mundo.step();
    }

    expect(control.posicion.x).toBeLessThanOrEqual(2 + 1e-6);
    expect(control.posicion.x).toBeGreaterThan(1.9);
    // El componente tangencial sí avanza: no se queda clavado en el borde.
    expect(control.posicion.z).toBeGreaterThan(4);
  });

  it('sin predicado de zona jugable no recorta el desplazamiento', () => {
    const mundo = crearMundoPlano();
    const control = crearControladorPersonaje(mundo, { x: 0, y: 0, z: 0 });
    mundo.timestep = PASO;
    mundo.step();

    for (let i = 0; i < 20; i++) {
      control.desplazar({ x: 0.1, y: 0, z: 0 }, PASO);
      mundo.step();
    }
    expect(control.posicion.x).toBeGreaterThan(1.9);
  });
});
