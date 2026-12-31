"""Genera catalogo.json (público) y catalogo.privado.json (costos y proveedores).

La categoría no se adivina aquí: se guarda a qué colecciones pertenece cada producto en
data/mapa-categorias.json, y server/jarvis/categorias.js lo ubica en el árbol de la tienda.

Los datos de proveedores (nombres, URLs, márgenes) llegan por variables de
entorno: secretos de GitHub Actions o un archivo .env local. Nunca se escriben
en este archivo, porque el repositorio y el sitio son públicos.
"""
import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from urllib.parse import quote

import encuadre

RAIZ = os.path.dirname(os.path.abspath(__file__))
DIR_IMG = os.path.join(RAIZ, "img", "g")
MIN_POR_PROVEEDOR = 50  # menos productos = algo falló; no se sobrescribe el catálogo
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

# Palabras clave de marca. Se buscan como palabras completas (nunca como pedazo de otra palabra:
# "la" no debe encontrarse dentro de "blanca"). Los espacios aceptan también guion o nada ("off-white", "offwhite").
MARCAS_CONOCIDAS = [
    ("Hugo Boss", ["hugo boss", "boss"]),
    ("Lacoste", ["lacoste"]),
    ("Tommy Hilfiger", ["tommy hilfiger", "tommy"]),
    ("Psycho Bunny", ["psycho bunny", "psycho"]),
    ("Diesel", ["diesel"]),
    ("Monastery", ["monastery"]),
    ("Amiri", ["amiri"]),
    ("Balenciaga", ["balenciaga"]),
    ("Off-White", ["off white"]),
    ("Palm Angels", ["palm angels"]),
    ("Nike", ["nike", "jordan"]),
    ("Adidas", ["adidas"]),
    ("New Era", ["new era", "59fifty", "9fifty", "9forty", "39thirty"]),
    ("Goorin Bros", ["goorin"]),
    ("Louis Vuitton", ["louis vuitton"]),
    ("Gucci", ["gucci"]),
    ("Burberry", ["burberry"]),
    ("Prada", ["prada"]),
    ("Polo Ralph Lauren", ["ralph lauren", "polo ralph"]),
    ("Arc'teryx", ["arcteryx", "arc teryx", "arc'teryx"]),
    ("The North Face", ["north face", "tnf"]),
    ("Dsquared2", ["dsquared2", "dsquared", "dsquar2"]),
    ("Calvin Klein", ["calvin klein"]),
    ("Armani", ["armani", "emporio armani"]),
    ("Versace", ["versace"]),
    ("Dior", ["dior"]),
    ("Chanel", ["chanel"]),
    ("Carolina Herrera", ["carolina herrera"]),
    ("Paco Rabanne", ["paco rabanne", "rabanne"]),
    ("Jean Paul Gaultier", ["jean paul gaultier", "gaultier", "jpg"]),
    ("Yves Saint Laurent", ["yves saint laurent", "ysl"]),
    ("Tom Ford", ["tom ford"]),
    ("Creed", ["creed"]),
    ("Valentino", ["valentino"]),
    ("Givenchy", ["givenchy"]),
    ("Montblanc", ["montblanc", "mont blanc"]),
    ("Azzaro", ["azzaro"]),
    ("Dolce & Gabbana", ["dolce gabbana", "dolce & gabbana", "d&g"]),
    ("Bvlgari", ["bvlgari", "bulgari"]),
    ("Lattafa", ["lattafa"]),
    ("Xerjoff", ["xerjoff"]),
    ("Maison Margiela", ["margiela"]),
    ("Puma", ["puma"]),
    ("New Balance", ["new balance"]),
    ("Under Armour", ["under armour"]),
    ("On Running", ["on running", "on cloud"]),
    ("Stüssy", ["stussy", "stüssy"]),
    ("Carhartt", ["carhartt"]),
    ("Essentials", ["fear of god", "essentials"]),
    ("Chrome Hearts", ["chrome hearts"]),
    ("Moncler", ["moncler"]),
    ("Stone Island", ["stone island"]),
    # Casas de perfume y sus líneas más conocidas (el nombre de la línea suele ir antes que la casa)
    ("Le Labo", ["le labo"]),
    ("Moschino", ["moschino"]),
    ("Armaf", ["armaf"]),
    ("Kayali", ["kayali"]),
    ("Paris Hilton", ["paris hilton"]),
    ("Ariana Grande", ["ariana grande"]),
    ("Victoria's Secret", ["victoria's secret", "victorias secret"]),
    ("Antonio Banderas", ["antonio banderas"]),
    ("Al Haramain", ["al haramain"]),
    ("Afnan", ["afnan"]),
    ("Perry Ellis", ["perry ellis"]),
    ("Rasasi", ["rasasi"]),
    ("Maison Alhambra", ["maison alhambra"]),
    ("Bharara", ["bharara", "baharara"]),
]
# Líneas de perfume: solo cuentan en la categoría Perfumes (en ropa "Phantom" u "Odyssey" son otra cosa).
MARCAS_SOLO_PERFUMES = [
    ("Armaf", ["club de nuit", "odyssey"]),
    ("Afnan", ["9pm"]),
    ("Rasasi", ["hawas"]),
    ("Lattafa", ["yara", "asad", "khamrah"]),
    ("Armani", ["acqua di gio", "stronger with you"]),
    ("Paco Rabanne", ["one million", "1 million", "invictus", "phantom"]),
    ("Dior", ["sauvage"]),
]
# Si un perfume no trae casa reconocible no se presenta como producción propia.
MARCA_PERFUME_DESCONOCIDA = "Otras casas"
# Ligas y equipos: solo identifican New Era en gorras. "NY" y "LA" no se usan: en español "LA" es
# un artículo ("Gorra LA FE") y en ropa son solo un estampado.
MARCAS_SOLO_GORRAS = [
    ("New Era", ["mlb", "nba", "nfl", "yankees", "dodgers", "lakers", "bulls", "red sox", "white sox", "mets", "cubs", "raiders"]),
    ("KTM", ["ktm"]),
]
MARCA_PROPIA = "Edición Samarian Jelly"


