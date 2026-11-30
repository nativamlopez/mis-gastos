from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Configuración leída de variables de entorno (o de backend/.env en desarrollo)."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql+psycopg://gastos:gastos@127.0.0.1:5442/gastos"

    # Acceso: un solo usuario.
    app_usuario: str = ""
    app_password_hash: str = ""
    jwt_secret: str = ""
    sesion_dias: int = 90
    cookie_secure: bool = True

    fotos_dir: Path = Path("/data/fotos")
    api_docs: bool = False

    @field_validator("fotos_dir")
    @classmethod
    def _fotos_dir_absoluta(cls, valor: Path) -> Path:
        # Una ruta relativa (desarrollo) se toma desde la carpeta backend/, no desde donde se lance.
        return valor if valor.is_absolute() else (BACKEND_DIR / valor).resolve()

    def validar_acceso(self) -> None:
        faltan = [
            nombre
            for nombre, valor in (
                ("APP_USUARIO", self.app_usuario),
                ("APP_PASSWORD_HASH", self.app_password_hash),
                ("JWT_SECRET", self.jwt_secret),
            )
            if not valor
        ]
        if faltan:
            raise RuntimeError(f"Faltan variables de entorno: {', '.join(faltan)}")
        if len(self.jwt_secret) < 32:
            raise RuntimeError("JWT_SECRET debe tener al menos 32 caracteres.")
        if not self.app_password_hash.startswith("$2") or len(self.app_password_hash) != 60:
            raise RuntimeError(
                "APP_PASSWORD_HASH no parece un hash bcrypt (60 caracteres que empiezan con $2). "
                "En el .env va entre comillas simples para que Docker no interprete los $."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()
