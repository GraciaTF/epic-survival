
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
El juego contará con ocho personajes iniciales: cuatro masculinos y cuatro femeninos. Todos utilizan dos modelos corporales base de Quaternius, con la misma estructura general y animaciones compatibles.
Los personajes se diferencian principalmente mediante el color de la camiseta, el peinado y algunos detalles visuales. Cada uno tendrá una identidad propia inspirada en los siguientes perfiles:
- Leñador (masculino): inspirado en la figura del leñador.
- Caperucita (femenino): inspirado en el personaje del cuento tradicional.
- Boy scout (masculino): inspirado en un explorador juvenil.
- Explorador de safari (masculino): inspirado en un explorador de naturaleza.
- Aventurera (femenino): inspirada en una exploradora.
- Naturalista (femenino): inspirada en una observadora de la naturaleza.
- Fotógrafo de naturaleza (masculino): inspirado en un fotógrafo de fauna y paisajes.
- Guardabosques (femenino): inspirado en una profesional de la protección de los bosques.

Las diferencias visuales se implementan aprovechando los modelos, peinados, prendas y colores disponibles. Los diseños podrán ampliarse o ajustarse durante el desarrollo en función de las posibilidades técnicas y de los recursos disponibles.

### 3.4. Objetos

Durante las partidas los jugadores podrán conseguir objetos que les ayuden a sobrevivir o que puedan utilizar para perjudicar a sus rivales.

Se distinguen dos categorías:

**Objetos protectores**

Para el mínimo jugable se implementarán inicialmente tres objetos:
- Botas de velocidad: reducen el tiempo de espera entre esprints de 5 a 3 segundos. El esprint mantiene su duración de 1,5 segundos.
- Casco protector: evita que el jugador pierda una vida si le cae encima un árbol. Se consume automáticamente después de protegerlo del primer impacto.
- Salvavidas: protege frente a los peligros relacionados con el agua, como las caídas al río o al mar y los tsunamis.

Está previsto incorporar más adelante otros objetos protectores, como el traje de bombero, que protegerá al jugador frente al fuego y los incendios.
El traje de bombero y el salvavidas serán incompatibles: el jugador solo podrá tener uno de ellos al mismo tiempo.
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

Todos los objetos, tanto protectores como trampas, aparecerán dentro de cofres repartidos por el escenario. No habrá objetos disponibles directamente sobre el terreno.

Los cofres tendrán el siguiente funcionamiento:
- Los cofres estarán cerrados y no mostrarán qué objeto contienen.
- Cuando un jugador toque un cofre por primera vez, este se abrirá y revelará el objeto que contiene.
- El jugador deberá volver a tocar el cofre para recoger el objeto.
- Una vez recogido, el objeto pasará al inventario del jugador y dejará de estar disponible en el escenario.
- Algunos cofres podrán estar disponibles desde el comienzo de la partida y otros podrán aparecer durante su desarrollo.

*Inventario e interfaz*

Cada jugador dispondrá de un pequeño marcador en pantalla que mostrará los objetos que tiene en su inventario.
Este marcador será privado: cada jugador solo podrá ver sus propios objetos. No se mostrarán los objetos que poseen los demás participantes.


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

Los peligros contarán con avisos previos que permitirán a los jugadores reaccionar y buscar protección.

Para el mínimo jugable, todos los peligros tendrán un aviso previo de 2 segundos en su primera aparición. Este tiempo se reducirá progresivamente cuando los fenómenos se repitan, hasta alcanzar un mínimo de 0,5 segundos.

**Peligros previstos para el mapa 1: Jungla**

Para el mínimo jugable se implementarán inicialmente tres peligros:

- Terremoto: provoca la caída completa del puente y la caída de un árbol elegido aleatoriamente. En las siguientes apariciones del terremoto, el puente ya estará destruido, por lo que únicamente caerá otro árbol elegido aleatoriamente.
- Tsunami: una gran ola alcanza aproximadamente una cuarta parte de la isla. Los jugadores que se encuentren en la zona afectada pierden una vida.
- Serpiente gigante: una criatura que puede engullir a un jugador y provocarle la pérdida de una vida.

Los tres peligros tendrán la misma probabilidad de aparecer. Podrán repetirse durante la partida.

**Intervalos entre fenómenos**

El tiempo de espera entre peligros será aleatorio y se reducirá progresivamente conforme avance la partida.

Como referencia inicial, las primeras horquillas serán:
- Primera aparición: entre 10 y 15 segundos.
- Segunda aparición: entre 8 y 13 segundos.
- Tercera aparición: entre 6 y 11 segundos.

Las horquillas seguirán reduciéndose progresivamente para aumentar la dificultad y la tensión de la partida.

**Avisos previos**

Cada peligro tendrá un aviso visual específico:
- Terremoto: la cámara o la pantalla temblará para advertir de la llegada del fenómeno.
- Tsunami: el agua de la costa afectada se retirará temporalmente, dejando parte de la playa al descubierto antes de que llegue la ola.
- Serpiente gigante: aparecerá brevemente una sombra en el punto donde la criatura va a aparecer y atacar.

También están previstos otros peligros para futuras ampliaciones:

- Tornado: se desplaza por el escenario y puede arrastrar a los jugadores que alcanza.
- Tormenta y círculo de fuego: durante una tormenta aparece temporalmente una zona circular de fuego que pone en peligro a los jugadores atrapados en ella.

Las trampas colocadas por otros jugadores constituyen un peligro diferente, ya que no cuentan necesariamente con avisos previos (las trampas no existen en la primera versión jugable).

El funcionamiento concreto, los avisos, la duración y los efectos de los peligros podrán ajustarse durante el desarrollo y las pruebas del juego.

**Sistema de vidas**

Cada jugador comienza con tres vidas. Los peligros y las trampas pueden provocar la pérdida de una vida, pero ninguno eliminará directamente a un jugador. Cuando pierde una vida, el personaje reproduce su animación de muerte y, si todavía le quedan vidas, reaparece en el punto inicial de la partida.
Cuando pierde sus tres vidas, queda eliminado definitivamente.

### 3.6. Condiciones de victoria y derrota
Gana el último jugador que conserve al menos una vida. Los demás jugadores quedan eliminados cuando agotan sus vidas.

## 4. Controles
- Movimiento: los personajes se desplazan caminando a velocidad normal. El jugador puede activar voluntariamente un esprint de 1,5 segundos de duración. Después de utilizarlo, deberá esperar 5 segundos para volver a disponer de él. Si no lo utiliza, permanece disponible.
- Saltar: pendiente de definir.
- Otras acciones: estado de reposo y morirse.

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