def _cargar_exclusiones():
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "exclusiones.json"), encoding="utf-8") as f:
            return set(json.load(f).get("gorras_marca_terceros", []))
    except (OSError, ValueError):
        return set()


GORRAS_EXCLUIDAS = _cargar_exclusiones()


def _patron_marca(clave):
    partes = [re.escape(p) for p in clave.lower().split()]
    return re.compile(r"(?<![\w&'])" + r"[\s\-]*".join(partes) + r"(?![\w&'])", re.I)


_MARCAS = [(nombre, [_patron_marca(k) for k in claves]) for nombre, claves in MARCAS_CONOCIDAS]
_MARCAS_GORRAS = [(nombre, [_patron_marca(k) for k in claves]) for nombre, claves in MARCAS_SOLO_GORRAS]
_MARCAS_PERFUMES = [(nombre, [_patron_marca(k) for k in claves]) for nombre, claves in MARCAS_SOLO_PERFUMES]

PALABRAS_URBANO = ["oversize", "cargo", "street", "urban", "hoodie", "buzo", "gorra", "cap", "tenis", "sneaker", "baggy", "acid", "estampad", "snapback", "trucker"]
PALABRAS_CLASICO = ["polo", "lino", "oxford", "camisa", "perfume", "locion", "fragancia", "elegante", "clasic", "formal", "mocasin", "reloj"]
CATEGORIAS_DEPORTIVAS = {"Sudadera Deportiva", "Conjuntos Deportivos", "Licras", "Ropa Deportiva"}


