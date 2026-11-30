from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    usuario: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class SesionOut(BaseModel):
    usuario: str
