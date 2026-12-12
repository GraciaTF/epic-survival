# ADR 0005: Identificación de objetos mediante propiedades

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Los escenarios de Epic Survival se generan en Blender y posteriormente se exportan al formato GLB para cargarlos en Three.js.

El juego necesita identificar determinados objetos del escenario y conocer sus características, por ejemplo, si tienen colisión, qué tipo de elemento representan o qué altura deben tener.

Utilizar los nombres de los objetos para identificar estas características no resulta fiable, ya que Blender puede modificar automáticamente los nombres al duplicar elementos. Además, el proceso de exportación puede modificar o limpiar los nombres.

## Decisión

Se utilizarán propiedades personalizadas en los objetos de Blender para almacenar la información que necesita el juego.

Entre estas propiedades se encuentran:

- **`colision`:** indica si el objeto debe tener colisión.
- **`tipo`:** identifica la categoría o función del objeto.
- **`altura`:** permite indicar la altura asociada al objeto cuando sea necesario.

Estas propiedades se conservarán durante la exportación al formato GLB y se leerán desde Three.js mediante `userData`.

## Alternativas consideradas

- **Identificar los objetos mediante sus nombres:** descartado porque Blender puede modificar los nombres automáticamente y el exportador puede alterarlos.
- **Utilizar propiedades personalizadas en los objetos:** alternativa elegida porque permite almacenar información independiente del nombre y conservarla al duplicar los objetos y exportar el escenario.

## Consecuencias

- La identificación de los objetos no dependerá de sus nombres.
- Los objetos podrán duplicarse sin perder la información de sus propiedades.
- Three.js podrá consultar las características de cada objeto mediante `userData`.
- Se establece un convenio común entre Blender y el código del juego.
- Será necesario mantener los nombres y tipos de las propiedades de forma coherente entre la generación del escenario y su lectura en Three.js.