def cargar_env():
    ruta = os.path.join(RAIZ, ".env")
    if not os.path.exists(ruta):
        return
    with open(ruta, encoding="utf-8") as f:
        for linea in f:
            linea = linea.strip()
            if not linea or linea.startswith("#") or "=" not in linea:
                continue
            clave, valor = linea.split("=", 1)
            os.environ.setdefault(clave.strip(), valor.strip())


def env(clave, defecto=None):
    valor = os.environ.get(clave) or defecto
    if not valor:
        raise SystemExit(f"Falta la variable de entorno {clave}")
    return valor


CLAVES_OBLIGATORIAS = ["PROV_ROPA_NOMBRE", "PROV_ROPA_URL", "PROV_ROPA_MARGEN", "PROV_GORRAS_NOMBRE", "PROV_GORRAS_API", "PROV_GORRAS_WEB"]


def config():
    faltan = [k for k in CLAVES_OBLIGATORIAS if not os.environ.get(k)]
    if faltan:  # todas de una vez, para no descubrirlas corrida por corrida (solo nombres, nunca valores)
        raise SystemExit("No se puede actualizar el catálogo. Faltan estas claves (en GitHub: Settings > Secrets and variables > Actions; en local: archivo .env): " + ", ".join(faltan))
    return {
        "ropa": {
            "nombre": env("PROV_ROPA_NOMBRE"),
            "url": env("PROV_ROPA_URL").rstrip("/"),
            "margen": float(env("PROV_ROPA_MARGEN")),
            "redondeo": int(env("PROV_ROPA_REDONDEO", "5000")),
            # "1" cuando el dueño confirme los precios de venta de este proveedor
            "precio_confirmado": env("PROV_ROPA_PRECIO_CONFIRMADO", "0") == "1",
        },
        "gorras": {
            "nombre": env("PROV_GORRAS_NOMBRE"),
            "api": env("PROV_GORRAS_API").rstrip("/"),
            "web": env("PROV_GORRAS_WEB").rstrip("/"),
            "precio": int(env("PRECIO_GORRA", "62900")),
            "precio_confirmado": True,
        },
    }


def _primera_marca(texto, tabla):
    """Marca cuya palabra clave aparece primero en el texto (la más a la izquierda)."""
    mejor, pos = None, None
    for nombre, patrones in tabla:
        for p in patrones:
            m = p.search(texto)
            if m and (pos is None or m.start() < pos):
                mejor, pos = nombre, m.start()
    return mejor


def detectar_marca(titulo, tags="", subcat="", categoria=""):
    """El título manda; luego subcategoría y etiquetas. Siglas de equipos solo cuentan en gorras."""
    texto_apostrofe = lambda t: re.sub(r"[’`´]", "'", str(t or ""))
    for texto in (titulo, subcat, tags):
        texto = texto_apostrofe(texto)
        if not texto.strip():
            continue
        marca = _primera_marca(texto, _MARCAS)
        if not marca and categoria == "Gorras":
            marca = _primera_marca(texto, _MARCAS_GORRAS)
        if not marca and categoria == "Perfumes":
            marca = _primera_marca(texto, _MARCAS_PERFUMES)
        if marca:
            return marca
    return MARCA_PERFUME_DESCONOCIDA if categoria == "Perfumes" else MARCA_PROPIA


def clasificar_linea(titulo, categoria, tags=""):
    texto = f"{titulo} {categoria} {tags}".lower()
    if any(p in texto for p in PALABRAS_CLASICO):
        return "clasico"
    return "urbano"


