import json
import re
import urllib.request
from urllib.parse import urljoin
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
        "tipo": "reymidas",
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

def hacer_peticion(url, base_url):
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es-CO,es;q=0.9",
        "Referer": base_url + "/"
    }
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="ignore")

def leer_shopify(prov):
    items = []
    pagina = 1
    while True:
        endpoint = f"{prov['url']}/products.json?limit=250&page={pagina}"
        try:
            data = json.loads(hacer_peticion(endpoint, prov["url"]))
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
            subcat = prod.get("product_type", "").strip().title() or cat
            items.append({
                "id": str(prod["id"]),
                "proveedor": prov["nombre"],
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

def leer_reymidas(prov):
    items = []
    vistos_img = set()
    base = prov["url"]

    # 1. Leer página de inicio y página de Regiones para descubrir todas las categorías /1/Productos/...
    urls_categoria = {"https://reymidascaps.com/1/Productos/Regiones"}
    for semilla in [base, "https://reymidascaps.com/1/Productos/Regiones"]:
        try:
            html = hacer_peticion(semilla, base)
            rutas = re.findall(r'href=["\']([^"\']*?/1/Productos/[^"\'?#]+)["\']', html, re.I)
            for r in rutas:
                full = urljoin(base, r)
                # Ignorar detalle individual si tiene 2 niveles tras Productos, guardar categorías
                urls_categoria.add(full)
        except Exception as e:
            print(f"Error leyendo semilla {semilla}: {e}")

    print(f"Rutas /1/Productos/ detectadas en Rey Midas: {len(urls_categoria)}")

    for cat_url in sorted(urls_categoria):
        cat_nombre = cat_url.rstrip("/").split("/")[-1].replace("-", " ").replace("%20", " ").title()
        # Probar paginación común (?page=1, ?pagina=1, o página base)
        for pag in range(1, 15):
            url_pag = cat_url if pag == 1 else f"{cat_url}?page={pag}"
            try:
                html = hacer_peticion(url_pag, base)
            except Exception:
                break

            # Buscar tarjetas/contenedores que tengan una imagen de producto y texto cercano
            # Extraer todas las imágenes relevantes (excluyendo logos, iconos y banners pequeños)
            imgs = re.findall(r'<img[^>]+src=["\']([^"\']+)["\'][^>]*>', html, re.I)
            nuevos_pag = 0

            for raw_img in imgs:
                low = raw_img.lower()
                if any(skip in low for skip in ["logo", "icon", "banner", "whatsapp", "facebook", "instagram", "svg", "loading", "spinner", "avatar"]):
                    continue
                full_img = urljoin(base, raw_img)
                if full_img in vistos_img:
                    continue

                # Intentar capturar el texto/título inmediatamente asociado alrededor de la imagen en el HTML
                pos = html.find(raw_img)
                fragmento = html[max(0, pos - 300): min(len(html), pos + 800)]
                textos = [re.sub(r'\s+', ' ', t).strip() for t in re.findall(r'>([^<]{3,90})<', fragmento)]
                textos_validos = [
                    t for t in textos
                    if not t.startswith("$") and not t.isdigit()
                    and t.lower() not in ["ver", "comprar", "agregar", "agotado", "nuevo", "detalle", "detalles"]
                ]
                titulo = textos_validos[0] if textos_validos else f"Gorra {cat_nombre} #{len(items)+1}"

                vistos_img.add(full_img)
                nuevos_pag += 1
                pid = f"rmc-{len(items)+1}"
                precio_final = calcular_precio(63000, prov)

                items.append({
                    "id": pid,
                    "proveedor": prov["nombre"],
                    "titulo": titulo,
                    "slug": pid,
                    "categoria": "Gorras",
                    "subcategoria": cat_nombre,
                    "linea": "urbano",
                    "precio_desde": precio_final,
                    "imagen_principal": full_img,
                    "galeria": [full_img],
                    "variantes": [{
                        "id": pid,
                        "talla": f"{cat_nombre} · Ajustable",
                        "precio_costo": 0,
                        "precio_venta": precio_final,
                        "disponible": True
                    }]
                })

            if nuevos_pag == 0:
                break

    return items

def extraer_catalogo():
    catalogo_final = []

    for prov in PROVEEDORES:
        if prov.get("tipo") == "shopify":
            productos_prov = leer_shopify(prov)
        elif prov.get("tipo") == "reymidas":
            productos_prov = leer_reymidas(prov)
        else:
            productos_prov = []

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
