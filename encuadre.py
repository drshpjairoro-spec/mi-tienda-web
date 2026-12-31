"""Foto de tarjeta: toda foto propia queda en 4:5 (600 x 750 en img/m y 400 x 500 en img/s), sin deformarla y sin cortar la prenda.

- Foto de estudio (fondo claro y liso): se recorta lo que sobra a los lados y se prolonga el mismo fondo.
- Foto de ambiente: se recorta donde está lo enfocado. Si el automático no acierta con una foto,
  se escribe el punto central en data/encuadre-fotos.json.

La foto completa, sin recorte y liviana, va en img/f (ficha). El original sigue en img/g (zoom).
Uso: python encuadre.py   (vuelve a crear todas las de img/m, img/s e img/f)
"""
import json
import os
from concurrent.futures import ThreadPoolExecutor

RAIZ = os.path.dirname(os.path.abspath(__file__))
ANCHO, ALTO = 600, 750
CHICA = (400, 500)  # celulares y pantallas normales: la mitad del peso
PROPORCION = ANCHO / ALTO
GRIS_TARJETA = (243, 241, 248)  # --hielo en assets/css/tienda.css


def centros():
    try:
        with open(os.path.join(RAIZ, "data", "encuadre-fotos.json"), encoding="utf-8") as f:
            return json.load(f).get("fotos", {})
    except (OSError, ValueError):
        return {}


def _borde(chica, caja):
    """Color promedio y variación de un borde (0 = liso)."""
    from PIL import ImageStat

    s = ImageStat.Stat(chica.crop(caja))
    return s.mean, sum(s.stddev) / 3


def _ventana(pesos, largo):
    """Tramo con más detalle (la prenda está enfocada, el fondo no) y que corte por donde hay menos."""
    n, k = len(pesos), 3
    largo = min(n, largo)
    total, medio = sum(pesos) or 1, (n - largo) / 2

    def nota(i):
        corte = (sum(pesos[i : i + k]) if i > 0 else 0) + (sum(pesos[i + largo - k : i + largo]) if i < n - largo else 0)
        return (sum(pesos[i : i + largo]) - 0.9 * corte) / total - 0.05 * abs(i - medio) / n

    return max(range(n - largo + 1), key=nota)


