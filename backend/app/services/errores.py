class ErrorNegocio(Exception):
    """Error con un mensaje para mostrar tal cual al usuario."""

    status_code = 400

    def __init__(self, mensaje: str) -> None:
        super().__init__(mensaje)
        self.mensaje = mensaje


class NoEncontrado(ErrorNegocio):
    status_code = 404


class Conflicto(ErrorNegocio):
    status_code = 409


class DatosInvalidos(ErrorNegocio):
    status_code = 422


class YaEliminado(ErrorNegocio):
    status_code = 410


class Demasiado(ErrorNegocio):
    status_code = 413


def mensaje_en_uso(cantidad: int) -> str:
    gastos = "gasto" if cantidad == 1 else "gastos"
    return f"Tiene {cantidad} {gastos}. No se puede eliminar: desactívala con el interruptor."
