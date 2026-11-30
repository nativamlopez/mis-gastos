"""Fotos de comprobantes: /data/fotos/{yyyy}/{mm}/{id}.jpg y su miniatura {id}_min.jpg."""
import io
import os
import tempfile
import warnings
from pathlib import Path
from uuid import UUID

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Gasto
from app.services.errores import DatosInvalidos, NoEncontrado, YaEliminado
from app.tiempo import ahora

LADO_MAXIMO = 1600
CALIDAD = 70
LADO_MINIATURA = 120
MAX_BYTES = 15 * 1024 * 1024


def ruta_absoluta(foto_path: str) -> Path:
    """foto_path se guarda relativo a FOTOS_DIR, por ejemplo '2026/11/<id>.jpg'."""
    return get_settings().fotos_dir / foto_path


def ruta_miniatura(foto_path: str) -> str:
    return foto_path.removesuffix(".jpg") + "_min.jpg"


def borrar_archivos(fotos: list[str]) -> None:
    for foto in fotos:
        for relativa in (foto, ruta_miniatura(foto)):
            ruta_absoluta(relativa).unlink(missing_ok=True)


def preparar_imagenes(contenido: bytes) -> tuple[bytes, bytes]:
    """Devuelve (foto JPEG para guardar, miniatura JPEG de 120x120).

    El celular ya manda la foto comprimida (JPEG, 1600 px, sin EXIF): en ese caso se guarda
    tal cual. Si llega otra cosa (PNG, foto enorme, con orientación EXIF), se normaliza aquí.
    """
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            imagen = Image.open(io.BytesIO(contenido))
            imagen.load()
    except (UnidentifiedImageError, Image.DecompressionBombWarning, Image.DecompressionBombError, OSError):
        raise DatosInvalidos("El archivo no es una imagen válida.") from None

    ya_lista = imagen.format == "JPEG" and max(imagen.size) <= LADO_MAXIMO and not imagen.getexif()
    imagen = ImageOps.exif_transpose(imagen).convert("RGB")
    if ya_lista:
        foto = contenido
    else:
        imagen.thumbnail((LADO_MAXIMO, LADO_MAXIMO), Image.Resampling.LANCZOS)
        foto = _jpeg(imagen, CALIDAD)
    miniatura = ImageOps.fit(imagen, (LADO_MINIATURA, LADO_MINIATURA), Image.Resampling.LANCZOS)
    return foto, _jpeg(miniatura, 80)


def _jpeg(imagen: Image.Image, calidad: int) -> bytes:
    salida = io.BytesIO()
    imagen.save(salida, "JPEG", quality=calidad, optimize=True)
    return salida.getvalue()


def _escribir(ruta: Path, datos: bytes) -> None:
    """Escritura atómica: nunca queda una foto a medio escribir."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fd, temporal = tempfile.mkstemp(dir=ruta.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as archivo:
            archivo.write(datos)
        os.replace(temporal, ruta)
    except BaseException:
        Path(temporal).unlink(missing_ok=True)
        raise


def guardar_foto(db: Session, gasto_id: UUID, contenido: bytes) -> Gasto:
    """Guarda (o reemplaza) la foto del gasto. Idempotente: repetir la subida deja lo mismo."""
    gasto = db.get(Gasto, gasto_id)
    if gasto is None:
        raise NoEncontrado("El gasto no existe.")
    if gasto.eliminado_en is not None:
        raise YaEliminado("Este gasto fue eliminado.")

    foto, miniatura = preparar_imagenes(contenido)
    nueva = f"{gasto.fecha:%Y}/{gasto.fecha:%m}/{gasto.id}.jpg"
    _escribir(ruta_absoluta(nueva), foto)
    _escribir(ruta_absoluta(ruta_miniatura(nueva)), miniatura)

    anterior = gasto.foto_path
    gasto.foto_path = nueva
    gasto.actualizado_en = ahora()
    db.commit()
    if anterior and anterior != nueva:  # el gasto cambió de mes desde la foto anterior
        borrar_archivos([anterior])
    return gasto


def quitar_foto(db: Session, gasto_id: UUID) -> None:
    """Idempotente: si no hay foto (o el gasto no existe), no hace nada."""
    gasto = db.get(Gasto, gasto_id)
    if gasto is None or gasto.foto_path is None:
        return
    anterior = gasto.foto_path
    gasto.foto_path = None
    gasto.actualizado_en = ahora()
    db.commit()
    borrar_archivos([anterior])


def archivo_foto(db: Session, gasto_id: UUID, *, miniatura: bool) -> Path:
    gasto = db.get(Gasto, gasto_id)
    if gasto is None or gasto.eliminado_en is not None or gasto.foto_path is None:
        raise NoEncontrado("Este gasto no tiene foto.")
    ruta = ruta_absoluta(ruta_miniatura(gasto.foto_path) if miniatura else gasto.foto_path)
    if not ruta.is_file():
        raise NoEncontrado("No se encontró el archivo de la foto.")
    return ruta
