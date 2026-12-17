# Créditos de Epic Survival

Este documento recoge los recursos utilizados en Epic Survival, indicando su procedencia, autoría y licencia cuando corresponda.

## 1. Recursos creados para el proyecto

Los siguientes recursos se han diseñado y generado expresamente para Epic Survival.

### Escenarios y modelos 3D

- **Escenario de jungla:** generado mediante un script propio de Python para Blender (`herramientas/blender/jungla.py`).
- **Modelo exportado:** `public/modelos/jungla.glb`.
- **Vegetación, árboles, rocas, terreno, río y puente:** geometría generada mediante el script de Blender.

### Texturas y materiales

- **Texturas procedurales del terreno y de la corteza de los árboles:** generadas mediante Canvas en `src/mundo/texturas.ts`.
- No se utilizan imágenes externas para estas texturas.

### Cielo y entorno

- **Cúpula del cielo:** generada mediante un shader de Three.js.
- **Niebla:** configurada mediante las herramientas de Three.js.
- **Nubes:** geometría generada mediante código e instanciada con `InstancedMesh`.
- **Mapa de entorno:** generado proceduralmente mediante Canvas en `src/mundo/entorno.ts`.

## 2. Herramientas y tecnologías

Herramientas y tecnologías utilizadas durante el desarrollo:

- **Blender:** creación y generación de escenarios 3D.
- **Three.js:** representación gráfica y renderizado 3D.
- **TypeScript:** desarrollo del código del juego.
- **Vite:** entorno de desarrollo y compilación.

## 3. Librerías y dependencias

Las librerías externas utilizadas por el proyecto deberán quedar identificadas junto con sus correspondientes licencias.

Consultar el archivo `package.json` y la información de cada dependencia para completar este apartado.

## 4. Recursos externos

En este apartado se registrarán los modelos, imágenes, texturas, sonidos, música y otros recursos obtenidos de fuentes externas, indicando:

- Nombre del recurso.
- Autor o creador.
- Fuente de procedencia.
- Licencia y condiciones de uso.
- Modificaciones realizadas, si las hubiera.

### Modelos de personajes y animaciones

- **Universal Base Characters Kit:** paquete de modelos 3D de personajes humanos masculinos y femeninos, con esqueletos, peinados y texturas.
  - Creador: Quaternius.
  - Fuente: https://quaternius.com/packs/universalbasecharacters.html
  - Versión: Standard gratuita.
  - Licencia: CC0 1.0 Universal.

- **Universal Animation Library:** biblioteca de animaciones para personajes humanoides.
  - Creador: Quaternius.
  - Fuente: https://quaternius.com/packs/universalanimationlibrary.html
  - Versión: Standard gratuita.
  - Licencia: CC0 1.0 Universal.

*Ambos paquetes están descargados y disponibles para el desarrollo, pero todavía no se han integrado en el juego.*

## 5. Recursos generados mediante herramientas de inteligencia artificial

Se documentarán aquí los recursos que, en caso de incorporarse, hayan sido generados mediante herramientas de inteligencia artificial, indicando la herramienta utilizada y el tipo de recurso generado.

## 6. Sonido y música

Los sonidos y la música que se incorporen al juego se documentarán en este apartado, indicando su procedencia y licencia.

## 7. Licencia del proyecto

La licencia general del proyecto y las condiciones de distribución se definirán y documentarán cuando se tome esa decisión.