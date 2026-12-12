
# Diseño del videojuego

**Nombre:** Epic Survival

## 1. Idea del juego
- Descripción general del videojuego:
Cada jugador controla un personaje y su objetivo es convertirse en el último superviviente.
Los personajes se desplazan por un mapa en el que se producen acontecimientos potencialmente mortales. Cada jugador comienza la partida con 3 vidas.
Además, el mapa contiene objetos que pueden ayudar a los jugadores a protegerse frente a determinados peligros, de forma temporal o permanente. También existen objetos trampa que los jugadores pueden colocar en el escenario para perjudicar a sus rivales.

- ¿Cuál es el objetivo?
Gana el último jugador que permanezca con vida, cuando todos los demás hayan perdido sus vidas y hayan sido eliminados de la partida.


## 2. Bucle de juego
¿Qué hace el jugador durante una partida?
1. ¿Cómo empieza la partida? Cada personaje aparece en un punto diferente del mapa. Durante unos segundos se muestran algunos de los objetos protectores disponibles en el escenario.

2. ¿Qué hace mientras juega? El jugador desplaza su personaje por el mapa, busca objetos que puedan ayudarle a sobrevivir y trata de evitar los peligros.

3. ¿Qué peligros encuentra? Hay peligros naturales, como tornados, meteoritos e inundaciones, y peligros propios del escenario, como estampidas de animales o árboles que caen.

4. ¿Cómo puede sobrevivir o perder? Algunos peligros cuentan con avisos previos que permiten reaccionar y ponerse a salvo. Por ejemplo, una sombra indica que un árbol va a caer o unas grietas advierten de que un puente está a punto de romperse. Las trampas colocadas por otros jugadores no cuentan con avisos previos. Se pierde cuando el personaje agota sus vidas.


## 3. Reglas del juego
### 3.1. Jugadores
[Pendiente de definir el número de jugadores por partida].

### 3.2. Vidas
Cada jugador comienza con 3 vidas.

### 3.3. Personajes
El juego contará inicialmente con ocho personajes: cuatro masculinos y cuatro femeninos.
Todos los personajes partirán de un mismo **modelo humano básico**, que tendrá un cuerpo, una estructura y unas proporciones comunes. También compartirán el mismo esqueleto, las animaciones, la altura de referencia y las dimensiones de colisión.
Para conseguir que cada personaje tenga una apariencia propia sin necesidad de crear ocho modelos completos desde cero, se utilizará el mismo modelo base y se modificarán sus elementos visuales mediante prendas, accesorios, peinados y otros detalles característicos.
De esta manera, los personajes tendrán una apariencia diferenciada, pero se comportarán exactamente igual durante la partida.


Los ocho personajes iniciales serán los siguientes:
1. Leñador (masculino): tendrá barba, camisa de cuadros rojos, pantalones de trabajo y botas.
2. Caperucita (femenino): llevará una capucha roja, una capa y una cesta.
3. Boy scout (masculino): vestirá un uniforme de explorador, pantalón corto y pañuelo. Tendrá insignias y una brújula como elementos distintivos.
4. Explorador de safari (masculino): llevará ropa de camuflaje, sombrero de ala ancha, cinturón y botas.
5. Aventurera (femenino): vestirá ropa apropiada para la exploración, con chaleco, pantalones resistentes, botas y pañuelo.
6. Naturalista (femenino): llevará una mochila, prismáticosy  un cuaderno de campo.
7. Fotógrafo de naturaleza (masculino): tendrá una cámara colgada, un chaleco con bolsillos, gorra y mochila.
8. Guardabosques (femenino): vestirá un uniforme de guardabosques, con sombrero o gorra, cinturón y botas.

Los modelos, prendas y accesorios definitivos podrán ajustarse durante el desarrollo en función de las posibilidades de modelado e implementación. Si algún diseño resulta demasiado complicado o algún accesorio no encaja adecuadamente con el modelo base, podrá sustituirse por otra alternativa.

### 3.4. Objetos

Durante las partidas los jugadores podrán conseguir objetos que les ayuden a sobrevivir o que puedan utilizar para perjudicar a sus rivales.

Se distinguen dos categorías:

**Objetos protectores**

- **Botas de velocidad:** reducen el tiempo de espera entre esprints de 5 a 3 segundos. El esprint mantiene su duración de 1,5 segundos.
- **Casco protector:** evita que el jugador pierda una vida si le cae encima un árbol. Se consume automáticamente después de protegerlo del primer impacto.
- **Traje de bombero:** protege al jugador frente al fuego y los incendios.
- **Salvavidas:** protege frente a los peligros relacionados con el agua, como las caídas al río o al mar y los tsunamis.

El traje de bombero y el salvavidas son incompatibles: el jugador solo podrá tener uno de ellos al mismo tiempo.

Los objetos protectores funcionan automáticamente cuando se produce el peligro frente al que ofrecen protección.

**Trampas**

Los jugadores podrán conseguir trampas y colocarlas en el escenario para perjudicar a sus rivales.

Trampas previstas:

- **Cepo:** permanece camuflado entre la vegetación. Se activa cuando un rival lo pisa y le provoca la pérdida de una vida.
- **Mina:** permanece camuflada en el terreno, aunque resulta algo más visible que el cepo. Se activa cuando un rival la pisa y le provoca la pérdida de una vida.
- **Red:** se activa cuando un rival entra en su zona de acción y lo inmoviliza durante unos segundos. No le quita una vida, pero puede dejarlo expuesto a otros peligros.
- **Cofre señuelo:** parece contener un objeto. Cuando un rival interactúa con él para abrirlo, se activa y le provoca la pérdida de una vida.

Las trampas no afectan al jugador que las ha colocado.

**Aparición y obtención de objetos**

Los objetos estarán repartidos por el escenario y aparecerán de dos formas:

- **Objetos iniciales:** algunos estarán disponibles desde el comienzo de la partida. Durante unos segundos se mostrarán mediante puntos brillantes que indicarán su ubicación en el mapa.
- **Cajas sorpresa:** otros objetos aparecerán a lo largo de la partida dentro de cajas sorpresa. Al recoger una caja, el jugador recibirá automáticamente uno de los objetos disponibles.

Los objetos obtenidos se reflejarán en la interfaz del jugador, indicando cuáles posee o cuáles tiene disponibles para utilizar.

**Utilización de los objetos**

- Los objetos protectores funcionan automáticamente cuando se produce la situación frente a la que protegen.
- Las trampas se almacenan en el inventario del jugador hasta que decide colocarlas.
- Si el jugador dispone de diferentes tipos de trampas, podrá seleccionar cuál desea utilizar antes de colocarla.
- Al colocar una trampa, se descontará una unidad del inventario.

Los efectos, duración, cantidades disponibles, condiciones de aparición y demás detalles de funcionamiento podrán ajustarse durante el desarrollo y las pruebas del juego.

### 3.5. Peligros y catástrofes
Durante las partidas pueden producirse diferentes acontecimientos que ponen en peligro la supervivencia de los jugadores.
Se distinguen tres tipos de peligros:
- Catástrofes naturales: fenómenos como tornados, inundaciones o terremotos.
- Peligros propios del escenario: elementos o acontecimientos relacionados con el entorno del mapa.
- Criaturas: animales u otros seres que pueden atacar a los jugadores.

Los peligros pueden contar con avisos previos para que los jugadores tengan la oportunidad de reaccionar y buscar protección.
Algunos ejemplos de avisos son:
- Una sombra que indica que un árbol está a punto de caer.
- Grietas que advierten de que un puente está a punto de romperse.
- Las trampas colocadas por otros jugadores constituyen un peligro diferente, ya que no cuentan necesariamente con avisos previos.

Peligros previstos para el mapa 1: Jungla
- Tsunami: una gran ola alcanza una parte de la isla. Los jugadores que se encuentren en la zona afectada mueren.
- Terremoto: provoca la caída de varios árboles, que pueden golpear a los jugadores.
- Tornado: se desplaza por el escenario y puede arrastrar a los jugadores que alcanza.
- Tormenta y círculo de fuego: durante una tormenta aparece temporalmente una zona circular de fuego. Los jugadores atrapados en ella mueren.
- Serpiente gigante: una criatura que puede engullir a un jugador entero.

El funcionamiento concreto, los avisos, la duración y los efectos de cada peligro se definirán durante el desarrollo.
El sistema general de vidas se mantiene: cada jugador comienza con tres vidas y los peligros pueden provocar su pérdida.

### 3.6. Condiciones de victoria y derrota
Gana el último jugador que conserve al menos una vida. Los demás jugadores quedan eliminados cuando agotan sus vidas.

## 4. Controles
- Movimiento: los personajes se desplazan caminando a velocidad normal. El jugador puede activar voluntariamente un esprint de 1,5 segundos de duración. Después de utilizarlo, deberá esperar 5 segundos para volver a disponer de él. Si no lo utiliza, permanece disponible.
- Saltar: pendiente de definir.
- Otras acciones:

## 5. Filtro de alcance

### 5.1. Mínimo jugable (hito de la sesión 4)

El objetivo es conseguir una versión sencilla pero completamente jugable, que permita disputar una partida de principio a fin.

- Un escenario.
- Personajes que puedan desplazarse y utilizar el esprint.
- Sistema de vidas (3 vidas por jugador).
- Tres objetos protectores diferentes.
- Tres peligros propios del escenario.
- Sistema de victoria y derrota.
- Rivales controlados por el ordenador para poder probar el juego en solitario.

### 5.2. Versión 1.0 (sesión 8)

La versión final incorporará las funcionalidades necesarias para ofrecer una experiencia de juego completa.

- Partidas multijugador en red.
- Dos escenarios diferentes.
- Diferentes tipos de personajes con características propias.
- Cuatro o más colores para identificar a los jugadores.
- Sistema completo de objetos protectores y trampas.
- Diferentes peligros y catástrofes.
- Menú principal.
- Marcador de partida y pantalla de resultados.
- Sonido.
- Controles adaptados a los dispositivos que decidamos soportar.

### 5.3. Fuera de alcance

Para mantener el proyecto dentro de un alcance asumible, no se desarrollarán las siguientes funcionalidades:

- Movimientos especiales adicionales, como agacharse, deslizarse o realizar acrobacias.
- Chat para comunicarse con otros jugadores durante las partidas.
- Espectadores que puedan observar las partidas sin participar.
- Personalización avanzada de los personajes más allá de la elección del color.
- Creación de escenarios por parte de los jugadores.
- Sistema de clanes, equipos o amigos.