# Género para los selectores Hombre | Mujer de Escarlata y Stay Fit. Orden: palabra explícita en el nombre,
# líneas femeninas conocidas, unisex conocidos, líneas masculinas conocidas; lo desconocido queda "unisex".
_G_HOMBRE_EXPLICITO = re.compile(r"\b(hombre|hombres|caballero|men|man|homme|uomo|him|masculino)\b", re.I)
_G_MUJER_EXPLICITO = re.compile(r"\b(mujer|mujeres|dama|women|woman|femme|donna|her|femenino)\b", re.I)
_G_MUJER = re.compile(r"paradoxe|vanilla freak|whipped pleasure|yum boujee|kayali|yara candy|bubble gum|toy 2 pearl|mod vanilla|mallow madness|la bomba|j.?adore|\bfame\b|fakhar rose|cookie crave|coco mademoiselle|bombshell|berry on top|cool girl|miss dior|beach party|kismet|^ralph\b|good girl|la vie est belle|libre\b|\bidole\b|scandal\b|\byara\b(?! negro| zanzibar)", re.I)
_G_UNISEX = re.compile(r"\btoy 2\b|le labo|santal 33|ombre nomade|ck one|silver mountain|erba pura|amber oud|baccarat|art of universe|untold|fakhar gold", re.I)
_G_HOMBRE = re.compile(r"most wanted|bleu de chanel|blue de chanel|invictus|million|bad boy|polo blue|\beros\b|club de nuit|\b212\b|stronger with you|phantom|fahrenheit|bottled|blue seduction|black xs|aventus|9pm|baharara|luna rossa|myslf|le male|acqua di gio|sauvage|\basad\b|zanzibar|hawas|odyssey|the one for|ch men|l\.?12\.?12", re.I)


def detectar_genero(titulo, subcat="", categoria=""):
    texto = f"{titulo} {subcat}"
    h, m = bool(_G_HOMBRE_EXPLICITO.search(texto)), bool(_G_MUJER_EXPLICITO.search(texto))
    if h != m:
        return "hombre" if h else "mujer"
    if h and m:
        return "unisex"
    if categoria == "Perfumes":
        if _G_MUJER.search(titulo):
            return "mujer"
        if _G_UNISEX.search(titulo):
            return "unisex"
        if _G_HOMBRE.search(titulo):
            return "hombre"
    return "unisex"


def vertical_de(categoria):
    if categoria == "Gorras":
        return "brim"
    if categoria == "Perfumes":
        return "escarlata"
    if categoria in CATEGORIAS_DEPORTIVAS:
        return "stayfit"
    return "samarian"


def calcular_precio(precio_base, margen, redondeo):
    precio = float(precio_base) * margen
    return int(round(precio / redondeo) * redondeo)


def normalizar_categoria(cat_raw, titulo):
    t = f"{cat_raw} {titulo}".lower()
    if any(k in t for k in ["perfume", "locion", "fragancia", "eau de", "parfum"]):
        return "Perfumes"
    if any(k in t for k in ["tenis", "zapato", "sneaker", "calzado", "bota", "mocasin"]):
        return "Calzado"
    if any(k in t for k in ["jean", "pantalon", "cargo", "jogger", "bermuda", "pantaloneta", "short"]):
        return "Pantalones y Jeans"
    if any(k in t for k in ["polo"]):
        return "Polos"
    if any(k in t for k in ["hoodie", "buzo", "chaqueta", "saco", "abrigo"]):
        return "Buzos y Chaquetas"
    if any(k in t for k in ["gorra", "cap", "sombrero"]):
        return "Gorras"
    if any(k in t for k in ["camiseta", "t-shirt", "camisa", "oversize"]):
        return "Camisetas y Camisas"
    return cat_raw.strip().title() if cat_raw else "Accesorios"


def fetch(url, web):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Origin": web,
        "Referer": web + "/",
    })
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read()


def fetch_json(url, web):
    return json.loads(fetch(url, web).decode("utf-8"))


