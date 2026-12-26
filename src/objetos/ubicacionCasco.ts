import { CONFIG } from '../config';
import type { Escenario } from '../mundo/escenario';
import { crearValidadorUbicacionSalvavidas } from './ubicacionSalvavidas';
import type {
  OpcionesValidadorUbicacion,
  ValidadorUbicacionSalvavidas,
} from './ubicacionSalvavidas';

/*
 * Validación geométrica de ubicaciones para el casco de Epic Survival.
 *
 * Reutiliza el validador del salvavidas (terreno transitable, fuera del
 * río y del mar, fuera de la cubierta del puente y con holgura frente a
 * obstáculos colisionables) aplicando los márgenes configurados para el
 * casco (`CONFIG.objetos.casco`).
 */

/** Resultado del validador geométrico de ubicaciones del casco. */
export type ValidadorUbicacionCasco = ValidadorUbicacionSalvavidas;

/** Ajustes opcionales del validador; los ausentes salen de CONFIG.objetos.casco. */
export type OpcionesValidadorUbicacionCasco = OpcionesValidadorUbicacion;

/**
 * Crea el validador de ubicaciones del casco para un escenario.
 *
 * @param escenario Escenario ya cargado con `cargarEscenario`.
 * @param opciones Consultas reutilizables y márgenes opcionales.
 * @returns Límites, predicado de validez y altura del terreno.
 */
export function crearValidadorUbicacionCasco(
  escenario: Escenario,
  opciones: OpcionesValidadorUbicacionCasco = {},
): ValidadorUbicacionCasco {
  return crearValidadorUbicacionSalvavidas(escenario, {
    ...(opciones.transitable !== undefined ? { transitable: opciones.transitable } : {}),
    ...(opciones.alturaRio !== undefined ? { alturaRio: opciones.alturaRio } : {}),
    ...(opciones.suelo !== undefined ? { suelo: opciones.suelo } : {}),
    margenObstaculo: opciones.margenObstaculo ?? CONFIG.objetos.casco.margenObstaculo,
    margenOrilla: opciones.margenOrilla ?? CONFIG.objetos.casco.margenOrilla,
  });
}
