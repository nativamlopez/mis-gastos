from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db

router = APIRouter(tags=["salud"])


@router.get("/salud")
def salud(db: Session = Depends(get_db)) -> dict:
    """Para el healthcheck de Docker: responde si la API y la base están arriba."""
    db.execute(text("SELECT 1"))
    return {"ok": True}