def guardar_imagen(url, web):
    """Copia la imagen al sitio propio (máx. 1000 px, JPEG) para que su URL no delate al proveedor."""
    from io import BytesIO
    from PIL import Image  # pip install pillow

    os.makedirs(DIR_IMG, exist_ok=True)
    nombre = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16] + ".jpg"
    destino = os.path.join(DIR_IMG, nombre)
    # Un archivo diminuto (marcador 1x1 del proveedor) se borra y se vuelve a descargar.
    if os.path.exists(destino) and os.path.getsize(destino) < 2048:
        os.remove(destino)
    if not os.path.exists(destino):
        datos = fetch(url, web)
        if not datos or len(datos) > 15_000_000:
            raise ValueError("imagen inválida")
        img = Image.open(BytesIO(datos))
        if img.mode in ("RGBA", "LA", "P"):
            fondo = Image.new("RGB", img.size, (255, 255, 255))
            fondo.paste(img.convert("RGBA"), mask=img.convert("RGBA").split()[3])
            img = fondo
        if min(img.size) < 300:
            raise ValueError("imagen diminuta")  # sin foto real no se publica el producto
        img = img.convert("RGB")
        img.thumbnail((1000, 1000))
        img.save(destino, "JPEG", quality=82, optimize=True, progressive=True)
    copia_liviana(destino)
    return "img/g/" + nombre


def proporcion(ruta):
    """Ancho / alto de una foto propia: la ficha reserva su espacio antes de que cargue."""
    from PIL import Image

    try:
        with Image.open(os.path.join(os.path.dirname(DIR_IMG), "..", ruta)) as x:
            return round(x.width / x.height, 3)
    except OSError:
        return None


def copia_liviana(origen):
    """Foto de tarjeta en 4:5 (ver encuadre.py)."""
    destino = os.path.join(os.path.dirname(DIR_IMG), "m", os.path.basename(origen)[:-4] + ".webp")
    if encuadre.completa(destino):
        return
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    encuadre.crear(origen, destino)


def terminos_ocultos():
    """Nombres que nunca deben aparecer en el catálogo público (nombres de proveedor y variantes)."""
    extra = os.environ.get("TERMINOS_OCULTOS", "")
    base = [os.environ.get("PROV_ROPA_NOMBRE", ""), os.environ.get("PROV_GORRAS_NOMBRE", "")]
    terminos = [t.strip() for t in base + extra.split(",") if t.strip()]
    return [
        re.compile(r"\s*\b" + r"\s*".join(re.escape(parte) for parte in t.split()) + r"\b\s*", re.I)
        for t in terminos
    ]


def limpiar(texto, patrones):
    for patron in patrones:
        texto = patron.sub(" ", texto)
    return re.sub(r"\s{2,}", " ", texto).strip()


def leer_paginas(cfg, ruta, intentos=3):
    """Lee todas las páginas de una lista de Shopify. Si una página no responde tras varios intentos
    lanza el error: un catálogo cortado a la mitad es peor que no actualizar."""
    pagina, salida = 1, []
    while pagina <= 200:
        for intento in range(intentos):
            try:
                lote = fetch_json(f"{cfg['url']}{ruta}?limit=250&page={pagina}", cfg["url"]).get("products", [])
                break
            except urllib.error.HTTPError as e:
                if e.code == 404 or intento == intentos - 1:
                    raise
            except (OSError, ValueError):
                if intento == intentos - 1:
                    raise
            time.sleep(PAUSA_REINTENTO * (intento + 1))
        if not lote:
            break
        salida += lote
        pagina += 1
    return salida


PAUSA_REINTENTO = float(os.environ.get("PAUSA_REINTENTO", "2"))
RUTA_MAPA = os.path.join("data", "mapa-categorias.json")


def leer_mapa():
    with open(os.path.join(RAIZ, RUTA_MAPA), encoding="utf-8") as f:
        return json.load(f)


