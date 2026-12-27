"""
Genera el escenario selvático de Epic Survival y lo exporta a GLB.

El script construye todo el escenario de forma procedural (sin
intervención manual con el ratón) y lo exporta a:

    public/modelos/jungla.glb

Uso:

    blender --background --python-exit-code 1 --python herramientas/blender/jungla.py

Organización del script:

    1. Constantes: dimensiones y parámetros principales.
    2. Utilidades matemáticas: ruido suave, río, alturas.
    3. Utilidades de geometría: construcción de piezas low-poly.
    4. Construcción del escenario: terreno, agua, puente, caminos.
    5. Vegetación y rocas: modelos y distribución.
    6. Ensamblaje, exportación e informe.

El escenario se organiza en colecciones de Blender y los objetos que
podrán tener comportamiento propio (árboles caíbles, piezas del puente,
rocas obstáculo) se mantienen como objetos independientes.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

# =====================================================================
# 1. CONSTANTES
# =====================================================================

# --- Salida y reproducibilidad ---
SEMILLA = 20261210
RUTA_SALIDA = Path(__file__).resolve().parents[2] / "public" / "modelos" / "jungla.glb"

# --- Terreno ---
RESOLUCION = 110                # segmentos por lado de la rejilla
RADIO_ISLA = 46.0               # radio medio de la isla
AMPLITUD_COSTA = 7.0            # irregularidad del contorno de la costa
ALTURA_TIERRA = 1.15            # altura media del suelo sobre el nivel del mar
PROFUNDIDAD_MAR = 4.5           # profundidad del lecho marino
ANGULO_ACANTILADO = math.radians(35.0)
SECTOR_ACANTILADO = math.radians(30.0)
ALTURA_ACANTILADO = 3.6
COLINAS = (
    (-20.0, 18.0, 2.2, 13.0),
    (16.0, 24.0, 1.6, 11.0),
    (-8.0, -26.0, 1.4, 12.0),
)

# --- Río ---
RIO_ORIGEN = (-34.0, 24.0)
RIO_VECTOR = (86.0, -46.0)
RIO_AMP = 8.0
RIO_OSCILACIONES = 2.6
RIO_MUESTRES = 64
ANCHO_RIO = 3.0                 # semiancho útil del cauce
PROFUNDIDAD_RIO = 0.7
NIVEL_RIO_INICIO = 0.62
NIVEL_RIO_FIN = 0.03
RIO_T_PUENTE = 0.45

# --- Puente ---
DESBORDE_PUENTE = 1.5           # cuánto sobresale el puente de las orillas
ANCHO_PUENTE = 2.4
GROSOR_TABLON = 0.16
NUM_TRAMOS_PUENTE = 3
NUM_TABLONES_TRAMO = 4
GROSOR_BARANDILLA = 0.12
ALTURA_BARANDILLA = 0.7
# --- Rampas de acceso al puente ---
# Cada extremo de la cubierta (cota fija) baja hasta el terreno real con
# una rampa de madera de pendiente suave. El borde exterior queda
# enterrado unos centímetros para que la transición terreno-rampa no
# tenga escalón. El piso continuo bajo los tablones deja una ranura de
# 3 cm (se ve como junta entre tablones y evita huecos pasantes).
LARGO_RAMPA = 2.4               # longitud horizontal de cada rampa, en m
REBAJE_SUELO_PUENTE = 0.03      # el piso continuo queda 3 cm bajo la cara de los tablones
ENTIERRO_RAMPA = 0.04           # cota del borde exterior de la rampa bajo el terreno, en m
HUNDIMIENTO_BASE_RAMPA = 0.25   # la base de la rampa se hunde en el terreno, en m

# --- Despeje de vegetación en el corredor del puente ---
# Radio horizontal máximo de cada elemento desde su punto de origen. La
# vegetación se sigue sorteando con el mismo azar, pero los elementos
# que caen en el corredor del puente (cubierta + rampas) no se añaden
# para que no atraviesen la madera: así el resto del escenario no cambia.
DESPEJE_ARBOL_PUENTE = 2.8      # raíces de los árboles (hasta ~2,7 m)
DESPEJE_HELECHO_PUENTE = 1.5    # frondas de los helechos (hasta ~1,33 m)
DESPEJE_ARBUSTO_PUENTE = 1.1    # radio de la bola del arbusto (hasta ~1,05 m)
DESPEJE_MALEZA_PUENTE = 0.55    # briznas de la maleza (hasta ~0,51 m)

# --- Caminos y claros ---
ANCHO_CAMINO = 2.6
CAMINOS = (
    ((-32.0, -6.0), (-24.0, -14.0), (-14.0, -20.0), (-2.0, -25.0), (8.0, -31.0)),
    ((6.0, 30.0), (12.0, 22.0), (10.0, 12.0), (7.0, 4.0)),
)
CLAROS = (
    (-14.0, 4.0, 8.0),
    (18.0, 8.0, 7.0),
    (-4.0, -20.0, 6.5),
    (24.0, -6.0, 6.0),
)

# --- Cantidades y distribución ---
NUM_ARBOLES = 180
NUM_ARBOLES_CAIBLES = 8
NUM_HELECHOS = 300
NUM_ARBUSTOS = 160
NUM_MALEZA = 380
NUM_ROCAS = 60
NUM_ROCAS_OBSTACULO = 6
NUM_TRONCOS = 5
NUM_RAICES = 40
SEPARACION_ARBOL = 3.0
SEPARACION_ARBOL_CAIBLE = 8.0
SEPARACION_ROCA_GRANDE = 7.0
ALTURA_MINIMA_ARBOL = 0.55
ALTURA_MINIMA_PLANTA = 0.45
PENDIENTE_MAXIMA = 0.55
INTENTOS_MULTIPLICADOR = 100

# --- Colores (low-poly, un material liso por elemento) ---
COLORES = {
    "hierba": (0.16, 0.38, 0.13, 1.0),
    "tierra": (0.35, 0.26, 0.16, 1.0),
    "arena": (0.76, 0.68, 0.46, 1.0),
    "roca": (0.42, 0.42, 0.45, 1.0),
    "agua": (0.07, 0.32, 0.48, 1.0),
    # Mismo tono que el mar: el agua es opaca y la cinta del río acaba
    # en la línea de costa, así que con otro color se dibujaría un borde
    # recto flotando sobre el océano en la desembocadura.
    "agua_rio": (0.07, 0.32, 0.48, 1.0),
    "tronco": (0.33, 0.21, 0.12, 1.0),
    "hoja_1": (0.13, 0.36, 0.12, 1.0),
    "hoja_2": (0.20, 0.46, 0.15, 1.0),
    "hoja_3": (0.10, 0.30, 0.16, 1.0),
    "helecho": (0.24, 0.52, 0.18, 1.0),
    "arbusto": (0.14, 0.33, 0.11, 1.0),
    "maleza": (0.30, 0.48, 0.16, 1.0),
    "madera": (0.48, 0.32, 0.18, 1.0),
}

# --- Propiedades personalizadas (llegan a Three.js en `userData`) ---
# Se exportan al GLB con export_extras=True. Significado de cada campo:
#   colision : True si el objeto bloquea al personaje.
#   tipo     : categoría del objeto para la lógica del juego.
#   altura   : altura del sólido de colisión en metros. Es 0 cuando no
#              hay colisión y también en el terreno, cuya colisión es la
#              propia geometría. None significa "medir la caja envolvente".
#
# En los árboles solo colisiona el tronco: las copas (hoja_1, hoja_2 y
# hoja_3) no. Three.js distingue cada parte por el material, así que no
# hace falta dividir los árboles en varios objetos. La altura de colisión
# del tronco es provisional: la copa más baja empieza a unos 3,2 m y la
# altura de referencia del personaje es de 1,8 m.
ALTURA_COLISION_ARBOL = 3.0

# Objetos con nombre fijo: (colision, tipo, altura).
PROPIEDADES: dict[str, tuple[bool, str, float | None]] = {
    "terreno": (True, "terreno", 0.0),
    "agua_mar": (False, "agua", 0.0),
    # El mar y el río comparten material, pero no comportamiento: el
    # subtipo 'rio' permite detectar la caída al cauce sin confundirla
    # con el mar (y que los bots sigan evitando ambos como agua).
    "agua_rio": (False, "rio", 0.0),
    "arboles_decorativos": (True, "arbol", ALTURA_COLISION_ARBOL),
    "rocas_decorativas": (False, "roca", 0.0),
    "helechos_decorativos": (False, "vegetacion", 0.0),
    "arbustos_decorativos": (False, "vegetacion", 0.0),
    "maleza_decorativa": (False, "vegetacion", 0.0),
    "raices_decorativas": (False, "vegetacion", 0.0),
    # Troncos caídos: decoración sin colisión. No confundir con los
    # árboles caíbles, que sí colisionan.
    "troncos_decorativos": (False, "vegetacion", 0.0),
}

# Objetos generados en bucle: (prefijo del nombre, colision, tipo, altura).
PROPIEDADES_PREFIJO: tuple[tuple[str, bool, str, float | None], ...] = (
    ("arbol_caidible_", True, "arbol_caidible", ALTURA_COLISION_ARBOL),
    ("roca_obstaculo_", True, "roca", None),   # la altura real de cada roca
    ("puente_", True, "puente", None),         # el grosor vertical de la pieza
)


# =====================================================================
# 2. UTILIDADES MATEMÁTICAS
# =====================================================================


def suavizado(a: float, b: float, x: float) -> float:
    """Transición suave entre 0 (x <= a) y 1 (x >= b)."""
    if x <= a:
        return 0.0
    if x >= b:
        return 1.0
    t = (x - a) / (b - a)
    return t * t * (3.0 - 2.0 * t)


def radio_isla(theta: float) -> float:
    """Radio de la costa en la dirección theta (contorno irregular)."""
    r = RADIO_ISLA
    r += AMPLITUD_COSTA * 0.55 * math.sin(3.0 * theta + 0.7)
    r += AMPLITUD_COSTA * 0.30 * math.sin(5.0 * theta + 2.4)
    r += AMPLITUD_COSTA * 0.15 * math.sin(7.0 * theta + 4.1)
    return r


def relieve(x: float, y: float) -> float:
    """Colinas suaves y ondulación general del terreno."""
    h = 0.0
    for cx, cy, amp, radio in COLINAS:
        d2 = (x - cx) ** 2 + (y - cy) ** 2
        h += amp * math.exp(-d2 / (2.0 * radio * radio))
    h += 0.28 * math.sin(x * 0.11 + 0.6) * math.cos(y * 0.09 - 0.4)
    h += 0.18 * math.sin((x - y) * 0.07 + 2.0)
    return h


def angulo_sector_acantilado(theta: float) -> float:
    """Peso (0..1) de la zona de acantilado para la dirección theta."""
    diferencia = theta - ANGULO_ACANTILADO
    while diferencia > math.pi:
        diferencia -= 2.0 * math.pi
    while diferencia < -math.pi:
        diferencia += 2.0 * math.pi
    if abs(diferencia) >= SECTOR_ACANTILADO:
        return 0.0
    return 1.0 - abs(diferencia) / SECTOR_ACANTILADO


def punto_rio(t: float) -> tuple[float, float]:
    """Coordenadas del centro del cauce para el parámetro t en [0, 1]."""
    bx = RIO_ORIGEN[0] + RIO_VECTOR[0] * t
    by = RIO_ORIGEN[1] + RIO_VECTOR[1] * t
    largo = math.hypot(RIO_VECTOR[0], RIO_VECTOR[1])
    px = -RIO_VECTOR[1] / largo
    py = RIO_VECTOR[0] / largo
    desvio = RIO_AMP * (
        math.sin(t * math.pi * RIO_OSCILACIONES)
        + 0.4 * math.sin(t * math.pi * RIO_OSCILACIONES * 2.3 + 1.1)
    )
    return bx + px * desvio, by + py * desvio


def nivel_rio(t: float) -> float:
    """Nivel del agua del río para el parámetro t (desciende hasta el mar)."""
    return NIVEL_RIO_INICIO + (NIVEL_RIO_FIN - NIVEL_RIO_INICIO) * t


# Polilínea del río y su caja envolvente (para descartar vértices lejanos).
PUNTOS_RIO = [punto_rio(i / (RIO_MUESTRES - 1)) for i in range(RIO_MUESTRES)]
CAJA_RIO = (
    min(p[0] for p in PUNTOS_RIO) - ANCHO_RIO * 2.0,
    min(p[1] for p in PUNTOS_RIO) - ANCHO_RIO * 2.0,
    max(p[0] for p in PUNTOS_RIO) + ANCHO_RIO * 2.0,
    max(p[1] for p in PUNTOS_RIO) + ANCHO_RIO * 2.0,
)


def distancia_a_polilinea(
    x: float, y: float, puntos: list[tuple[float, float]]
) -> tuple[float, float]:
    """Distancia mínima al segmento y parámetro t (0..1) del más cercano."""
    mejor_d2 = float("inf")
    mejor_t = 0.0
    total = len(puntos) - 1
    for i in range(total):
        x1, y1 = puntos[i]
        x2, y2 = puntos[i + 1]
        dx = x2 - x1
        dy = y2 - y1
        l2 = dx * dx + dy * dy
        if l2 <= 1e-12:
            u = 0.0
        else:
            u = ((x - x1) * dx + (y - y1) * dy) / l2
            u = 0.0 if u < 0.0 else (1.0 if u > 1.0 else u)
        ex = x - (x1 + u * dx)
        ey = y - (y1 + u * dy)
        d2 = ex * ex + ey * ey
        if d2 < mejor_d2:
            mejor_d2 = d2
            mejor_t = (i + u) / total
    return math.sqrt(mejor_d2), mejor_t


def distancia_al_rio(x: float, y: float) -> tuple[float, float]:
    """Distancia al río y su parámetro t; infinity si se está lejos."""
    if not (CAJA_RIO[0] <= x <= CAJA_RIO[2] and CAJA_RIO[1] <= y <= CAJA_RIO[3]):
        return float("inf"), 0.0
    return distancia_a_polilinea(x, y, PUNTOS_RIO)


def altura_sin_rio(x: float, y: float) -> float:
    """Altura del terreno sin tallar el cauce del río."""
    dist = math.hypot(x, y)
    theta = math.atan2(y, x)
    q = dist / radio_isla(theta)

    h_tierra = ALTURA_TIERRA + relieve(x, y)

    peso_acantilado = angulo_sector_acantilado(theta)
    if peso_acantilado > 0.0:
        rampa = suavizado(0.45, 0.92, q)
        h_tierra += ALTURA_ACANTILADO * rampa * (peso_acantilado ** 1.5)

    # La transición tierra-mar se estrecha en el acantilado (caída pronunciada).
    inicio = 0.88 + (0.988 - 0.88) * peso_acantilado
    fin = 1.14 + (1.055 - 1.14) * peso_acantilado
    mezcla = suavizado(inicio, fin, q)
    h_mar = -PROFUNDIDAD_MAR * suavizado(0.98, 1.35, q)
    return h_tierra * (1.0 - mezcla) + h_mar * mezcla


def altura_terreno(x: float, y: float) -> float:
    """Altura final del terreno teniendo en cuenta el tallado del río."""
    h = altura_sin_rio(x, y)
    dist_rio, t_rio = distancia_al_rio(x, y)
    ancho_total = ANCHO_RIO * 1.6
    if dist_rio > ancho_total:
        return h
    nivel = nivel_rio(t_rio)
    lecho = nivel - PROFUNDIDAD_RIO
    perfil = suavizado(0.0, 1.0, dist_rio / ancho_total)
    return min(h, lecho + (h - lecho) * perfil)


def pendiente(x: float, y: float) -> float:
    """Pendiente aproximada del terreno en el punto (x, y)."""
    paso = 1.2
    hx1 = altura_terreno(x - paso, y)
    hx2 = altura_terreno(x + paso, y)
    hy1 = altura_terreno(x, y - paso)
    hy2 = altura_terreno(x, y + paso)
    return max(abs(hx2 - hx1), abs(hy2 - hy1)) / (2.0 * paso)


# =====================================================================
# 3. UTILIDADES DE GEOMETRÍA (low-poly con bmesh)
# =====================================================================


def crear_cono(
    bm: bmesh.types.BMesh,
    lados: int,
    r_base: float,
    r_top: float,
    altura: float,
    material: int,
    matriz: Matrix | None = None,
    tapa_base: bool = True,
) -> list[bmesh.types.BMFace]:
    """Añade un cono/cilindro de low-poly y devuelve sus caras."""
    verts: list[bmesh.types.BMVert] = []
    for i in range(lados):
        angulo = 2.0 * math.pi * i / lados
        verts.append(
            bm.verts.new((r_base * math.cos(angulo), r_base * math.sin(angulo), 0.0))
        )

    cima = None
    anillo_sup: list[bmesh.types.BMVert] | None = None
    if r_top <= 1e-5:
        cima = bm.verts.new((0.0, 0.0, altura))
    else:
        anillo_sup = []
        for i in range(lados):
            angulo = 2.0 * math.pi * i / lados
            anillo_sup.append(
                bm.verts.new((r_top * math.cos(angulo), r_top * math.sin(angulo), altura))
            )

    caras: list[bmesh.types.BMFace] = []
    for i in range(lados):
        j = (i + 1) % lados
        if cima is not None:
            cara = bm.faces.new((verts[i], verts[j], cima))
        else:
            assert anillo_sup is not None
            cara = bm.faces.new((verts[i], verts[j], anillo_sup[j], anillo_sup[i]))
        cara.material_index = material
        caras.append(cara)

    if tapa_base:
        cara = bm.faces.new(tuple(reversed(verts)))
        cara.material_index = material
        caras.append(cara)

    if matriz is not None:
        transformados = set(v for cara in caras for v in cara.verts)
        for vert in transformados:
            vert.co = matriz @ vert.co

    return caras


def crear_prisma(
    bm: bmesh.types.BMesh,
    base: list[Vector],
    alto: float,
    material: int,
) -> list[bmesh.types.BMFace]:
    """Extruye verticalmente una base plana de 4 vértices (CCW desde arriba)."""
    inferiores = [bm.verts.new(v) for v in base]
    superiores = [bm.verts.new(v + Vector((0.0, 0.0, alto))) for v in base]

    caras: list[bmesh.types.BMFace] = []
    for i in range(4):
        j = (i + 1) % 4
        cara = bm.faces.new((inferiores[i], inferiores[j], superiores[j], superiores[i]))
        cara.material_index = material
        caras.append(cara)

    cara = bm.faces.new(tuple(reversed(inferiores)))
    cara.material_index = material
    caras.append(cara)
    cara = bm.faces.new(tuple(superiores))
    cara.material_index = material
    caras.append(cara)
    return caras


def crear_bola(
    bm: bmesh.types.BMesh,
    radio: float,
    material: int,
    matriz: Matrix | None = None,
    subdivisiones: int = 1,
) -> None:
    """Añade una esfera baja (icosaedro) para rocas y arbustos."""
    caras_antes = len(bm.faces)
    bmesh.ops.create_icosphere(
        bm, subdivisions=subdivisiones, radius=radio, matrix=matriz or Matrix()
    )
    # create_icosphere solo devuelve vértices: se localizan las caras
    # nuevas por su posición en la lista y se les asigna el material.
    bm.faces.ensure_lookup_table()
    for indice in range(caras_antes, len(bm.faces)):
        bm.faces[indice].material_index = material


def matriz_traslacion(x: float, y: float, z: float) -> Matrix:
    """Matriz de traslación."""
    return Matrix.Translation((x, y, z))


def matriz_escala(sx: float, sy: float, sz: float) -> Matrix:
    """Matriz de escala no uniforme."""
    return Matrix.Diagonal((sx, sy, sz, 1.0))


def nueva_coleccion(nombre: str) -> bpy.types.Collection:
    """Crea una colección de Blender y la enlaza a la escena."""
    coleccion = bpy.data.collections.new(nombre)
    bpy.context.scene.collection.children.link(coleccion)
    return coleccion


def nuevo_objeto(
    nombre: str, bm: bmesh.types.BMesh, materiales: list[str], coleccion: bpy.types.Collection
) -> bpy.types.Object:
    """Convierte un bmesh en objeto de Blender con sus materiales."""
    bm.normal_update()
    malla = bpy.data.meshes.new(nombre)
    bm.to_mesh(malla)
    bm.free()
    for nombre_material in materiales:
        malla.materials.append(_material(nombre_material))
    objeto = bpy.data.objects.new(nombre, malla)
    coleccion.objects.link(objeto)
    return objeto


def _material(nombre: str) -> bpy.types.Material:
    """Devuelve (creándolo si hace falta) el material liso de un color."""
    existente = bpy.data.materials.get(nombre)
    if existente is not None:
        return existente
    color = COLORES[nombre]
    material = bpy.data.materials.new(nombre)
    # En Blender 5.x los materiales ya usan nodos por defecto; solo hay
    # que activarlo en versiones antiguas (evita el aviso de deprecación).
    if material.node_tree is None:
        material.use_nodes = True
    material.diffuse_color = color
    material.use_backface_culling = False
    nodo = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    nodo.inputs["Base Color"].default_value = color
    nodo.inputs["Roughness"].default_value = 0.9
    if nombre in ("agua", "agua_rio"):
        # Agua opaca en este paso: una superficie transparente dejaría
        # ver el borde de la rejilla del lecho marino y la plancha del
        # mar atravesando el cauce. La transparencia llegará con las
        # texturas definitivas.
        nodo.inputs["Roughness"].default_value = 0.15
    return material


# =====================================================================
# 4. CONSTRUCCIÓN DEL ESCENARIO
# =====================================================================


def construir_terreno(coleccion: bpy.types.Collection) -> bpy.types.Object:
    """Rejilla con la altura del terreno, el río tallado y los materiales."""
    mitad = RADIO_ISLA + AMPLITUD_COSTA + 10.0
    paso = 2.0 * mitad / RESOLUCION
    bm = bmesh.new()

    # --- Vértices con la altura calculada una sola vez ---
    alturas: list[list[float]] = []
    verts: list[list[bmesh.types.BMVert]] = []
    for i in range(RESOLUCION + 1):
        fila_alturas: list[float] = []
        fila_verts: list[bmesh.types.BMVert] = []
        y = -mitad + i * paso
        for j in range(RESOLUCION + 1):
            x = -mitad + j * paso
            h = altura_terreno(x, y)
            fila_alturas.append(h)
            fila_verts.append(bm.verts.new((x, y, h)))
        alturas.append(fila_alturas)
        verts.append(fila_verts)

    # --- Caras con material: arena, roca (pendiente), tierra (camino), hierba ---
    for i in range(RESOLUCION):
        for j in range(RESOLUCION):
            cara = bm.faces.new(
                (verts[i][j], verts[i][j + 1], verts[i + 1][j + 1], verts[i + 1][j])
            )
            alturas_cara = (
                alturas[i][j],
                alturas[i][j + 1],
                alturas[i + 1][j + 1],
                alturas[i + 1][j],
            )
            media = sum(alturas_cara) / 4.0
            desnivel = max(alturas_cara) - min(alturas_cara)
            centro_x = -mitad + (j + 0.5) * paso
            centro_y = -mitad + (i + 0.5) * paso

            if media < 0.30:
                cara.material_index = 2  # arena
            elif desnivel / paso > 0.85:
                cara.material_index = 3  # roca (acantilado y pendientes)
            elif distancia_a_camino(centro_x, centro_y) < ANCHO_CAMINO:
                cara.material_index = 1  # tierra del camino
            else:
                cara.material_index = 0  # hierba

    return nuevo_objeto(
        "terreno",
        bm,
        ["hierba", "tierra", "arena", "roca"],
        coleccion,
    )


def distancia_a_camino(x: float, y: float) -> float:
    """Distancia mínima a cualquier tramo de camino."""
    mejor = float("inf")
    for camino in CAMINOS:
        puntos = list(camino)
        distancia, _ = distancia_a_polilinea(x, y, puntos)
        if distancia < mejor:
            mejor = distancia
    return mejor


def construir_agua(coleccion: bpy.types.Collection) -> bpy.types.Object:
    """Superficie del mar que rodea la isla."""
    bm = bmesh.new()
    lado = 320.0
    base = [
        Vector((-lado, -lado, 0.0)),
        Vector((lado, -lado, 0.0)),
        Vector((lado, lado, 0.0)),
        Vector((-lado, lado, 0.0)),
    ]
    crear_prisma(bm, base, 0.001, 0)
    return nuevo_objeto("agua_mar", bm, ["agua"], coleccion)


def construir_rio(coleccion: bpy.types.Collection) -> bpy.types.Object:
    """Cinta de agua que sigue el cauce, con el nivel descendiendo al mar.

    La cinta termina en la línea de costa: ni las muestras ni las caras
    con vértices por debajo del nivel del mar se generan, para que el
    agua no sobresalga flotando sobre el océano.
    """
    bm = bmesh.new()
    ancho = ANCHO_RIO * 1.4
    mitad_muestras = len(PUNTOS_RIO) - 1
    # (vértice izquierdo, vértice derecho, coords. izq., coords. der.)
    filas: list[
        tuple[bmesh.types.BMVert, bmesh.types.BMVert, tuple[float, float], tuple[float, float]]
    ] = []

    for indice, (x, y) in enumerate(PUNTOS_RIO):
        t = indice / mitad_muestras
        # Dirección perpendicular al cauce.
        anterior = PUNTOS_RIO[max(indice - 1, 0)]
        posterior = PUNTOS_RIO[min(indice + 1, mitad_muestras)]
        dx = posterior[0] - anterior[0]
        dy = posterior[1] - anterior[1]
        largo = math.hypot(dx, dy) or 1.0
        px = -dy / largo
        py = dx / largo
        z = nivel_rio(t)
        coord_izq = (x + px * ancho, y + py * ancho)
        coord_der = (x - px * ancho, y - py * ancho)

        # Desembocadura: se corta cuando todo el ancho del cauce ya está
        # por debajo del nivel del mar (esa parte la cubre el océano).
        if (
            altura_sin_rio(x, y) < 0.0
            or altura_sin_rio(*coord_izq) < 0.0
            or altura_sin_rio(*coord_der) < 0.0
        ):
            break

        izquierdo = bm.verts.new((coord_izq[0], coord_izq[1], z))
        derecho = bm.verts.new((coord_der[0], coord_der[1], z))
        filas.append((izquierdo, derecho, coord_izq, coord_der))

    for indice in range(len(filas) - 1):
        a_izq, a_der, a_cizq, a_cder = filas[indice]
        b_izq, b_der, b_cizq, b_cder = filas[indice + 1]
        # Redundante con el corte anterior, pero evita dejar una cara
        # cruzando la costa si la rejilla es irregular.
        if any(
            altura_sin_rio(cx, cy) < 0.0
            for cx, cy in (a_cizq, a_cder, b_cizq, b_cder)
        ):
            continue
        cara = bm.faces.new((a_izq, a_der, b_der, b_izq))
        cara.material_index = 0

    # Cabecera: abanico semicircular de agua hacia atrás de la primera
    # fila. `altura_terreno` excava la cuenca del río alrededor de toda la
    # polilínea (extremos redondeados, semiancho 1,6 × ANCHO_RIO), pero la
    # cinta empezaba en una fila recta y dejaba esa cuenca de cabecera sin
    # agua visible ni detectable. El abanico comparte los vértices de la
    # fila 0, tiene el mismo radio que la cinta y mira hacia -forward.
    if filas:
        a_izq, a_der, _, _ = filas[0]
        x0, y0 = PUNTOS_RIO[0]
        x1, y1 = PUNTOS_RIO[1]
        dx = x1 - x0
        dy = y1 - y0
        largo = math.hypot(dx, dy) or 1.0
        fx = dx / largo
        fy = dy / largo
        px = -fy
        py = fx
        z0 = nivel_rio(0.0)
        centro = bm.verts.new((x0, y0, z0))
        segmentos = 10
        arco: list[bmesh.types.BMVert] = [a_izq]
        for k in range(1, segmentos):
            angulo = math.pi * k / segmentos
            dir_x = px * math.cos(angulo) - fx * math.sin(angulo)
            dir_y = py * math.cos(angulo) - fy * math.sin(angulo)
            arco.append(bm.verts.new((x0 + dir_x * ancho, y0 + dir_y * ancho, z0)))
        arco.append(a_der)
        for k in range(len(arco) - 1):
            cara = bm.faces.new((centro, arco[k], arco[k + 1]))
            cara.material_index = 0

    return nuevo_objeto("agua_rio", bm, ["agua_rio"], coleccion)


def datos_puente() -> tuple[float, float, tuple[float, float], tuple[float, float]]:
    """Posición, orientación y altura de la cubierta del puente.

    Devuelve (x, y), (dir_x, dir_y) perpendicular al cauce y la altura
    de la cubierta en cada extremo (h0, h1).
    """
    x, y = punto_rio(RIO_T_PUENTE)
    dt = 0.01
    anterior = punto_rio(RIO_T_PUENTE - dt)
    posterior = punto_rio(RIO_T_PUENTE + dt)
    dx = posterior[0] - anterior[0]
    dy = posterior[1] - anterior[1]
    largo = math.hypot(dx, dy) or 1.0
    # Perpendicular al cauce (eje del puente).
    eje_x = -dy / largo
    eje_y = dx / largo

    mitad = ANCHO_RIO * 1.6 + DESBORDE_PUENTE
    h0 = altura_terreno(x - eje_x * mitad, y - eje_y * mitad)
    h1 = altura_terreno(x + eje_x * mitad, y + eje_y * mitad)
    return (x, y), (eje_x, eje_y), (h0, h1)


def _caja_orientada(
    bm: bmesh.types.BMesh,
    centro: tuple[float, float, float],
    eje: tuple[float, float],
    largo: float,
    ancho: float,
    alto: float,
    material: int,
) -> None:
    """Caja alineada con el eje horizontal (eje) y con base en centro."""
    ex, ey = eje
    px, py = -ey, ex
    hx, hy = ex * largo / 2.0, ey * largo / 2.0
    wx, wy = px * ancho / 2.0, py * ancho / 2.0
    cx, cy, cz = centro
    base = [
        Vector((cx - hx - wx, cy - hy - wy, cz)),
        Vector((cx + hx - wx, cy + hy - wy, cz)),
        Vector((cx + hx + wx, cy + hy + wy, cz)),
        Vector((cx - hx + wx, cy - hy + wy, cz)),
    ]
    crear_prisma(bm, base, alto, material)


def _punto_marco(
    origen: tuple[float, float],
    eje: tuple[float, float],
    avance: float,
    lateral: float,
) -> tuple[float, float]:
    """Punto (x, y) del marco del puente: avance sobre el eje y desvío lateral."""
    ex, ey = eje
    return (
        origen[0] + ex * avance - ey * lateral,
        origen[1] + ey * avance + ex * lateral,
    )


def _s_union_rampa() -> float:
    """Avance del borde exterior de la cubierta donde empalma la rampa."""
    largo_total = 2.0 * (ANCHO_RIO * 1.6 + DESBORDE_PUENTE)
    separacion_tablon = largo_total / NUM_TRAMOS_PUENTE / NUM_TABLONES_TRAMO
    largo_tablon = separacion_tablon * 0.82
    return largo_total / 2.0 - (separacion_tablon - largo_tablon) / 2.0


def en_corredor_puente(x: float, y: float, margen: float) -> bool:
    """Indica si (x, y) cae en el corredor del puente con el margen dado.

    El corredor cubre cubierta y rampas: |lat| <= semiancho + margen y
    |avance| <= extremo exterior + margen. Se usa para no sembrar
    vegetación que atraviese la madera.
    """
    (origen_x, origen_y), eje, _ = datos_puente()
    ex, ey = eje
    dx, dy = x - origen_x, y - origen_y
    avance = dx * ex + dy * ey
    lateral = -dx * ey + dy * ex
    extremo = _s_union_rampa() + LARGO_RAMPA
    return (
        abs(avance) <= extremo + margen
        and abs(lateral) <= ANCHO_PUENTE / 2.0 + margen
    )


def _cota_exterior_rampa(
    origen: tuple[float, float],
    eje: tuple[float, float],
    lado: float,
    s_exterior: float,
) -> float:
    """Cota del borde exterior de una rampa, adaptada al terreno real.

    Se toma el terreno más bajo del borde exterior (varios puntos a lo
    ancho e inmediatamente por fuera) y se entierra la rampa
    `ENTIERRO_RAMPA`: así el terreno siempre cubre el canto exterior y
    la rampa emerge de forma continua al subir hacia la cubierta.
    """
    alturas: list[float] = []
    for desvio in (0.0, 0.15):
        avance = s_exterior + lado * desvio
        for fraccion in (-0.5, -0.25, 0.0, 0.25, 0.5):
            x, y = _punto_marco(origen, eje, avance, fraccion * ANCHO_PUENTE)
            alturas.append(altura_terreno(x, y))
    return min(alturas) - ENTIERRO_RAMPA


def _base_rampa(
    origen: tuple[float, float],
    eje: tuple[float, float],
    s_union: float,
    s_exterior: float,
) -> float:
    """Cota de la base de la rampa, por debajo de todo su terreno."""
    alturas: list[float] = []
    for indice in range(9):
        avance = s_union + (s_exterior - s_union) * indice / 8.0
        for lateral in (-ANCHO_PUENTE / 2.0, 0.0, ANCHO_PUENTE / 2.0):
            x, y = _punto_marco(origen, eje, avance, lateral)
            alturas.append(altura_terreno(x, y))
    return min(alturas) - HUNDIMIENTO_BASE_RAMPA


def _prisma_rampa(
    bm: bmesh.types.BMesh,
    origen: tuple[float, float],
    eje: tuple[float, float],
    s_union: float,
    s_exterior: float,
    z_union: float,
    z_exterior: float,
    z_base: float,
    material: int = 0,
) -> None:
    """Cuña maciza de la rampa: base plana y cara superior inclinada."""
    semiancho = ANCHO_PUENTE / 2.0

    def vertice(avance: float, lateral: float, z: float) -> bmesh.types.BMVert:
        x, y = _punto_marco(origen, eje, avance, lateral)
        return bm.verts.new((x, y, z))

    b_izq_union = vertice(s_union, -semiancho, z_base)
    b_izq_ext = vertice(s_exterior, -semiancho, z_base)
    b_der_ext = vertice(s_exterior, semiancho, z_base)
    b_der_union = vertice(s_union, semiancho, z_base)
    t_izq_union = vertice(s_union, -semiancho, z_union)
    t_izq_ext = vertice(s_exterior, -semiancho, z_exterior)
    t_der_ext = vertice(s_exterior, semiancho, z_exterior)
    t_der_union = vertice(s_union, semiancho, z_union)
    caras = [
        bm.faces.new((b_izq_union, b_izq_ext, b_der_ext, b_der_union)),
        bm.faces.new((t_izq_union, t_izq_ext, t_der_ext, t_der_union)),
        bm.faces.new((b_izq_union, b_izq_ext, t_izq_ext, t_izq_union)),
        bm.faces.new((b_der_ext, b_der_union, t_der_union, t_der_ext)),
        bm.faces.new((b_izq_union, b_der_union, t_der_union, t_izq_union)),
        bm.faces.new((b_izq_ext, b_der_ext, t_der_ext, t_izq_ext)),
    ]
    for cara in caras:
        cara.material_index = material
    bmesh.ops.recalc_face_normals(bm, faces=caras)


def _barandilla_rampa(
    bm: bmesh.types.BMesh,
    origen: tuple[float, float],
    eje: tuple[float, float],
    s_union: float,
    s_exterior: float,
    z_union: float,
    z_exterior: float,
    lado: float,
    material: int = 0,
) -> None:
    """Barandilla maciza que sigue la pendiente de la rampa.

    Mismo grosor, altura y desvío lateral que las barandillas de la
    cubierta, de modo que en la unión ambas quedan a ras.
    """
    centro = lado * (ANCHO_PUENTE / 2.0 - GROSOR_BARANDILLA / 2.0)
    lat_izq = centro - GROSOR_BARANDILLA / 2.0
    lat_der = centro + GROSOR_BARANDILLA / 2.0

    def vertice(avance: float, lateral: float, z: float) -> bmesh.types.BMVert:
        x, y = _punto_marco(origen, eje, avance, lateral)
        return bm.verts.new((x, y, z))

    b_izq_union = vertice(s_union, lat_izq, z_union)
    b_der_union = vertice(s_union, lat_der, z_union)
    b_izq_ext = vertice(s_exterior, lat_izq, z_exterior)
    b_der_ext = vertice(s_exterior, lat_der, z_exterior)
    t_izq_union = vertice(s_union, lat_izq, z_union + ALTURA_BARANDILLA)
    t_der_union = vertice(s_union, lat_der, z_union + ALTURA_BARANDILLA)
    t_izq_ext = vertice(s_exterior, lat_izq, z_exterior + ALTURA_BARANDILLA)
    t_der_ext = vertice(s_exterior, lat_der, z_exterior + ALTURA_BARANDILLA)
    caras = [
        bm.faces.new((b_izq_union, b_der_union, b_der_ext, b_izq_ext)),
        bm.faces.new((t_izq_union, t_der_union, t_der_ext, t_izq_ext)),
        bm.faces.new((b_izq_union, b_izq_ext, t_izq_ext, t_izq_union)),
        bm.faces.new((b_der_ext, b_der_union, t_der_union, t_der_ext)),
        bm.faces.new((b_izq_union, b_der_union, t_der_union, t_izq_union)),
        bm.faces.new((b_izq_ext, b_der_ext, t_der_ext, t_izq_ext)),
    ]
    for cara in caras:
        cara.material_index = material
    bmesh.ops.recalc_face_normals(bm, faces=caras)


def construir_puente(coleccion: bpy.types.Collection) -> list[bpy.types.Object]:
    """Puente en tres tramos, dos apoyos y dos rampas de acceso.

    Las piezas no se unen entre sí para poder romperlas por separado en
    un paso futuro. Cada tramo lleva un piso continuo bajo los tablones
    (3 cm por debajo de su cara superior) para que no haya huecos
    pasantes. En ambos extremos hay una rampa de madera con barandillas
    que baja desde la cubierta hasta el terreno real.
    """
    (x, y), eje, (h0, h1) = datos_puente()
    origen = (x, y)
    largo_total = 2.0 * (ANCHO_RIO * 1.6 + DESBORDE_PUENTE)
    altura_cubierta = max(h0, h1) + 0.20
    cota_tablero = altura_cubierta + GROSOR_TABLON

    objetos: list[bpy.types.Object] = []

    # --- Cubierta: tres tramos con tablones y barandillas ---
    largo_tramo = largo_total / NUM_TRAMOS_PUENTE
    separacion_tablon = largo_tramo / NUM_TABLONES_TRAMO
    largo_tablon = separacion_tablon * 0.82
    # Borde exterior del último tablón: ahí empalma la rampa a ras.
    s_union_rampa = _s_union_rampa()
    for indice_tramo in range(NUM_TRAMOS_PUENTE):
        bm = bmesh.new()
        centro_tramo = -largo_total / 2.0 + (indice_tramo + 0.5) * largo_tramo
        # Piso continuo del tramo: cierra los huecos entre tablones y
        # une los tramos entre sí a 3 cm bajo la cara superior.
        _caja_orientada(
            bm,
            (
                x + eje[0] * centro_tramo,
                y + eje[1] * centro_tramo,
                altura_cubierta,
            ),
            eje,
            largo_tramo,
            ANCHO_PUENTE,
            GROSOR_TABLON - REBAJE_SUELO_PUENTE,
            0,
        )
        for tablon in range(NUM_TABLONES_TRAMO):
            fraccion = (tablon + 0.5) / NUM_TABLONES_TRAMO
            posicion = centro_tramo - largo_tramo / 2.0 + fraccion * largo_tramo
            _caja_orientada(
                bm,
                (x + eje[0] * posicion, y + eje[1] * posicion, altura_cubierta),
                eje,
                largo_tablon,
                ANCHO_PUENTE,
                GROSOR_TABLON,
                0,
            )
        # Barandillas (una a cada lado de la cubierta).
        for lado in (-1.0, 1.0):
            desvio = lado * (ANCHO_PUENTE / 2.0 - GROSOR_BARANDILLA / 2.0)
            px, py = -eje[1], eje[0]
            _caja_orientada(
                bm,
                (
                    x + eje[0] * centro_tramo + px * desvio,
                    y + eje[1] * centro_tramo + py * desvio,
                    cota_tablero,
                ),
                eje,
                largo_tramo * 0.96,
                GROSOR_BARANDILLA,
                ALTURA_BARANDILLA,
                0,
            )
        nombre = f"puente_tramo_{indice_tramo + 1:02d}"
        objetos.append(nuevo_objeto(nombre, bm, ["madera"], coleccion))

    # --- Apoyos verticales en el cauce ---
    for indice, lado in enumerate((-1.0, 1.0), start=1):
        bm = bmesh.new()
        posicion = lado * (ANCHO_RIO * 1.6 - 0.4)
        px, py = -eje[1], eje[0]
        apoyo_x = x + eje[0] * posicion
        apoyo_y = y + eje[1] * posicion
        base_h = altura_terreno(apoyo_x, apoyo_y)
        _caja_orientada(
            bm,
            (apoyo_x, apoyo_y, base_h),
            eje,
            0.55,
            0.55,
            altura_cubierta - base_h + GROSOR_TABLON,
            0,
        )
        objetos.append(
            nuevo_objeto(f"puente_apoyo_{indice:02d}", bm, ["madera"], coleccion)
        )

    # --- Rampas de acceso en ambos extremos ---
    for indice, lado in enumerate((-1.0, 1.0), start=1):
        s_union = lado * s_union_rampa
        s_exterior = lado * (s_union_rampa + LARGO_RAMPA)
        z_exterior = _cota_exterior_rampa(origen, eje, lado, s_exterior)
        z_base = _base_rampa(origen, eje, s_union, s_exterior)
        bm = bmesh.new()
        _prisma_rampa(
            bm,
            origen,
            eje,
            s_union,
            s_exterior,
            cota_tablero,
            z_exterior,
            z_base,
        )
        for lado_lateral in (-1.0, 1.0):
            _barandilla_rampa(
                bm,
                origen,
                eje,
                s_union,
                s_exterior,
                cota_tablero,
                z_exterior,
                lado_lateral,
            )
        objetos.append(
            nuevo_objeto(f"puente_rampa_{indice:02d}", bm, ["madera"], coleccion)
        )

    return objetos


# =====================================================================
# 5. VEGETACIÓN Y ROCAS
# =====================================================================


def _matriz_en(
    x: float, y: float, z: float, giro_z: float, inclinacion: float = 0.0
) -> Matrix:
    """Traslada, inclina hacia fuera (eje Y) y gira alrededor de Z."""
    return (
        Matrix.Translation((x, y, z))
        @ Matrix.Rotation(giro_z, 4, "Z")
        @ Matrix.Rotation(inclinacion, 4, "Y")
    )


def construir_arbol(
    bm: bmesh.types.BMesh,
    x: float,
    y: float,
    escala: float,
    rng: random.Random,
    indice_hoja: int,
) -> None:
    """Añade un árbol de selva: tronco grueso, raíces y copa variada.

    Se elige entre tres tipos de copa para que el bosque no resulte
    repetitivo: frondosa (ancha y aplanada), paraguas y emergente
    (más estrecha y alta).
    """
    z = altura_terreno(x, y) - 0.15
    altura_tronco = (4.6 + rng.uniform(0.0, 2.6)) * escala
    radio_base = (0.40 + rng.uniform(0.0, 0.20)) * escala

    # --- Tronco (material 0: tronco) ---
    crear_cono(
        bm,
        lados=6,
        r_base=radio_base,
        r_top=radio_base * 0.72,
        altura=altura_tronco,
        material=0,
        matriz=Matrix.Translation((x, y, z)),
    )

    # --- Raíces en la base (material 0) ---
    for indice in range(5):
        angulo = indice * (2.0 * math.pi / 5.0) + rng.uniform(-0.3, 0.3)
        largo_raiz = (0.9 + rng.uniform(0.0, 0.7)) * escala
        crear_cono(
            bm,
            lados=4,
            r_base=radio_base * 0.45,
            r_top=0.0,
            altura=largo_raiz,
            material=0,
            matriz=_matriz_en(
                x + math.cos(angulo) * radio_base * 0.7,
                y + math.sin(angulo) * radio_base * 0.7,
                z + 0.05,
                angulo,
                math.radians(76.0 + rng.uniform(-6.0, 6.0)),
            ),
        )

    # --- Copa: tres tipos con capas anchas y aplanadas ---
    tipos_copa = (
        # (radio_base, radio_top, altura, desfase_z)
        ((2.9, 2.1, 1.30, 0.00), (2.3, 1.4, 1.20, 0.85), (1.5, 0.0, 1.30, 1.65)),
        ((3.2, 1.2, 1.60, 0.00), (1.4, 0.0, 1.10, 1.15)),
        ((2.1, 1.5, 1.60, 0.00), (1.6, 0.9, 1.50, 1.20), (1.0, 0.0, 1.50, 2.40)),
    )
    capas = tipos_copa[rng.randrange(len(tipos_copa))]
    for r_base, r_top, alto, desfase in capas:
        variacion = rng.uniform(0.88, 1.12)
        crear_cono(
            bm,
            lados=6,
            r_base=r_base * escala * variacion,
            r_top=r_top * escala * variacion,
            altura=alto * escala * variacion,
            material=indice_hoja,
            matriz=Matrix.Translation(
                (
                    x + rng.uniform(-0.3, 0.3) * escala,
                    y + rng.uniform(-0.3, 0.3) * escala,
                    z + altura_tronco * 0.86 + desfase * escala,
                )
            ),
        )


def construir_helecho(
    bm: bmesh.types.BMesh, x: float, y: float, escala: float, rng: random.Random
) -> None:
    """Helecho: frondas finas e inclinadas alrededor del centro."""
    z = altura_terreno(x, y) - 0.05
    for indice in range(6):
        angulo = indice * (2.0 * math.pi / 6.0) + rng.uniform(-0.4, 0.4)
        largo = (0.8 + rng.uniform(0.0, 0.5)) * escala
        crear_cono(
            bm,
            lados=3,
            r_base=0.14 * escala,
            r_top=0.0,
            altura=largo,
            material=0,
            matriz=_matriz_en(x, y, z, angulo, math.radians(52.0)),
        )


def construir_arbusto(
    bm: bmesh.types.BMesh, x: float, y: float, escala: float, rng: random.Random
) -> None:
    """Arbusto: bola baja de low-poly asentada en el terreno."""
    z = altura_terreno(x, y) - 0.12 * escala
    crear_bola(
        bm,
        radio=0.75 * escala,
        material=0,
        matriz=(
            Matrix.Translation((x, y, z))
            @ Matrix.Rotation(rng.uniform(0.0, math.pi), 4, "Z")
            @ Matrix.Diagonal((1.0, 1.0, 0.72, 1.0))
        ),
    )


def construir_maleza(
    bm: bmesh.types.BMesh, x: float, y: float, escala: float, rng: random.Random
) -> None:
    """Mata de hierba: tres briznas cortas y finas."""
    z = altura_terreno(x, y) - 0.03
    for indice in range(3):
        angulo = rng.uniform(0.0, 2.0 * math.pi)
        desvio = 0.12 * escala
        crear_cono(
            bm,
            lados=3,
            r_base=0.11 * escala,
            r_top=0.0,
            altura=(0.35 + rng.uniform(0.0, 0.3)) * escala,
            material=0,
            matriz=_matriz_en(
                x + math.cos(angulo) * desvio,
                y + math.sin(angulo) * desvio,
                z,
                angulo,
                math.radians(rng.uniform(5.0, 22.0)),
            ),
        )


def construir_roca(
    bm: bmesh.types.BMesh,
    x: float,
    y: float,
    escala: float,
    rng: random.Random,
    material: int,
) -> None:
    """Roca irregular, medio hundida en el terreno."""
    z = altura_terreno(x, y) - 0.30 * escala
    crear_bola(
        bm,
        radio=1.0 * escala,
        material=material,
        matriz=(
            Matrix.Translation((x, y, z))
            @ Matrix.Rotation(rng.uniform(0.0, 2.0 * math.pi), 4, "Z")
            @ Matrix.Rotation(rng.uniform(-0.3, 0.3), 4, "X")
            @ Matrix.Diagonal(
                (
                    rng.uniform(0.7, 1.4),
                    rng.uniform(0.7, 1.4),
                    rng.uniform(0.45, 0.8),
                    1.0,
                )
            )
        ),
    )


def construir_tronco(
    bm: bmesh.types.BMesh, x: float, y: float, escala: float, rng: random.Random
) -> None:
    """Tronco caído yated horizontal sobre el suelo."""
    z = altura_terreno(x, y) + 0.22 * escala
    largo = (2.6 + rng.uniform(0.0, 1.8)) * escala
    angulo = rng.uniform(0.0, 2.0 * math.pi)
    radio = 0.30 * escala
    crear_cono(
        bm,
        lados=6,
        r_base=radio,
        r_top=radio * 0.8,
        altura=largo,
        material=0,
        matriz=(
            Matrix.Translation((x, y, z))
            @ Matrix.Rotation(angulo, 4, "Z")
            @ Matrix.Rotation(math.radians(90.0), 4, "Y")
            @ Matrix.Translation((0.0, 0.0, -largo / 2.0))
        ),
    )


def construir_raices(
    bm: bmesh.types.BMesh, x: float, y: float, escala: float, rng: random.Random
) -> None:
    """Racimo de raíces aflorando en el suelo."""
    z = altura_terreno(x, y) - 0.10
    for indice in range(4):
        angulo = indice * (2.0 * math.pi / 4.0) + rng.uniform(-0.4, 0.4)
        crear_cono(
            bm,
            lados=4,
            r_base=0.22 * escala,
            r_top=0.0,
            altura=(0.7 + rng.uniform(0.0, 0.6)) * escala,
            material=0,
            matriz=_matriz_en(
                x + math.cos(angulo) * 0.3 * escala,
                y + math.sin(angulo) * 0.3 * escala,
                z,
                angulo,
                math.radians(55.0),
            ),
        )


def dentro_de_claro(x: float, y: float) -> bool:
    """Indica si el punto cae dentro de alguno de los claros."""
    for cx, cy, radio in CLAROS:
        if math.hypot(x - cx, y - cy) < radio:
            return True
    return False


def distancia_al_puente(x: float, y: float) -> float:
    """Distancia al centro del puente."""
    (px, py), _, _ = datos_puente()
    return math.hypot(x - px, y - py)


def lugar_valido(
    x: float,
    y: float,
    altura_minima: float,
    margen_rio: float,
    margen_camino: float,
    respetar_claros: bool,
) -> bool:
    """Comprueba que el punto sirve para situar un elemento."""
    theta = math.atan2(y, x)
    if math.hypot(x, y) > radio_isla(theta) * 0.93:
        return False
    if altura_terreno(x, y) < altura_minima:
        return False
    if pendiente(x, y) > PENDIENTE_MAXIMA:
        return False
    if distancia_al_rio(x, y)[0] < ANCHO_RIO * 1.6 + margen_rio:
        return False
    if distancia_a_camino(x, y) < ANCHO_CAMINO + margen_camino:
        return False
    if respetar_claros and dentro_de_claro(x, y):
        return False
    return True


def distribuir(
    cantidad: int,
    rng: random.Random,
    altura_minima: float,
    margen_rio: float,
    margen_camino: float,
    respetar_claros: bool,
    separacion: float = 0.0,
    margen_puente: float = 0.0,
) -> list[tuple[float, float]]:
    """Rechazo simple con semilla para repartir elementos por la isla."""
    puntos: list[tuple[float, float]] = []
    intentos_max = cantidad * INTENTOS_MULTIPLICADOR
    limite = RADIO_ISLA + AMPLITUD_COSTA
    intentos = 0
    while len(puntos) < cantidad and intentos < intentos_max:
        intentos += 1
        x = rng.uniform(-limite, limite)
        y = rng.uniform(-limite, limite)
        if not lugar_valido(
            x, y, altura_minima, margen_rio, margen_camino, respetar_claros
        ):
            continue
        if separacion > 0.0:
            if any(
                math.hypot(x - px, y - py) < separacion for px, py in puntos
            ):
                continue
        if margen_puente > 0.0 and distancia_al_puente(x, y) < margen_puente:
            continue
        puntos.append((x, y))
    return puntos


# =====================================================================
# 6. ENSAMBLAJE, EXPORTACIÓN E INFORME
# =====================================================================


def limpiar_escena() -> None:
    """Vacía la escena para que el resultado sea reproducible."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def contar_triangulos() -> int:
    """Triángulos de todos los mallas de la escena."""
    total = 0
    for malla in bpy.data.meshes:
        total += len(malla.loop_triangles)
    return total


