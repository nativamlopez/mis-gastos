import io
import uuid

from PIL import Image

from tests.conftest import crear_gasto, datos_gasto


def imagen(ancho: int, alto: int, formato: str = "JPEG", orientacion: int | None = None) -> bytes:
    """Imagen roja con la esquina superior izquierda azul (para ver si se rotó)."""
    modo = "RGBA" if formato == "PNG" else "RGB"
    img = Image.new(modo, (ancho, alto), (200, 30, 30))
    img.paste((0, 0, 255), (0, 0, ancho // 4, alto // 4))
    salida = io.BytesIO()
    extra = {}
    if orientacion:
        exif = Image.Exif()
        exif[0x0112] = orientacion
        extra["exif"] = exif.tobytes()
    img.save(salida, formato, **extra)
    return salida.getvalue()


def subir(api, gasto_id: str, contenido: bytes, nombre: str = "recibo.jpg"):
    return api.post(f"/api/gastos/{gasto_id}/foto", files={"foto": (nombre, contenido, "image/jpeg")})


def abrir(ruta) -> Image.Image:
    return Image.open(ruta)


def test_subir_foto_guarda_jpeg_y_miniatura(api, medios, fotos_dir):
    gasto = crear_gasto(api, fecha="2026-11-10", medio_pago_id=medios["Efectivo"])
    contenido = imagen(800, 600)  # como la manda el celular: JPEG chico y sin EXIF

    r = subir(api, gasto["id"], contenido)
    assert r.status_code == 200, r.text
    assert r.json()["tiene_foto"] is True

    foto = fotos_dir / "2026" / "11" / f"{gasto['id']}.jpg"
    miniatura = fotos_dir / "2026" / "11" / f"{gasto['id']}_min.jpg"
    assert foto.read_bytes() == contenido  # se guarda tal cual, sin recomprimir
    assert abrir(miniatura).size == (120, 120)
    assert api.get(f"/api/gastos/{gasto['id']}").json()["tiene_foto"] is True


def test_foto_grande_se_reduce_a_1600(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    assert subir(api, gasto["id"], imagen(3200, 2400)).status_code == 200
    assert abrir(next(fotos_dir.rglob(f"{gasto['id']}.jpg"))).size == (1600, 1200)


def test_corrige_la_orientacion_exif(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    # 400x200 con orientación 6 = foto tomada con el celular vertical.
    assert subir(api, gasto["id"], imagen(400, 200, orientacion=6)).status_code == 200
    guardada = abrir(next(fotos_dir.rglob(f"{gasto['id']}.jpg")))
    assert guardada.size == (200, 400)
    assert 0x0112 not in guardada.getexif()
    # La esquina azul (arriba a la izquierda en el original) queda arriba a la derecha.
    rojo, verde, azul = guardada.convert("RGB").getpixel((190, 10))
    assert azul > 150 and rojo < 100


def test_png_se_convierte_a_jpeg(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    assert subir(api, gasto["id"], imagen(300, 300, formato="PNG"), "captura.png").status_code == 200
    assert abrir(next(fotos_dir.rglob(f"{gasto['id']}.jpg"))).format == "JPEG"


def test_subir_de_nuevo_reemplaza_la_foto(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    subir(api, gasto["id"], imagen(800, 600))
    segunda = imagen(600, 800)
    assert subir(api, gasto["id"], segunda).status_code == 200  # p. ej. un reintento o "retomar"
    archivos = sorted(p.name for p in fotos_dir.rglob("*.jpg"))
    assert archivos == [f"{gasto['id']}.jpg", f"{gasto['id']}_min.jpg"]
    assert next(fotos_dir.rglob(f"{gasto['id']}.jpg")).read_bytes() == segunda


def test_si_el_gasto_cambia_de_mes_la_foto_nueva_va_a_su_carpeta(api, medios, fotos_dir):
    gasto = crear_gasto(api, fecha="2026-10-31", medio_pago_id=medios["Efectivo"])
    subir(api, gasto["id"], imagen(800, 600))
    api.put(
        f"/api/gastos/{gasto['id']}",
        json=datos_gasto(fecha="2026-11-02", medio_pago_id=medios["Efectivo"]),
    )
    subir(api, gasto["id"], imagen(800, 600))
    assert sorted(p.relative_to(fotos_dir).as_posix() for p in fotos_dir.rglob("*.jpg")) == [
        f"2026/11/{gasto['id']}.jpg",
        f"2026/11/{gasto['id']}_min.jpg",
    ]


def test_archivo_que_no_es_imagen(api, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    r = subir(api, gasto["id"], b"esto no es una foto")
    assert r.status_code == 422
    assert r.json()["detail"] == "El archivo no es una imagen válida."


def test_foto_demasiado_grande(api, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    r = subir(api, gasto["id"], b"\0" * (15 * 1024 * 1024 + 1))
    assert r.status_code == 413


def test_foto_de_gasto_inexistente_o_eliminado(api, medios):
    assert subir(api, str(uuid.uuid4()), imagen(100, 100)).status_code == 404
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    api.delete(f"/api/gastos/{gasto['id']}")
    assert subir(api, gasto["id"], imagen(100, 100)).status_code == 410


def test_ver_foto_y_miniatura_requiere_sesion(api, client, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    contenido = imagen(800, 600)
    subir(api, gasto["id"], contenido)

    r = api.get(f"/api/gastos/{gasto['id']}/foto")
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/jpeg"
    assert r.content == contenido
    r = api.get(f"/api/gastos/{gasto['id']}/foto/miniatura")
    assert r.status_code == 200
    assert Image.open(io.BytesIO(r.content)).size == (120, 120)

    api.post("/api/auth/logout")
    assert client.get(f"/api/gastos/{gasto['id']}/foto").status_code == 401
    assert client.get(f"/api/gastos/{gasto['id']}/foto/miniatura").status_code == 401


def test_ver_foto_de_gasto_sin_foto(api, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    r = api.get(f"/api/gastos/{gasto['id']}/foto")
    assert r.status_code == 404
    assert r.json()["detail"] == "Este gasto no tiene foto."


def test_quitar_foto_es_idempotente(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    subir(api, gasto["id"], imagen(800, 600))

    assert api.delete(f"/api/gastos/{gasto['id']}/foto").status_code == 204
    assert api.delete(f"/api/gastos/{gasto['id']}/foto").status_code == 204
    assert list(fotos_dir.rglob("*.jpg")) == []
    assert api.get(f"/api/gastos/{gasto['id']}").json()["tiene_foto"] is False


def test_eliminar_el_gasto_borra_su_foto(api, medios, fotos_dir):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    subir(api, gasto["id"], imagen(800, 600))
    api.delete(f"/api/gastos/{gasto['id']}")
    assert list(fotos_dir.rglob("*.jpg")) == []


def test_editar_el_gasto_no_toca_la_foto(api, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    subir(api, gasto["id"], imagen(800, 600))
    r = api.put(
        f"/api/gastos/{gasto['id']}",
        json=datos_gasto(monto="1.00", medio_pago_id=medios["Efectivo"]),
    )
    assert r.json()["tiene_foto"] is True
