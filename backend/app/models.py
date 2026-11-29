"""Modelo de datos de Buscador P17.

- El corpus (tesis y artículos de ley) es información pública y es el mismo para todos.
- Lo del despacho (colecciones, alertas, historial, auditoría) lleva `despacho_id` y nunca se
  cruza con otro despacho. `version` = concurrencia optimista; `eliminado_en` = borrado lógico.
- Las notas de las colecciones se guardan cifradas: pueden mencionar a clientes.
"""

import enum
import uuid
from datetime import UTC, date, datetime

from cryptography.fernet import Fernet
from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    ARRAY,
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.config import get_settings


def ahora() -> datetime:
    return datetime.now(UTC)


def fernet() -> Fernet:
    return Fernet(get_settings().campo_clave.encode())


class Cifrado(TypeDecorator):
    """Texto cifrado a nivel campo (Fernet)."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None or value == "":
            return None
        return fernet().encrypt(value.encode()).decode()

    def process_result_value(self, value, dialect):
        return None if value is None else fernet().decrypt(value.encode()).decode()


def _enum(e: type[enum.Enum], nombre: str):
    return Enum(e, name=nombre, values_callable=lambda x: [m.value for m in x])


class Base(DeclarativeBase):
    pass


class ConTiempos:
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora, onupdate=ahora)


class DelDespacho(ConTiempos):
    despacho_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("despacho.id"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    eliminado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ---------------------------------------------------------------- catálogos


class Rol(enum.StrEnum):
    abogado = "abogado"
    asistente = "asistente"


class TipoTesis(enum.StrEnum):
    jurisprudencia = "jurisprudencia"
    aislada = "aislada"


class TipoElemento(enum.StrEnum):
    tesis = "tesis"
    articulo = "articulo"


# ---------------------------------------------------------------- tablas


class Despacho(ConTiempos, Base):
    __tablename__ = "despacho"
    nombre: Mapped[str] = mapped_column(String(200))
    zona_horaria: Mapped[str] = mapped_column(String(64), default="America/Chihuahua")


class Usuario(ConTiempos, Base):
    __tablename__ = "usuario"
    despacho_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("despacho.id"), index=True)
    nombre_completo: Mapped[str] = mapped_column(String(200))
    correo: Mapped[str] = mapped_column(String(254), unique=True)
    contrasena_hash: Mapped[str] = mapped_column(String(200))
    rol: Mapped[Rol] = mapped_column(_enum(Rol, "rol"))
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    totp_secreto: Mapped[str | None] = mapped_column(Cifrado)
    totp_activo: Mapped[bool] = mapped_column(Boolean, default=False)
    ultimo_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    intentos_fallidos: Mapped[int] = mapped_column(Integer, default=0)
    bloqueado_hasta: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    preferencias_alertas: Mapped[dict] = mapped_column(JSON, default=dict)

    despacho: Mapped[Despacho] = relationship(lazy="joined")


class Sesion(ConTiempos, Base):
    __tablename__ = "sesion"
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"), index=True)
    refresh_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revocada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reemplazada_por_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(300))


class Tesis(ConTiempos, Base):
    """Tesis aislada o de jurisprudencia del Semanario Judicial de la Federación."""

    __tablename__ = "tesis"
    registro: Mapped[int] = mapped_column(Integer, unique=True)  # registro digital del SJF
    clave: Mapped[str] = mapped_column(String(80))  # p. ej. "1a./J. 3/2021 (11a.)"
    rubro: Mapped[str] = mapped_column(Text)
    texto: Mapped[str] = mapped_column(Text)
    precedentes: Mapped[str | None] = mapped_column(Text)
    resumen: Mapped[str] = mapped_column(Text)
    resumen_origen: Mapped[str] = mapped_column(String(20), default="extracto")  # "ia" | "extracto"
    materias: Mapped[list[str]] = mapped_column(ARRAY(String(30)), default=list)
    instancia: Mapped[str] = mapped_column(String(120), index=True)
    epoca: Mapped[str] = mapped_column(String(40), index=True)
    anio: Mapped[int | None] = mapped_column(Integer, index=True)
    fecha_publicacion: Mapped[date | None] = mapped_column(Date)
    fuente: Mapped[str] = mapped_column(String(300), default="Semanario Judicial de la Federación")
    fuente_url: Mapped[str] = mapped_column(String(300))
    tipo: Mapped[TipoTesis] = mapped_column(_enum(TipoTesis, "tipo_tesis"), index=True)
    texto_busqueda: Mapped[str] = mapped_column(Text, default="")
    embedding: Mapped[list[float] | None] = mapped_column(Vector(get_settings().embeddings_dimension))
    eliminado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Articulo(ConTiempos, Base):
    """Artículo de una ley o código, con la liga al texto oficial."""

    __tablename__ = "articulo"
    __table_args__ = (UniqueConstraint("ley", "numero"),)
    ley: Mapped[str] = mapped_column(String(30), index=True)  # clave corta: CPEUM, CNPP, CPF, CPCHIH
    ley_nombre: Mapped[str] = mapped_column(String(200))
    ambito: Mapped[str] = mapped_column(String(20), default="federal")  # federal | chihuahua
    materia: Mapped[str] = mapped_column(String(30), default="penal")
    numero: Mapped[str] = mapped_column(String(20))  # "19", "167 Bis"
    orden: Mapped[int] = mapped_column(Integer, default=0)
    ubicacion: Mapped[str | None] = mapped_column(String(300))  # Libro, título, capítulo
    texto: Mapped[str] = mapped_column(Text)
    ultima_reforma: Mapped[date | None] = mapped_column(Date)
    fuente_url: Mapped[str] = mapped_column(String(300))
    texto_busqueda: Mapped[str] = mapped_column(Text, default="")
    embedding: Mapped[list[float] | None] = mapped_column(Vector(get_settings().embeddings_dimension))


class Coleccion(DelDespacho, Base):
    """Carpeta de tesis y artículos para un caso."""

    __tablename__ = "coleccion"
    nombre: Mapped[str] = mapped_column(String(200))
    descripcion: Mapped[str | None] = mapped_column(Text)
    expediente: Mapped[str | None] = mapped_column(String(120))  # número del expediente o causa
    expediente_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)  # id en Expedientes P17, si se conectó
    creado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"))

    elementos: Mapped[list["ColeccionElemento"]] = relationship(
        order_by="ColeccionElemento.creado_en", cascade="all, delete-orphan", lazy="selectin"
    )


class ColeccionElemento(ConTiempos, Base):
    __tablename__ = "coleccion_elemento"
    __table_args__ = (UniqueConstraint("coleccion_id", "tesis_id"), UniqueConstraint("coleccion_id", "articulo_id"))
    coleccion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("coleccion.id", ondelete="CASCADE"), index=True)
    tipo: Mapped[TipoElemento] = mapped_column(_enum(TipoElemento, "tipo_elemento"))
    tesis_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tesis.id", ondelete="CASCADE"))
    articulo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("articulo.id", ondelete="CASCADE"))
    nota: Mapped[str | None] = mapped_column(Cifrado)
    agregado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"))

    tesis: Mapped[Tesis | None] = relationship(lazy="joined")
    articulo: Mapped[Articulo | None] = relationship(lazy="joined")


class AlertaTema(ConTiempos, Base):
    __tablename__ = "alerta_tema"
    despacho_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("despacho.id"), index=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"), index=True)
    tema: Mapped[str] = mapped_column(String(300))
    materia: Mapped[str | None] = mapped_column(String(30))
    activa: Mapped[bool] = mapped_column(Boolean, default=True)
    ultimo_envio: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, default=1)


class AvisoAlerta(ConTiempos, Base):
    """Cada tesis avisada por una alerta: historial y garantía de no avisar dos veces."""

    __tablename__ = "aviso_alerta"
    __table_args__ = (UniqueConstraint("alerta_id", "tesis_id"),)
    alerta_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("alerta_tema.id", ondelete="CASCADE"), index=True)
    tesis_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tesis.id", ondelete="CASCADE"))
    relevancia: Mapped[int] = mapped_column(Integer, default=0)
    enviado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    tesis: Mapped[Tesis] = relationship(lazy="joined")


class Busqueda(Base):
    __tablename__ = "busqueda"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    despacho_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("despacho.id"), index=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"), index=True)
    consulta: Mapped[str] = mapped_column(String(500))
    filtros: Mapped[dict] = mapped_column(JSON, default=dict)
    resultados_count: Mapped[int] = mapped_column(Integer, default=0)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora, index=True)
    oculta: Mapped[bool] = mapped_column(Boolean, default=False)  # el usuario la borró de su historial


class Auditoria(Base):
    """Bitácora de solo inserción (trigger en la BD)."""

    __tablename__ = "auditoria"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    despacho_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("despacho.id"), index=True)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuario.id"), index=True)
    accion: Mapped[str] = mapped_column(String(30), index=True)
    entidad: Mapped[str] = mapped_column(String(40))
    entidad_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    expediente_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, index=True)  # aquí: colección relacionada
    detalle: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(300))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora, index=True)


class AccesoRecurso(ConTiempos, Base):
    """Preparado para el rol Cliente (v2): lectura temporal de una colección compartida."""

    __tablename__ = "acceso_recurso"
    despacho_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("despacho.id"), index=True)
    coleccion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("coleccion.id", ondelete="CASCADE"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    permiso: Mapped[str] = mapped_column(String(30), default="ver")
    expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revocado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