def leer_colecciones(cfg, mapa):
    """Pregunta, colección por colección, qué productos tiene. Solo se piden las de la tabla del mapa:
    las que llevan precio en el nombre (camisetas41, oversize47900) son internas del proveedor y no se leen.
    Si una colección falla se conserva lo que ya se sabía de ella: nada cambia de categoría por un error de red."""
    previos = mapa.get("productos", {})
    pertenece, fallidas = {}, []
    for c in mapa["colecciones"]:
        handle = c["handle"]
        try:
            ids = [str(p["id"]) for p in leer_paginas(cfg, f"/collections/{quote(handle)}/products.json")]
        except (OSError, ValueError, KeyError) as e:
            fallidas.append(handle)
            print(f"::warning::No se pudo leer la colección {handle} ({type(e).__name__}); se conserva lo anterior.")
            ids = [pid for pid, suyas in previos.items() if handle in suyas]
        for pid in ids:
            suyas = pertenece.setdefault(pid, [])
            if handle not in suyas:
                suyas.append(handle)
    if len(fallidas) == len(mapa["colecciones"]):
        raise SystemExit("Ninguna colección del proveedor de ropa respondió. No se actualiza el catálogo.")
    return dict(sorted(pertenece.items()))


def leer_ropa(cfg):
    items = []
    vistos = set()
    for prod in leer_paginas(cfg, "/products.json"):
        if prod["id"] in vistos:  # la lista puede repetir un producto si cambia mientras se lee
            continue
        vistos.add(prod["id"])
        variantes = [
            {
                "id": str(v["id"]),
                "talla": v["title"] if v["title"] != "Default Title" else (prod.get("product_type") or "Única"),
                "precio_costo": float(v["price"]),
                "precio_venta": calcular_precio(v["price"], cfg["margen"], cfg["redondeo"]),
                "disponible": v["available"]
            }
            for v in prod.get("variants", []) if v.get("available")
        ]
        imagenes = [img["src"] for img in prod.get("images", [])]
        if not variantes or not imagenes:
            continue

        tags_str = " ".join(prod.get("tags", []))
        cat = normalizar_categoria(prod.get("product_type", ""), prod["title"])
        subcat = prod.get("product_type", "").strip().title() or cat
        items.append({
            "id": str(prod["id"]),
            "marca": detectar_marca(prod["title"], tags_str, subcat, cat),
            "titulo": prod["title"],
            "slug": prod["handle"],
            "alta": str(prod.get("published_at") or "")[:10],
            "categoria": cat,
            "subcategoria": subcat,
            "linea": "urbano" if cat == "Gorras" else clasificar_linea(prod["title"], cat, tags_str),
            "precio_desde": min(v["precio_venta"] for v in variantes),
            "imagen_principal": imagenes[0],
            "galeria": imagenes,
            "variantes": variantes,
            "_proveedor": cfg["nombre"],
            "_combo": False,
            "_precio_confirmado": cfg["precio_confirmado"],
        })
    return items


def altas_conocidas():
    """Fecha en que se vio por primera vez cada producto: el proveedor de gorras no la entrega."""
    altas = {}
    for ruta, saca in (("catalogo.json", lambda p: p), (os.path.join("data", "catalogo-pausado.json"), lambda x: x.get("producto") or {})):
        try:
            with open(os.path.join(RAIZ, ruta), encoding="utf-8") as f:
                for x in json.load(f).get("productos", []):
                    p = saca(x)
                    altas.setdefault(p.get("id"), p.get("alta") or "")
        except (OSError, ValueError):
            pass
    return altas


