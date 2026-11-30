"""Genera los íconos de la PWA en frontend/public (requiere Pillow).

    backend\\.venv\\Scripts\\python.exe frontend\\scripts\\iconos.py

Diseño: recibo blanco con líneas teal sobre fondo teal #0F766E.
"""
from pathlib import Path

from PIL import Image, ImageDraw

TEAL = (15, 118, 110, 255)
BLANCO = (255, 255, 255, 255)
ESCALA = 1024  # se dibuja grande y se reduce (bordes suaves)
DESTINO = Path(__file__).resolve().parent.parent / "public"


def recibo(dibujo: ImageDraw.ImageDraw, tam: int, cx: float, cy: float, alto: float) -> None:
    """Recibo con borde dentado abajo, centrado en (cx, cy); medidas relativas a `tam`."""
    ancho = alto * 0.72
    x0, x1 = (cx - ancho / 2) * tam, (cx + ancho / 2) * tam
    y0, y1 = (cy - alto / 2) * tam, (cy + alto / 2) * tam
    dientes = 4
    paso = (x1 - x0) / dientes
    profundidad = paso * 0.5
    puntos = [(x0, y0), (x1, y0), (x1, y1)]
    for i in range(dientes):
        derecha = x1 - i * paso
        puntos += [(derecha - paso / 2, y1 - profundidad), (derecha - paso, y1)]
    dibujo.polygon(puntos, fill=BLANCO)

    grosor = alto * tam * 0.065
    margen = ancho * tam * 0.2
    for i, largo in enumerate((1.0, 1.0, 0.6)):
        y = y0 + (alto * tam) * (0.24 + i * 0.19)
        xa, xb = x0 + margen, x0 + margen + (x1 - x0 - 2 * margen) * largo
        dibujo.rounded_rectangle((xa, y - grosor / 2, xb, y + grosor / 2), radius=grosor / 2, fill=TEAL)


def icono(*, redondeado: bool, alto_recibo: float) -> Image.Image:
    imagen = Image.new("RGBA", (ESCALA, ESCALA), (0, 0, 0, 0))
    dibujo = ImageDraw.Draw(imagen)
    if redondeado:
        dibujo.rounded_rectangle((0, 0, ESCALA, ESCALA), radius=ESCALA * 0.22, fill=TEAL)
    else:
        dibujo.rectangle((0, 0, ESCALA, ESCALA), fill=TEAL)  # maskable / iOS: fondo completo
    recibo(dibujo, ESCALA, 0.5, 0.5, alto_recibo)
    return imagen


def guardar(imagen: Image.Image, nombre: str, lado: int) -> None:
    imagen.resize((lado, lado), Image.Resampling.LANCZOS).save(DESTINO / nombre, optimize=True)
    print("ok", nombre, f"{lado}x{lado}")


if __name__ == "__main__":
    DESTINO.mkdir(exist_ok=True)
    normal = icono(redondeado=True, alto_recibo=0.58)
    guardar(normal, "icono-192.png", 192)
    guardar(normal, "icono-512.png", 512)
    # Maskable: Android recorta hasta un círculo del 80 %; el recibo queda dentro de esa zona.
    guardar(icono(redondeado=False, alto_recibo=0.46), "icono-maskable-512.png", 512)
    # iOS no acepta transparencia y aplica su propio redondeo.
    guardar(icono(redondeado=False, alto_recibo=0.56).convert("RGB"), "apple-touch-icon.png", 180)
