import json
import urllib.request
from urllib.parse import quote
from datetime import datetime

PROVEEDOR_PUNTO1 = {
    "nombre": "Punto Uno",
    "url": "https://punto1.co",
    "margen": 1.35,
    "redondeo": 5000
}

API_REYMIDAS = "https://svreymidas-6c51da1ac406.herokuapp.com/api"
PRECIO_GORRA = 63000

PALABRAS_URBANO = ["oversize", "cargo", "street", "urban", "hoodie", "buzo", "gorra", "cap", "tenis", "sneaker", "baggy", "acid", "estampad", "snapback", "trucker"]
PALABRAS_CLASICO = ["polo", "lino", "oxford", "camisa", "perfume", "locion", "fragancia", "elegante", "clasic", "formal", "mocasin", "reloj"]

def clasificar_linea(titulo, categoria, tags=""):
    texto = f"{titulo} {categoria} {tags}".lower()
    if any(p in texto for p in PALABRAS_CLASICO):
        return "clasico"
    if any(p in texto for p in PALABRAS_URBANO):
        return "urbano"
    return "urbano"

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

def fetch_json(url, referer="https://reymidascaps.com/"):
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://reymidascaps.com",
        "Referer": referer
    }
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))

def leer_punto1():
    items = []
    pagina = 1
    while True:
        endpoint = f"{PROVEEDOR_PUNTO1['url']}/products.json?limit=250&page={pagina}"
        try:
            data = fetch_json(endpoint, PROVEEDOR_PUNTO1["url"])
            productos = data.get("products", [])
        except Exception:
            break

        if not productos:
            break

        for prod in productos:
            variantes = [
                {
                    "id": str(v["id"]),
                    "talla": v["title"] if v["title"] != "Default Title" else (prod.get("product_type") or "Única"),
                    "precio_costo": float(v["price"]),
                    "precio_venta": calcular_precio(v["price"], PROVEEDOR_PUNTO1["margen"], PROVEEDOR_PUNTO1["redondeo"]),
                    "disponible": v["available"]
                }
                for v in prod.get("variants", []) if v.get("available")
            ]
            if not variantes:
                continue
            imagenes = [img["src"] for img in prod.get("images", [])]
            if not imagenes:
                continue

            cat = normalizar_categoria(prod.get("product_type", ""), prod["title"])
            subcat = prod.get("product_type", "").strip().title() or cat
            items.append({
                "id": str(prod["id"]),
                "proveedor": "Punto Uno",
                "titulo": prod["title"],
                "slug": prod["handle"],
                "categoria": cat,
                "subcategoria": subcat,
                "linea": "urbano" if cat == "Gorras" else clasificar_linea(prod["title"], cat, " ".join(prod.get("tags", []))),
                "precio_desde": min(v["precio_venta"] for v in variantes),
                "imagen_principal": imagenes[0],
                "galeria": imagenes,
                "variantes": variantes
            })
        pagina += 1
    return items

def obtener_categorias_reymidas():
    categorias = []
    for ruta in ["/mostrarCategorias", "/categorias", "/store", "/primer"]:
        try:
            data = fetch_json(API_REYMIDAS + ruta)
            lista = data if isinstance(data, list) else (data.get("categorias") or data.get("categories") or data.get("data") or [])
            for el in lista:
                if isinstance(el, str):
                    categorias.append(el)
                elif isinstance(el, dict):
                    nombre = el.get("nombre") or el.get("nomCategoria") or el.get("categoria") or el.get("name") or el.get("title")
                    if nombre:
                        categorias.append(str(nombre))
            if categorias:
                break
        except Exception:
            continue

    # Respaldo de categorías conocidas de Rey Midas Caps si el listado requiere otra ruta
    respaldo = [
        "Jordan", "Regiones", "Dandy Hats", "31 Hats", "Barbas Hats", "Bass Pro",
        "NY", "LA", "New Era", "Goorin Bros", "Amiri", "Burberry", "Moncler",
        "Chrome Hearts", "Gallery Dept", "Bape", "Supreme", "Off White",
        "Lv", "Gucci", "Dior", "Prada", "Balenciaga", "Fendi", "Versace",
        "Gallo Fino", "Belico", "Junior H", "Peso Pluma", "Natanael Cano",
        "Clemencia", "Ranch", "Animales", "Trucker", "Planas", "Curvas"
    ]
    for c in respaldo:
        if c not in categorias:
            categorias.append(c)
    return list(dict.fromkeys(categorias))

def leer_reymidas():
    items = []
    ids_vistos = set()
    categorias = obtener_categorias_reymidas()
    print(f"Consultando {len(categorias)} categorías en API Rey Midas...")

    for cat in categorias:
        cat_encoded = quote(cat)
        endpoint = f"{API_REYMIDAS}/mostrarCategorias/productos/{cat_encoded}?limit=500&offset=0&page=1"
        try:
            data = fetch_json(endpoint)
            productos = data.get("products", []) if isinstance(data, dict) else []
        except Exception:
            continue

        if not productos:
            continue

        nuevos_cat = 0
        for p in productos:
            pid = str(p.get("idProducto"))
            if pid in ids_vistos:
                continue
            stock = int(p.get("stock") or 0)
            if stock <= 0:
                continue

            img = p.get("imgProducto")
            if not img:
                continue

            ids_vistos.add(pid)
            nuevos_cat += 1
            nombre_raw = str(p.get("nomProducto") or cat).strip()
            ref = p.get("referencia")
            titulo = f"Gorra {nombre_raw} Ref.{ref}" if ref else f"Gorra {nombre_raw}"

            items.append({
                "id": f"rmc-{pid}",
                "proveedor": "Rey Midas Caps",
                "titulo": titulo,
                "slug": f"gorra-{pid}",
                "categoria": "Gorras",
                "subcategoria": cat,
                "linea": "urbano",
                "precio_desde": PRECIO_GORRA,
                "imagen_principal": img,
                "galeria": [img],
                "variantes": [{
                    "id": pid,
                    "talla": f"{cat} · Ajustable ({stock} disp.)",
                    "precio_costo": float(p.get("precioU") or 45000),
                    "precio_venta": PRECIO_GORRA,
                    "disponible": True
                }]
            })
        if nuevos_cat > 0:
            print(f"  + {cat}: {nuevos_cat} gorras agregadas")

    return items

def extraer_catalogo():
    catalogo_final = []

    p1 = leer_punto1()
    print(f"Punto Uno: {len(p1)} productos extraídos.")
    catalogo_final.extend(p1)

    rm = leer_reymidas()
    print(f"Rey Midas Caps TOTAL: {len(rm)} gorras extraídas.")
    catalogo_final.extend(rm)

    salida = {
        "actualizado": datetime.utcnow().isoformat() + "Z",
        "total_productos": len(catalogo_final),
        "reglas_combo": {
            "gorras": {
                "unitario": 63000,
                "pack_2": 110000,
                "pack_3": 150000
            }
        },
        "productos": catalogo_final
    }

    with open("catalogo.json", "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, indent=2)

if __name__ == "__main__":
    extraer_catalogo()
