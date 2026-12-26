import { CONFIG } from '../config';
import type { Escenario } from '../mundo/escenario';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';
import type {
  OpcionesValidadorUbicacion,
  ValidadorUbicacionSalvavidas,
} from './ubicacionSalvavidas';

/*
 * Validación geométrica de ubicaciones para las botas de Epic Survival.
 *
 * Reutiliza el validador del salvavidas (terreno transitable, fuera del
 * río y del mar, fuera de la cubierta del puente y con holgura frente a
 * obstáculos colisionables) aplicando los márgenes configurados para
 * las botas (`CONFIG.objetos.botas`).
 */

/** Resultado del validador geométrico de ubicaciones de las botas. */
export type ValidadorUbicacionBotas = ValidadorUbicacionSalvavidas;

/** Ajustes opcionales del validador; los ausentes salen de CONFIG.objetos.botas. */
export type OpcionesValidadorUbicacionBotas = OpcionesValidadorUbicacion;

/**
 * Crea el validador de ubicaciones de las botas para un escenario.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @param opciones Consultas reutilizables y márgenes opcionales.
 * @returns Límites, predicado de validez y altura del terreno.
 */
export function crearValidadorUbicacionBotas(
  escenario: Escenario,
  opciones: OpcionesValidadorUbicacionBotas = {},
): ValidadorUbicacionBotas {
  return crearValidadorUbicacionSalvavidas(escenario, {
    ...(opciones.transitable !== undefined ? { transitable: opciones.transitable } : {}),
    ...(opciones.alturaRio !== undefined ? { alturaRio: opciones.alturaRio } : {}),
    ...(opciones.suelo !== undefined ? { suelo: opciones.suelo } : {}),
    margenObstaculo: opciones.margenObstaculo ?? CONFIG.objetos.botas.margenObstaculo,
    margenOrilla: opciones.margenOrilla ?? CONFIG.objetos.botas.margenOrilla,
  });
}