def _de_estudio(foto, chica, escala, fondo, liso_arriba, liso_abajo):
    from PIL import Image, ImageChops, ImageFilter

    w, h = foto.size
    plano = Image.new("RGB", chica.size, tuple(round(x) for x in fondo))
    dif = ImageChops.difference(chica, plano).convert("L").point(lambda v: 255 if v > 46 else 0)
    caja = dif.filter(ImageFilter.MedianFilter(3)).getbbox() or (0, 0, *chica.size)
    margen = 0.05 * chica.width
    x0, x1 = max(0, caja[0] - margen) / escala, min(chica.width, caja[2] + margen) / escala
    if x1 - x0 < h * PROPORCION:
        x0 = max(0, min(w - h * PROPORCION, (x0 + x1) / 2 - h * PROPORCION / 2))
        x1 = x0 + h * PROPORCION
    rec = foto.crop((round(x0), 0, round(x1), h))
    rec = rec.resize((ANCHO, max(1, round(rec.height * ANCHO / rec.width))), Image.LANCZOS)
    falta = ALTO - rec.height
    if falta <= 0:
        t = round(-falta / 2)
        return rec.crop((0, t, ANCHO, t + ALTO))
    # Si la prenda toca un borde de la foto, el fondo solo crece por el otro lado.
    arriba = falta if not liso_abajo else 0 if not liso_arriba else round(falta / 2)
    abajo = falta - arriba
    lienzo = Image.new("RGB", (ANCHO, ALTO))
    lienzo.paste(rec, (0, arriba))
    costura = min(28, rec.height // 4)
    for alto, y_fondo, y_costura, fila in (
        (arriba, 0, arriba, (0, 0, ANCHO, 6)),
        (abajo, arriba + rec.height, arriba + rec.height - costura, (0, rec.height - 6, ANCHO, rec.height)),
    ):
        if alto <= 0:
            continue
        tono = rec.crop(fila).resize((4, 1), Image.BOX).resize((ANCHO, 1), Image.BICUBIC)
        lienzo.paste(tono.resize((ANCHO, alto)), (0, y_fondo))
        rampa = Image.linear_gradient("L").resize((ANCHO, costura))  # negro arriba, blanco abajo
        if y_fondo:
            rampa = rampa.transpose(Image.FLIP_TOP_BOTTOM)
        franja = lienzo.crop((0, y_costura, ANCHO, y_costura + costura))
        lienzo.paste(Image.composite(franja, tono.resize((ANCHO, costura)), rampa), (0, y_costura))
    return lienzo


def encuadrar(foto, centro=None):
    from PIL import Image, ImageFilter

    w, h = foto.size
    escala = 120 / max(w, h)
    chica = foto.resize((max(8, round(w * escala)), max(8, round(h * escala))), Image.BILINEAR)
    cw, ch = chica.size
    if centro is None and w / h > PROPORCION:
        fondo, var_arriba = _borde(chica, (0, 0, cw, 3))
        _, var_abajo = _borde(chica, (0, ch - 3, cw, ch))
        if min(fondo) > 150 and min(var_arriba, var_abajo) < 18:
            return _de_estudio(foto, chica, escala, fondo, var_arriba < 18, var_abajo < 18)
    px = chica.convert("L").filter(ImageFilter.FIND_EDGES).load()
    if w / h > PROPORCION:
        largo = h * PROPORCION
        if centro is None:
            x = _ventana([sum(px[i, j] ** 1.5 for j in range(2, ch - 2)) for i in range(cw)], round(ch * PROPORCION)) / escala
        else:
            x = centro * w - largo / 2
        x = max(0, min(w - largo, x))
        caja = (round(x), 0, round(x + largo), h)
    else:
        largo = w / PROPORCION
        y = _ventana([sum(px[i, j] ** 1.5 for i in range(2, cw - 2)) for j in range(ch)], round(cw / PROPORCION)) / escala
        y = max(0, min(h - largo, y))
        caja = (0, round(y), w, round(y + largo))
    return foto.crop(caja).resize((ANCHO, ALTO), Image.LANCZOS)


def _emparejar(foto):
    """Un fondo casi blanco se lleva al gris claro de las tarjetas, para que todas tengan marco."""
    from PIL import Image, ImageChops

    fondo, variacion = _borde(foto, (0, 0, foto.width, 8))
    return ImageChops.multiply(foto, Image.new("RGB", foto.size, GRIS_TARJETA)) if min(fondo) > 238 and variacion < 18 else foto


def hermana(destino, carpeta):
    return os.path.join(os.path.dirname(os.path.dirname(destino)), carpeta, os.path.basename(destino))


def completa(destino):
    """True si ya existen los tres tamaños."""
    return all(os.path.exists(x) for x in (destino, hermana(destino, "s"), hermana(destino, "f")))


def crear(origen, destino, puntos=None):
    from PIL import Image

    clave = os.path.splitext(os.path.basename(origen))[0]
    puntos = centros() if puntos is None else puntos
    foto = Image.open(origen).convert("RGB")
    lista = _emparejar(encuadrar(foto, puntos.get(clave)))
    lista.save(destino, "WEBP", quality=72, method=6)
    foto.thumbnail((1000, 1600), Image.LANCZOS)
    for x, carpeta in ((lista.resize(CHICA, Image.LANCZOS), "s"), (foto, "f")):
        ruta = hermana(destino, carpeta)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        x.save(ruta, "WEBP", quality=74, method=6)


if __name__ == "__main__":
    grandes, chicas, todos = os.path.join(RAIZ, "img", "g"), os.path.join(RAIZ, "img", "m"), centros()
    os.makedirs(chicas, exist_ok=True)
    fotos = [x for x in sorted(os.listdir(grandes)) if x.endswith(".jpg")]
    with ThreadPoolExecutor() as hilos:
        list(hilos.map(lambda n: crear(os.path.join(grandes, n), os.path.join(chicas, n[:-4] + ".webp"), todos), fotos))
    print(f"{len(fotos)} fotos de tarjeta creadas")
