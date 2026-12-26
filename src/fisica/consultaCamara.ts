import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';
import type { ConsultaObstaculoCamara } from '../nucleo/camara';

/*
 * Consulta de obstáculos para la cámara en tercera persona (paso 8).
 *
 * Traduce la consulta genérica de `CamaraTerceraPersona` a un raycast del
 * mundo Rapier ya creado en `src/fisica/mundo.ts`:
 *
 * - El rayo sale del foco (la altura a la que mira la cámara) hacia la
 *   posición deseada de la cámara y se detiene en el primer colisionador.
 * - Solo considera los colisionadores del grupo `escenario`: terreno,
 *   troncos en pie, rocas obstáculo, piezas activas del puente y árboles
 *   caíbles activos. Así se excluyen las cápsulas de los personajes
 *   (jugador y bots, grupo `personaje`): la cámara no choca consigo misma
 *   ni con otros personajes.
 * - Las piezas retirables cuentan mientras su cuerpo siga en el mundo;
 *   al desactivarlas (terremoto) dejan de bloquear el rayo.
 * - `solid = true`: si el origen quedara dentro de un colisionador, el
 *   impacto es 0 y la cámara se acerca hasta el mínimo en vez de salir al
 *   otro lado de la geometría.
 *
 * Rapier solo refresca su índice de consultas al dar un paso
 * (`mundo.step()`); main.ts ya da un paso antes de crear la cámara y en
 * cada paso fijo.
 */

/** Grupos de interacción de la consulta: membresía y filtro solo escenario. */
function gruposEscenario(): number {
  const { escenario } = CONFIG.jugador.grupos;
  return (escenario << 16) | escenario;
}

/** Ajustes opcionales de `crearConsultaObstaculoCamara`. */
export interface OpcionesConsultaCamara {
  /**
   * Grupos de interacción del rayo (por defecto, solo el escenario;
   * ver `gruposEscenario`). Se expone para pruebas o filtros futuros.
   */
  readonly grupos?: number;
}

/**
 * Crea la consulta de obstáculos de cámara sobre un mundo Rapier.
 *
 * @param mundo Mundo físico ya creado con `crearMundoFisico` y con al
 *   menos un `step()` ejecutado para refrescar el índice de consultas.
 * @param opciones Ajustes opcionales (grupos de interacción).
 * @returns Consulta lista para inyectar en `CamaraTerceraPersona`.
 */
export function crearConsultaObstaculoCamara(
  mundo: RAPIER.World,
  opciones: OpcionesConsultaCamara = {},
): ConsultaObstaculoCamara {
  const grupos = opciones.grupos ?? gruposEscenario();

  return (origen, direccion, distanciaMaxima) => {
    if (!(distanciaMaxima > 0)) {
      return null;
    }
    // Se normaliza la dirección para que el tiempo de impacto de Rapier
    // coincida con la distancia en metros, sea cual sea la entrada.
    const longitud = Math.hypot(direccion.x, direccion.y, direccion.z);
    if (!(longitud > 1e-12)) {
      return null;
    }
    const rayo = new RAPIER.Ray(
      { x: origen.x, y: origen.y, z: origen.z },
      {
        x: direccion.x / longitud,
        y: direccion.y / longitud,
        z: direccion.z / longitud,
      },
    );
    const impacto = mundo.castRay(rayo, distanciaMaxima, true, undefined, grupos);
    if (impacto === null) {
      return null;
    }
    // Dirección unitaria: timeOfImpact es directamente la distancia (m).
    return impacto.timeOfImpact;
  };
}
