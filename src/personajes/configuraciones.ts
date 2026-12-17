import type { Genero, NombrePeinado } from './carga';

/*
 * Configuraciones jugables de Epic Survival (sesión 3, ajustes).
 *
 * Cada configuración combina solo recursos REALES de Quaternius:
 *
 *   - base masculina o femenina (Superhero_*_FullBody),
 *   - uno o dos peinados de los 6 disponibles con esqueleto,
 *   - color de la CAMISETA (la ropa común se genera en ropa.ts, así que
 *     la piel y el cuerpo conservan su textura y color originales),
 *   - color de pelo opcional (afecta a MI_Hair_*: pelo y cejas, que ya
 *     vienen en la base; no se añaden accesorios de cejas para no
 *     duplicarlos).
 *
 * Reparto: 4 masculinos (Leñador, Boy Scout, Safari, Fotógrafo) y
 * 4 femeninas (Caperucita, Aventurera, Naturalista, Guardabosques).
 * Solo existen 3 cortes femeninos, así que Guardabosques repite el
 * moño (Hair_Buns) con el pelo teñido de oscuro; las barbas son
 * exclusivas de la base masculina (su matriz de enlace no coincide con
 * la femenina). No se inventan accesorios.
 */

/** Descripción completa de un personaje jugable. */
export interface ConfiguracionPersonaje {
  /** Identificador estable (para guardado y referencia en código). */
  readonly id: string;
  /** Nombre visible del personaje. */
  readonly nombre: string;
  /** Base utilizada: masculina o femenina. */
  readonly genero: Genero;
  /** Peinados con esqueleto que se añaden sobre la base (puede ser vacío). */
  readonly peinados: readonly NombrePeinado[];
  /** Color de la camiseta (material de la prenda), en hexadecimal. */
  readonly colorPrincipal: string;
  /** Color de pelo y cejas opcional; null = textura original. */
  readonly colorPelo: string | null;
}

/**
 * Las ocho configuraciones, en orden de la rejilla de la demo:
 * fila 1 = masculinos, fila 2 = femeninas.
 * Paleta de camisetas con distancias altas entre pares (mínima 80 en
 * RGB) para que los 8 se distingan de un vistazo.
 */
export const CONFIGURACIONES: readonly ConfiguracionPersonaje[] = [
  {
    id: 'lenador',
    nombre: 'Leñador',
    genero: 'masculino',
    peinados: ['Hair_SimpleParted', 'Hair_Beard'],
    colorPrincipal: '#a04000',
    colorPelo: '#6b4a2a',
  },
  {
    id: 'boy-scout',
    nombre: 'Boy Scout',
    genero: 'masculino',
    peinados: ['Hair_Buzzed'],
    colorPrincipal: '#2980b9',
    colorPelo: null,
  },
  {
    id: 'safari',
    nombre: 'Safari',
    genero: 'masculino',
    peinados: ['Hair_SimpleParted'],
    colorPrincipal: '#d4ac0d',
    colorPelo: '#4a3620',
  },
  {
    id: 'fotografo',
    nombre: 'Fotógrafo',
    genero: 'masculino',
    peinados: ['Hair_Buzzed'],
    colorPrincipal: '#7f8c8d',
    colorPelo: null,
  },
  {
    id: 'caperucita',
    nombre: 'Caperucita',
    genero: 'femenino',
    peinados: ['Hair_Long'],
    colorPrincipal: '#e74c3c',
    colorPelo: '#8a4a2a',
  },
  {
    id: 'aventurera',
    nombre: 'Aventurera',
    genero: 'femenino',
    peinados: ['Hair_Buns'],
    colorPrincipal: '#8e44ad',
    colorPelo: null,
  },
  {
    id: 'naturalista',
    nombre: 'Naturalista',
    genero: 'femenino',
    peinados: ['Hair_BuzzedFemale'],
    colorPrincipal: '#27ae60',
    colorPelo: '#b99b5a',
  },
  {
    id: 'guardabosques',
    nombre: 'Guardabosques',
    genero: 'femenino',
    peinados: ['Hair_Buns'],
    colorPrincipal: '#154360',
    colorPelo: '#3a3a3a',
  },
];

/** Busca una configuración por su id. */
export function buscarConfiguracion(id: string): ConfiguracionPersonaje | undefined {
  return CONFIGURACIONES.find((config) => config.id === id);
}
