import json
import urllib.request
from datetime import datetime

PROVEEDORES = [
    {
        "nombre": "Punto Uno",
        "url": "https://punto1.co",
        "tipo": "shopify",
        "margen": 1.35,
        "redondeo": 5000,
        "precio_fijo": None,
        "forzar_categoria": None
    },
    {
        "nombre": "Rey Midas Caps",
        "url": "https://reymidascaps.com",
        "tipo": "auto",  # Detecta Shopify o WooCommerce automáticamente
        "margen": 1.0,
        "redondeo": 1000,
        "precio_fijo": 63000,
        "forzar_categoria": "Gorras"
    }
]

PALABRAS_URBANO = ["oversize", "cargo", "street", "urban", "hoodie", "buzo", "gorra", "cap", "tenis", "sneaker", "baggy", "acid", "estampad", "snapback", "trucker"]
PALABRAS_CLASICO = ["polo", "lino", "oxford", "camisa", "perfume", "locion", "fragancia", "elegante", "clasic", "formal", "mocasin", "reloj"]

def clasificar_linea(titulo, categoria, tags=""):
    texto = f"{titulo} {categoria} {tags}".lower()
    if any(p in texto for p in PALABRAS_CLASICO):
        return "clasico"
    if any(p in texto for p in PALABRAS_URBANO):
        return "urbano"
    return "urbano"

def calcular_precio(precio_base, prov):
    if prov.get("precio_fijo"):
        return int(prov["precio_fijo"])
    precio = float(precio_base) * prov["margen"]
    red = prov["redondeo"]
    return int(round(precio / red) * red)

def normalizar_categoria(cat_raw, titulo, prov):
    if prov.get("forzar_categoria"):
        return prov["forzar_categoria"]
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

def leer_shopify(prov, headers):
    items = []
    pagina = 1
    while True:
        endpoint = f"{prov['url']}/products.json?limit=250&page={pagina}"
        req = urllib.request.Request(endpoint, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                productos = data.get("products", [])
        except Exception:
            break

        if not productos:
            break

        for prod in productos:
            variantes = [
                {
                    "id": str(v["id"]),
                    "talla": v["title"] if v["title"] != "Default Title" else "Única",
                    "precio_costo": float(v["price"]),
                    "precio_venta": calcular_precio(v["price"], prov),
                    "disponible": v["available"]
                }
                for v in prod.get("variants", []) if v.get("available")
            ]
            if not variantes:
                continue
            imagenes = [img["src"] for img in prod.get("images", [])]
            if not imagenes:
                continue

            cat = normalizar_categoria(prod.get("product_type", ""), prod["title"], prov)
            items.append({
                "id": str(prod["id"]),
                "proveedor": prov["nombre"],
                "titulo": prod["title"],
                "slug": prod["handle"],
                "categoria": cat,
                "linea": "urbano" if cat == "Gorras" else clasificar_linea(prod["title"], cat, " ".join(prod.get("tags", []))),
                "precio_desde": min(v["precio_venta"] for v in variantes),
                "imagen_principal": imagenes[0],
                "galeria": imagenes,
                "variantes": variantes
            })
        pagina += 1
    return items

def leer_woocommerce(prov, headers):
    items = []
    pagina = 1
    while True:
        endpoint = f"{prov['url']}/wp-json/wc/store/v1/products?per_page=100&page={pagina}"
        req = urllib.request.Request(endpoint, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                productos = json.loads(resp.read().decode("utf-8"))
        except Exception:
            break

        if not productos or not isinstance(productos, list):
            break

        for prod in productos:
            if not prod.get("is_in_stock", True):
                continue
            imagenes = [img["src"] for img in prod.get("images", []) if img.get("src")]
            if not imagenes:
                continue

            precio_raw = prod.get("prices", {}).get("price", "0")
            precio_num = float(precio_raw) / 100 if len(str(precio_raw)) > 6 else float(precio_raw or 0)
            precio_final = calcular_precio(precio_num, prov)

            cat_raw = prod["categories"][0]["name"] if prod.get("categories") else ""
            cat = normalizar_categoria(cat_raw, prod.get("name", ""), prov)

            items.append({
                "id": str(prod["id"]),
                "proveedor": prov["nombre"],
                "titulo": prod.get("name", "Producto"),
                "slug": prod.get("slug", ""),
                "categoria": cat,
                "linea": "urbano" if cat == "Gorras" else clasificar_linea(prod.get("name", ""), cat),
                "precio_desde": precio_final,
                "imagen_principal": imagenes[0],
                "galeria": imagenes,
                "variantes": [{
                    "id": str(prod["id"]),
                    "talla": "Única / Ajustable",
                    "precio_costo": precio_num,
                    "precio_venta": precio_final,
                    "disponible": True
                }]
            })
        pagina += 1
    return items

def extraer_catalogo():
    catalogo_final = []
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

    for prov in PROVEEDORES:
        productos_prov = leer_shopify(prov, headers)
        if not productos_prov:
            productos_prov = leer_woocommerce(prov, headers)
        print(f"{prov['nombre']}: {len(productos_prov)} productos extraídos.")
        catalogo_final.extend(productos_prov)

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
