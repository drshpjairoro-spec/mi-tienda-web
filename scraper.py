import json
import urllib.request
from datetime import datetime

# Configuración de proveedores Shopify
TIENDAS = [
    {
        "nombre": "Punto Uno",
        "url": "https://punto1.co",
        "margen": 1.35,  # +35% sobre el costo (ajustable)
        "redondeo": 5000  # Redondea al múltiplo de $5.000 más cercano
    }
    # Aquí agregaremos tu proveedor de gorras apenas me pases el link
]

PALABRAS_URBANO = ["oversize", "cargo", "street", "urban", "hoodie", "buzo", "gorra", "cap", "tenis", "sneaker", "baggy", "acid", "estampad"]
PALABRAS_CLASICO = ["polo", "lino", "oxford", "camisa", "perfume", "locion", "fragancia", "elegante", "clasic", "formal", "mocasin", "reloj"]

def clasificar_linea(titulo, categoria, tags):
    texto = f"{titulo} {categoria} {' '.join(tags)}".lower()
    if any(p in texto for p in PALABRAS_CLASICO):
        return "clasico"
    if any(p in texto for p in PALABRAS_URBANO):
        return "urbano"
    return "urbano"  # Por defecto va a la línea principal

def calcular_precio_venta(precio_base, margen, redondeo):
    precio = float(precio_base) * margen
    return int(round(precio / redondeo) * redondeo)

def extraer_catalogo():
    catalogo_final = []
    headers = {"User-Agent": "Mozilla/5.0"}

    for tienda in TIENDAS:
        pagina = 1
        while True:
            endpoint = f"{tienda['url']}/products.json?limit=250&page={pagina}"
            req = urllib.request.Request(endpoint, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=20) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    productos = data.get("products", [])
            except Exception as e:
                print(f"Error leyendo {tienda['nombre']} pág {pagina}: {e}")
                break

            if not productos:
                break

            for prod in productos:
                variantes_disponibles = [
                    {
                        "id": v["id"],
                        "talla": v["title"],
                        "precio_costo": float(v["price"]),
                        "precio_venta": calcular_precio_venta(v["price"], tienda["margen"], tienda["redondeo"]),
                        "disponible": v["available"]
                    }
                    for v in prod.get("variants", []) if v.get("available")
                ]

                if not variantes_disponibles:
                    continue  # Ignora productos agotados

                imagenes = [img["src"] for img in prod.get("images", [])]
                if not imagenes:
                    continue

                catalogo_final.append({
                    "id": prod["id"],
                    "proveedor": tienda["nombre"],
                    "titulo": prod["title"],
                    "slug": prod["handle"],
                    "categoria": prod.get("product_type", "General"),
                    "linea": clasificar_linea(prod["title"], prod.get("product_type", ""), prod.get("tags", [])),
                    "precio_desde": min(v["precio_venta"] for v in variantes_disponibles),
                    "imagen_principal": imagenes[0],
                    "galeria": imagenes,
                    "variantes": variantes_disponibles
                })

            pagina += 1

    salida = {
        "actualizado": datetime.utcnow().isoformat() + "Z",
        "total_productos": len(catalogo_final),
        "productos": catalogo_final
    }

    with open("catalogo.json", "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, indent=2)

    print(f"Catálogo generado con éxito: {len(catalogo_final)} productos activos.")

if __name__ == "__main__":
    extraer_catalogo()