def ensamblar(rng: random.Random) -> dict[str, object]:
    """Construye todos los elementos y devuelve el recuento por tipo."""
    terreno = nueva_coleccion("01_terreno")
    agua = nueva_coleccion("02_agua")
    puente = nueva_coleccion("03_puente")
    arboles = nueva_coleccion("04_arboles")
    vegetacion = nueva_coleccion("05_vegetacion")
    rocas = nueva_coleccion("06_rocas")

    # --- Terreno, mar y río ---
    construir_terreno(terreno)
    construir_agua(agua)
    construir_rio(agua)

    # --- Puente (piezas independientes) ---
    construir_puente(puente)

    # --- Árboles decorativos, agrupados en un solo objeto ---
    puntos_arboles = distribuir(
        NUM_ARBOLES,
        rng,
        ALTURA_MINIMA_ARBOL,
        margen_rio=2.5,
        margen_camino=1.5,
        respetar_claros=True,
        separacion=SEPARACION_ARBOL,
        margen_puente=6.0,
    )
    bm_arboles = bmesh.new()
    arboles_construidos = 0
    for indice, (x, y) in enumerate(puntos_arboles):
        escala = rng.uniform(0.8, 1.35)
        indice_hoja = 1 + (indice % 3)  # hoja_1, hoja_2 y hoja_3
        if en_corredor_puente(x, y, DESPEJE_ARBOL_PUENTE):
            # Se construye en un bmesh de descarte para consumir el mismo
            # azar y no desplazar la vegetación del resto de la isla.
            descarte = bmesh.new()
            construir_arbol(descarte, x, y, escala, rng, indice_hoja)
            descarte.free()
            continue
        construir_arbol(bm_arboles, x, y, escala, rng, indice_hoja)
        arboles_construidos += 1
    nuevo_objeto(
        "arboles_decorativos",
        bm_arboles,
        ["tronco", "hoja_1", "hoja_2", "hoja_3"],
        arboles,
    )

    # --- Árboles que podrán caer: objetos independientes ---
    puntos_caibles = distribuir(
        NUM_ARBOLES_CAIBLES,
        rng,
        ALTURA_MINIMA_ARBOL,
        margen_rio=3.5,
        margen_camino=3.0,
        respetar_claros=True,
        separacion=SEPARACION_ARBOL_CAIBLE,
        margen_puente=8.0,
    )
    for indice, (x, y) in enumerate(puntos_caibles, start=1):
        bm = bmesh.new()
        construir_arbol(bm, x, y, rng.uniform(1.1, 1.5), rng, 1 + (indice % 3))
        nuevo_objeto(
            f"arbol_caidible_{indice:02d}",
            bm,
            ["tronco", "hoja_1", "hoja_2", "hoja_3"],
            arboles,
        )

    # --- Helechos y arbustos (decoración agrupada) ---
    bm_helechos = bmesh.new()
    for x, y in distribuir(
        NUM_HELECHOS,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=1.5,
        margen_camino=0.8,
        respetar_claros=True,
        separacion=0.8,
    ):
        escala = rng.uniform(0.7, 1.3)
        if en_corredor_puente(x, y, DESPEJE_HELECHO_PUENTE):
            descarte = bmesh.new()
            construir_helecho(descarte, x, y, escala, rng)
            descarte.free()
            continue
        construir_helecho(bm_helechos, x, y, escala, rng)
    nuevo_objeto("helechos_decorativos", bm_helechos, ["helecho"], vegetacion)

    bm_arbustos = bmesh.new()
    for x, y in distribuir(
        NUM_ARBUSTOS,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=1.5,
        margen_camino=1.0,
        respetar_claros=True,
        separacion=1.4,
    ):
        escala = rng.uniform(0.6, 1.4)
        if en_corredor_puente(x, y, DESPEJE_ARBUSTO_PUENTE):
            descarte = bmesh.new()
            construir_arbusto(descarte, x, y, escala, rng)
            descarte.free()
            continue
        construir_arbusto(bm_arbustos, x, y, escala, rng)
    nuevo_objeto("arbustos_decorativos", bm_arbustos, ["arbusto"], vegetacion)

    # --- Maleza: también en los claros y junto a los caminos ---
    bm_maleza = bmesh.new()
    for x, y in distribuir(
        NUM_MALEZA,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=1.0,
        margen_camino=0.0,
        respetar_claros=False,
        separacion=0.35,
    ):
        escala = rng.uniform(0.7, 1.4)
        if en_corredor_puente(x, y, DESPEJE_MALEZA_PUENTE):
            descarte = bmesh.new()
            construir_maleza(descarte, x, y, escala, rng)
            descarte.free()
            continue
        construir_maleza(bm_maleza, x, y, escala, rng)
    nuevo_objeto("maleza_decorativa", bm_maleza, ["maleza"], vegetacion)

    # --- Raíces y troncos decorativos ---
    bm_raices = bmesh.new()
    for x, y in distribuir(
        NUM_RAICES,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=2.0,
        margen_camino=1.0,
        respetar_claros=True,
        separacion=2.0,
    ):
        construir_raices(bm_raices, x, y, rng.uniform(0.7, 1.3), rng)
    nuevo_objeto("raices_decorativas", bm_raices, ["tronco"], vegetacion)

    bm_troncos = bmesh.new()
    for x, y in distribuir(
        NUM_TRONCOS,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=2.5,
        margen_camino=2.0,
        respetar_claros=True,
        separacion=6.0,
        margen_puente=7.0,
    ):
        construir_tronco(bm_troncos, x, y, rng.uniform(0.8, 1.3), rng)
    nuevo_objeto("troncos_decorativos", bm_troncos, ["tronco"], vegetacion)

    # --- Rocas decorativas, agrupadas ---
    bm_rocas = bmesh.new()
    for x, y in distribuir(
        NUM_ROCAS,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=1.0,
        margen_camino=0.5,
        respetar_claros=False,
        separacion=2.5,
    ):
        construir_roca(bm_rocas, x, y, rng.uniform(0.4, 1.1), rng, 0)
    nuevo_objeto("rocas_decorativas", bm_rocas, ["roca"], rocas)

    # --- Rocas obstáculo: objetos independientes ---
    puntos_obstaculo = distribuir(
        NUM_ROCAS_OBSTACULO,
        rng,
        ALTURA_MINIMA_PLANTA,
        margen_rio=2.0,
        margen_camino=2.5,
        respetar_claros=True,
        separacion=SEPARACION_ROCA_GRANDE,
        margen_puente=7.0,
    )
    for indice, (x, y) in enumerate(puntos_obstaculo, start=1):
        bm = bmesh.new()
        construir_roca(bm, x, y, rng.uniform(1.5, 2.6), rng, 0)
        nuevo_objeto(f"roca_obstaculo_{indice:02d}", bm, ["roca"], rocas)

    return {
        "arboles": arboles_construidos,
        "arboles_caibles": len(puntos_caibles),
        "rocas_obstaculo": len(puntos_obstaculo),
    }


