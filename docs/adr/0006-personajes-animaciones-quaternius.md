# ADR 0006: Modelos y animaciones de Quaternius

- **Estado:** Aceptada
- **Fecha:** 2026-12-20

## Contexto

Epic Survival necesita modelos de personajes y animaciones para dar vida a los ocho personajes iniciales del juego.

Se busca utilizar recursos gratuitos que permitan su integración, modificación y redistribución sin restricciones que dificulten el desarrollo del proyecto.

## Decisión

Se utilizarán los modelos del paquete *Universal Base Characters Kit* y las animaciones de *Universal Animation Library*, ambos creados por Quaternius y publicados bajo licencia CC0 1.0 Universal.

Se utilizarán dos modelos corporales base, masculino y femenino, para construir los ocho personajes iniciales. Las diferencias entre ellos se conseguirán mediante la ropa, los colores y los peinados disponibles.

Las animaciones se adaptarán a los modelos para compartir un sistema de movimiento y animación común.

## Alternativas consideradas

- **Mixamo:** ofrece modelos y animaciones, pero requiere una cuenta de Adobe y sus condiciones de licencia no permiten redistribuir los modelos descargados de forma independiente.
- **Quaternius:** ofrece recursos CC0 que permiten utilizarlos, modificarlos e integrarlos en el proyecto, por lo que se considera la opción más adecuada.

## Consecuencias

- Los ocho personajes comparten dos modelos corporales base.
- Se mantiene una estructura compatible para reutilizar las animaciones.
- Se facilita la incorporación de nuevos personajes sin necesitar un modelo corporal diferente para cada uno.
- Los recursos pueden modificarse e integrarse en Epic Survival bajo la licencia CC0 1.0.
- No se depende de Mixamo ni de sus condiciones de uso.