# ADR 0004: Generación del escenario mediante un guion de Blender

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Epic Survival necesita escenarios 3D que puedan utilizarse dentro del motor gráfico Three.js.

El proyecto requiere que los escenarios tengan una estructura organizada y que puedan generarse y modificarse de forma controlada.

Crear todos los elementos manualmente podría dificultar la repetición del proceso y hacer más complicado mantener una estructura coherente entre los escenarios.

## Decisión

Se utilizará Blender para generar los escenarios mediante guiones escritos en Python.

El escenario se construirá mediante un script que genere los diferentes elementos, como el terreno, la vegetación, los árboles, las rocas y otros elementos del entorno.

Los escenarios se exportarán al formato GLB para poder cargarlos posteriormente desde Three.js.

## Alternativas consideradas

- **Modelar el escenario manualmente en Blender:** descartado porque dificulta automatizar y repetir el proceso de generación.
- **Construir el escenario mediante primitivas directamente en el código del juego:** descartado porque separaría menos claramente la creación de los escenarios y la lógica del juego.
- **Comprar un escenario 3D ya creado:** descartado porque limitaría el control sobre su estructura y adaptación a las necesidades del proyecto.
- **Generar el escenario mediante un guion de Python para Blender:** alternativa elegida porque permite automatizar la creación y mantener el control sobre los elementos del escenario.

## Consecuencias

- Los escenarios se podrán generar y modificar mediante scripts.
- Se mantendrá una estructura de trabajo reutilizable para futuros escenarios.
- Se podrá controlar la geometría y las propiedades de los objetos antes de exportarlos.
- Los escenarios se exportarán en formato GLB para su integración en Three.js.
- La creación de escenarios dependerá de Blender y de los scripts desarrollados para el proyecto.