def altura_caja(objeto: bpy.types.Object) -> float:
    """Dimensión vertical (eje Z de Blender) de la malla del objeto.

    Se usa como altura del sólido: en las rocas es su altura real y en
    las piezas del puente, el grosor vertical de la pieza (no la altura
    a la que está situada).
    """
    vertices = objeto.data.vertices
    if not vertices:
        return 0.0
    z_min = min(vertice.co.z for vertice in vertices)
    z_max = max(vertice.co.z for vertice in vertices)
    return z_max - z_min


def asignar_propiedades() -> None:
    """Marca todos los objetos con colision, tipo y altura.

    Estas propiedades personalizadas de Blender se exportan al GLB con
    export_extras=True y Three.js las recibe en object.userData. Si un
    objeto nuevo no tiene regla definida, el script falla en lugar de
    exportarlo sin propiedades.
    """
    for objeto in bpy.data.objects:
        if objeto.type != "MESH":
            continue
        datos = PROPIEDADES.get(objeto.name)
        if datos is None:
            for prefijo, colision, tipo, altura in PROPIEDADES_PREFIJO:
                if objeto.name.startswith(prefijo):
                    datos = (colision, tipo, altura)
                    break
        if datos is None:
            raise ValueError(f"Objeto sin propiedades definidas: {objeto.name}")
        colision, tipo, altura = datos
        if altura is None:
            altura = altura_caja(objeto)
        objeto["colision"] = colision
        objeto["tipo"] = tipo
        objeto["altura"] = round(altura, 3)


