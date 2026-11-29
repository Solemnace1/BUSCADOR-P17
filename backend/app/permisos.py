"""Matriz de permisos de Buscador P17: única fuente de verdad sobre quién puede hacer qué."""

from typing import Any

from fastapi import HTTPException, status

from app.models import Rol, Usuario

A, S = Rol.abogado, Rol.asistente

MATRIZ: dict[str, set[Rol]] = {
    "buscar": {A, S},
    "tesis:ver": {A, S},
    "tesis:eliminar": {A},
    "corpus:importar": {A},
    "coleccion:ver": {A, S},
    "coleccion:crear": {A, S},
    "coleccion:editar": {A, S},
    "coleccion:eliminar": {A},
    "coleccion:exportar": {A},
    "alerta:administrar": {A, S},
    "usuario:administrar": {A},
    "auditoria:ver": {A},
}


def puede(usuario: Usuario, accion: str, recurso: Any = None) -> bool:
    if not usuario.activo or usuario.rol not in MATRIZ.get(accion, set()):
        return False
    return recurso is None or getattr(recurso, "despacho_id", usuario.despacho_id) == usuario.despacho_id


def exigir(usuario: Usuario, accion: str, recurso: Any = None) -> None:
    if not puede(usuario, accion, recurso):
        raise HTTPException(status.HTTP_403_FORBIDDEN, {"codigo": "sin_permiso", "mensaje": "No tienes permiso."})