def leer_gorras(cfg):
    items = []
    ids_vistos = set()
    altas = altas_conocidas()
    hoy = datetime.now(timezone.utc).date().isoformat() if altas else ""

    secciones = fetch_json(f"{cfg['api']}/mostrarCategorias/categorias", cfg["web"])
    for sec in secciones:
        nom_seccion = str(sec.get("nomSeccion") or "General").strip().title()

        for cat_obj in sec.get("categorias", []):
            nom_cat_raw = str(cat_obj.get("nomCategoria") or "")
            # sin etiquetas de mayorista ("1.1", "réplica") en datos públicos
            nom_cat_limpio = re.sub(r"\s*\b(1\.1|r[eé]plica|aaa)\b", "", nom_cat_raw, flags=re.I).strip().title() or "Gorras"
            if not nom_cat_limpio:
                continue

            endpoint = f"{cfg['api']}/mostrarCategorias/productos/{quote(nom_cat_raw)}?limit=500&offset=0&page=1"
            try:
                data = fetch_json(endpoint, cfg["web"])
                productos = data.get("products", []) if isinstance(data, dict) else []
            except Exception:
                continue

            for p in productos:
                pid = str(p.get("idProducto"))
                if not pid or pid in ids_vistos:
                    continue
                stock = int(p.get("stock") or 0)
                img = p.get("imgProducto")
                if stock <= 0 or not img:
                    continue
                try:
                    img_propia = guardar_imagen(img, cfg["web"])
                except Exception:
                    continue

                ids_vistos.add(pid)
                nombre_raw = re.sub(r"\s*\b(1\.1|r[eé]plica|aaa)\b", "", str(p.get("nomProducto") or ""), flags=re.I).strip() or nom_cat_limpio
                ref = p.get("referencia")
                marca = detectar_marca(nombre_raw, nom_seccion, nom_cat_limpio, "Gorras")
                # Política: sin precio ni combo para gorras con marcas registradas de terceros (no originales).
                # Las "importadas" traen logos de equipos y ligas: también quedan fuera de la venta.
                # exclusiones.json: gorras revisadas a ojo con logos o escudos de ligas, clubes o marcas.
                propia = (marca == MARCA_PROPIA and not re.search(r"importad", f"{nombre_raw} {nom_seccion} {nom_cat_limpio}", re.I)
                          and f"esc-{pid}" not in GORRAS_EXCLUIDAS)
                items.append({
                    "id": f"esc-{pid}",
                    "marca": marca,
                    "titulo": f"Gorra {nombre_raw} Ref.{ref}" if ref else f"Gorra {nombre_raw}",
                    "slug": f"gorra-{pid}",
                    "alta": altas.get(f"esc-{pid}", hoy),
                    "categoria": "Gorras",
                    "subcategoria": f"{nom_seccion} · {nom_cat_limpio}",
                    "linea": "urbano",
                    "precio_desde": cfg["precio"],
                    "imagen_principal": img_propia,
                    "galeria": [img_propia],
                    "proporcion": proporcion(img_propia),
                    "variantes": [{
                        "id": pid,
                        "talla": "Talla única · Ajustable",  # el stock del proveedor no se publica
                        "precio_costo": float(p.get("precioU") or 0),  # 0 = costo desconocido (solo va al archivo privado)
                        "precio_venta": cfg["precio"],
                        "disponible": True
                    }],
                    "_proveedor": cfg["nombre"],
                    "_combo": propia,
                    "_precio_confirmado": cfg["precio_confirmado"] and propia,
                })
    return items