def exportar(ruta: Path) -> None:
    """Exporta la escena completa a GLB."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(ruta),
        export_format="GLB",
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=False,
        export_yup=True,
        # Sin esto, las propiedades personalizadas no llegan al GLB.
        export_extras=True,
    )


def informe(ruta: Path, recuentos: dict[str, object]) -> None:
    """Imprime el resumen de lo generado."""
    triangulos = contar_triangulos()
    objetos = [o for o in bpy.data.objects if o.type == "MESH"]
    vertices = sum(len(o.data.vertices) for o in objetos)
    tamano = ruta.stat().st_size if ruta.exists() else 0

    print("")
    print("=" * 62)
    print("INFORME DEL ESCENARIO JUNGLA")
    print("=" * 62)
    print(f"Archivo exportado : {ruta}")
    print(f"Tamaño            : {tamano / 1024:.1f} KiB ({tamano} bytes)")
    print(f"Objetos           : {len(objetos)}")
    print(f"Vértices          : {vertices}")
    print(f"Triángulos        : {triangulos}")
    print(f"Materiales        : {len(bpy.data.materials)}")
    print(f"Colecciones       : {len(bpy.data.collections)}")
    print("-" * 62)
    print(f"Árboles decorativos agrupados : {recuentos['arboles']}")
    print(f"Árboles caíbles (independ.)   : {recuentos['arboles_caibles']}")
    print(f"Rocas obstáculo (independ.)   : {recuentos['rocas_obstaculo']}")
    print("-" * 62)
    print("Objetos:")
    for objeto in sorted(objetos, key=lambda o: o.name):
        tris = len(objeto.data.loop_triangles)
        # Acceder a las tres propiedades obliga a que todas estén puestas.
        colision = objeto["colision"]
        tipo = objeto["tipo"]
        altura = objeto["altura"]
        print(
            f"  - {objeto.name:32s} {tris:7d} triángulos"
            f"   colision={str(colision):5s} tipo={tipo:16s} altura={altura}"
        )
    print("=" * 62)
    print("")


def main() -> None:
    """Genera el escenario completo y lo exporta."""
    limpiar_escena()
    rng = random.Random(SEMILLA)
    recuentos = ensamblar(rng)
    asignar_propiedades()

    # Recalcular triángulos antes del informe.
    for objeto in bpy.data.objects:
        if objeto.type == "MESH":
            objeto.data.calc_loop_triangles()

    exportar(RUTA_SALIDA)
    informe(RUTA_SALIDA, recuentos)


main()
