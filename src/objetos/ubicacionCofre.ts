import { CONFIG } from '../config';
import type { Escenario } from '../mundo/escenario';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';
import type {
  OpcionesValidadorUbicacion,
  ValidadorUbicacionSalvavidas,
} from './ubicacionSalvavidas';

/*
 * Validación geométrica de ubicaciones para los cofres de Epic Survival.
 *
 * Reutiliza el validador del salvavidas (terreno transitable, fuera del
 * río y del mar, fuera de la cubierta del puente y con holgura frente a
 * obstáculos colisionables) aplicando los márgenes configurados para los
 * cofres (`CONFIG.cofres`). Todos los cofres comparten el mismo criterio:
 * su contenido queda oculto hasta el primer contacto, pero la ubicación
 * debe ser accesible y pisable.
 */

/** Resultado del validador geométrico de ubicaciones de los cofres. */
export type ValidadorUbicacionCofre = ValidadorUbicacionSalvavidas;

/** Ajustes opcionales del validador; los ausentes salen de CONFIG.cofres. */
export type OpcionesValidadorUbicacionCofre = OpcionesValidadorUbicacion;

/**
 * Crea el validador de ubicaciones de cofres para un escenario.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @param opciones Consultas reutilizables y márgenes opcionales.
 * @returns Límites, predicado de validez y altura del terreno.
 */
export function crearValidadorUbicacionCofre(
  escenario: Escenario,
  opciones: OpcionesValidadorUbicacionCofre = {},
): ValidadorUbicacionCofre {
  return crearValidadorUbicacionSalvavidas(escenario, {
    ...(opciones.transitable !== undefined ? { transitable: opciones.transitable } : {}),
    ...(opciones.alturaRio !== undefined ? { alturaRio: opciones.alturaRio } : {}),
    ...(opciones.suelo !== undefined ? { suelo: opciones.suelo } : {}),
    margenObstaculo: opciones.margenObstaculo ?? CONFIG.cofres.margenObstaculo,
    margenOrilla: opciones.margenOrilla ?? CONFIG.cofres.margenOrilla,
  });
}