def cargar_medios():
    """medios_ia.json: {"<id>": {"imagen_modelo_ia": "...", "imagen_recorte_3d": "...", "modelo_glb": "modelos/<slug>.glb",
    "referencia_fit": {"genero": "hombre|mujer", "estatura": "1,82 m", "talla": "L"}}}"""
    ruta = os.path.join(RAIZ, "medios_ia.json")
    if not os.path.exists(ruta):
        return {}
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def separar_privado(productos, medios):
    """Divide cada producto en su parte pública y la privada (costos, proveedor, precios sin confirmar)."""
    publicos, privados = [], {}
    ocultos = terminos_ocultos()
    for p in productos:
        for campo in ("titulo", "subcategoria", "marca"):
            p[campo] = limpiar(p[campo], ocultos)
        confirmado = p["_precio_confirmado"]
        privados[p["id"]] = {
            "proveedor": p["_proveedor"],
            "gorra_fuera_combo": p["categoria"] == "Gorras" and not p["_combo"],
            "costos": {v["id"]: v["precio_costo"] for v in p["variantes"]},
            "precios_venta": {v["id"]: v["precio_venta"] for v in p["variantes"]},
            "precio_desde": p["precio_desde"],
        }
        medio = medios.get(p["id"], {})
        publicos.append({
            "id": p["id"],
            "marca": p["marca"],
            "titulo": p["titulo"],
            "slug": p["slug"],
            "alta": p.get("alta", ""),
            "categoria": p["categoria"],
            "subcategoria": p["subcategoria"],
            "linea": p["linea"],
            "vertical": vertical_de(p["categoria"]),
            "genero": detectar_genero(p["titulo"], p.get("subcategoria", ""), p["categoria"]),
            "combo": p["_combo"],
            "precio_confirmado": confirmado,
            "precio_desde": p["precio_desde"] if confirmado else None,
            "imagen_principal": p["imagen_principal"],
            "galeria": p["galeria"],
            **({"proporcion": p["proporcion"]} if p.get("proporcion") else {}),
            "imagen_modelo_ia": medio.get("imagen_modelo_ia"),
            "imagen_recorte_3d": medio.get("imagen_recorte_3d"),
            "modelo_glb": medio.get("modelo_glb"),
            # Referencia de fit real de la foto con modelo: {"genero": "hombre", "estatura": "1,82 m", "talla": "L"}
            "referencia_fit": medio.get("referencia_fit") if medio.get("imagen_modelo_ia") else None,  # 3D real (.glb) para gorras Brim y perfumes Escarlata
            "variantes": [
                {
                    "id": v["id"],
                    "talla": v["talla"],
                    "precio_venta": v["precio_venta"] if confirmado else None,
                    "disponible": v["disponible"],
                }
                for v in p["variantes"]
            ],
        })
    return publicos, privados


def guardar_json(ruta, datos):
    with open(os.path.join(RAIZ, ruta), "w", encoding="utf-8", newline="\n") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
        f.write("\n")


def extraer_catalogo():
    cargar_env()
    cfg = config()
    mapa = leer_mapa()
    try:
        ropa = leer_ropa(cfg["ropa"])
    except (OSError, ValueError) as e:  # sin detalles: el registro de GitHub Actions es público
        raise SystemExit(f"El proveedor de ropa no respondió bien ({type(e).__name__} {getattr(e, 'code', '')}). No se actualiza el catálogo.".replace(" )", ")"))
    colecciones = leer_colecciones(cfg["ropa"], mapa)
    try:
        gorras = leer_gorras(cfg["gorras"])
    except (OSError, ValueError) as e:
        raise SystemExit(f"El proveedor de gorras no respondió bien ({type(e).__name__} {getattr(e, 'code', '')}). No se actualiza el catálogo.".replace(" )", ")"))
    for nombre, lote in (("ropa", ropa), ("gorras", gorras)):
        if len(lote) < MIN_POR_PROVEEDOR:
            raise SystemExit(f"Proveedor de {nombre}: solo {len(lote)} productos. No se actualiza el catálogo.")

    publicos, privados = separar_privado(ropa + gorras, cargar_medios())
    actualizado = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    guardar_json("catalogo.json", {
        "actualizado": actualizado,
        "total_productos": len(publicos),
        "reglas_combo": {"gorras": {"unitario": int(env("PRECIO_GORRA", "62900")), "pack_2": int(env("PACK2_GORRAS", "114900")), "pack_3": int(env("PACK3_GORRAS", "159900"))}},
        "productos": publicos,
    })
    guardar_json("catalogo.privado.json", {"actualizado": actualizado, "productos": privados})
    mapa["leido"], mapa["productos"] = actualizado, colecciones
    guardar_json(RUTA_MAPA, mapa)


if __name__ == "__main__":
    extraer_catalogo()
