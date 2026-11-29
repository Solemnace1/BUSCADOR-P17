import uuid
from datetime import date, datetime
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import Rol, TipoElemento, TipoTesis

T = TypeVar("T")


class Salida(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Pagina(BaseModel, Generic[T]):
    elementos: list[T]
    total: int
    pagina: int
    limite: int


# ---------------------------------------------------------------- auth / usuarios (misma forma que Expedientes y Contratos)


class LoginEntrada(BaseModel):
    correo: EmailStr
    contrasena: str = Field(min_length=1, max_length=200)
    codigo_totp: str | None = Field(default=None, max_length=10)
    recordarme: bool = False


class TokenSalida(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expira_en_segundos: int
    debe_configurar_2fa: bool = False


class UsuarioSalida(Salida):
    id: uuid.UUID
    nombre_completo: str
    correo: str
    rol: Rol
    activo: bool
    totp_activo: bool
    ultimo_login: datetime | None
    preferencias_alertas: dict


class CambioContrasena(BaseModel):
    actual: str
    nueva: str = Field(min_length=12, max_length=200)


class Recuperar(BaseModel):
    correo: EmailStr


class Restablecer(BaseModel):
    token: str
    nueva: str = Field(min_length=12, max_length=200)


class Totp2FAInicio(BaseModel):
    secreto: str
    uri: str


class Totp2FAConfirmar(BaseModel):
    codigo: str = Field(min_length=6, max_length=8)


class PreferenciasEntrada(BaseModel):
    sin_pendientes: bool = True
    plazos_24h: bool = True


class UsuarioEntrada(BaseModel):
    nombre_completo: str = Field(min_length=1, max_length=200)
    correo: EmailStr
    contrasena: str = Field(min_length=12, max_length=200)
    rol: Rol


class UsuarioCambio(BaseModel):
    activo: bool | None = None
    rol: Rol | None = None


class SesionSalida(Salida):
    id: uuid.UUID
    creado_en: datetime
    expira_en: datetime
    ip: str | None
    user_agent: str | None
    actual: bool = False


# ---------------------------------------------------------------- contratos


class ResultadoSalida(BaseModel):
    fuente: str
    id: str
    titulo: str
    subtitulo: str
    resumen: str | None
    resumen_origen: str | None = None
    fragmento: str
    relevancia: int
    etiquetas: list[str]
    url: str | None = None
    cita: str | None = None


class BusquedaSalida(BaseModel):
    resultados: list[ResultadoSalida]
    total: int
    por_fuente: dict[str, int]
    fuentes_no_disponibles: list[str]
    pagina: int
    limite: int
    busqueda_id: uuid.UUID | None = None


class Sugerencia(BaseModel):
    tipo: str
    texto: str
    id: str | None = None


class TesisResumen(Salida):
    id: uuid.UUID
    registro: int
    clave: str
    rubro: str
    resumen: str
    resumen_origen: str
    materias: list[str]
    instancia: str
    epoca: str
    anio: int | None
    tipo: TipoTesis
    fuente_url: str


class TesisDetalle(TesisResumen):
    texto: str
    precedentes: str | None
    fecha_publicacion: date | None
    fuente: str
    cita_escrito: str
    cita_ficha: str
    colecciones: list[uuid.UUID] = []


class Relacionada(BaseModel):
    tesis: TesisResumen
    relevancia: int


class ArticuloSalida(Salida):
    id: uuid.UUID
    ley: str
    ley_nombre: str
    ambito: str
    materia: str
    numero: str
    ubicacion: str | None
    texto: str
    ultima_reforma: date | None
    fuente_url: str


class ArticuloDetalle(ArticuloSalida):
    cita: str
    anterior: str | None = None  # id del artículo anterior y siguiente de la misma ley
    siguiente: str | None = None
    colecciones: list[uuid.UUID] = []


class LeySalida(BaseModel):
    ley: str
    ley_nombre: str
    ambito: str
    articulos: int
    ultima_reforma: date | None
    fuente_url: str


class ColeccionEntrada(BaseModel):
    nombre: str = Field(min_length=1, max_length=200)
    descripcion: str | None = Field(None, max_length=2000)
    expediente: str | None = Field(None, max_length=120)
    expediente_id: uuid.UUID | None = None


class ColeccionCambio(ColeccionEntrada):
    version: int


class ColeccionResumen(Salida):
    id: uuid.UUID
    nombre: str
    descripcion: str | None
    expediente: str | None
    expediente_id: uuid.UUID | None
    elementos_count: int = 0
    creado_por: uuid.UUID
    creado_en: datetime
    actualizado_en: datetime
    version: int


class ElementoSalida(Salida):
    id: uuid.UUID
    tipo: TipoElemento
    nota: str | None
    agregado_por: uuid.UUID
    creado_en: datetime
    tesis: TesisResumen | None
    articulo: ArticuloSalida | None


class ColeccionDetalle(ColeccionResumen):
    elementos: list[ElementoSalida]


class ElementoEntrada(BaseModel):
    tesis_id: uuid.UUID | None = None
    articulo_id: uuid.UUID | None = None
    nota: str | None = Field(None, max_length=2000)


class NotaCambio(BaseModel):
    nota: str | None = Field(None, max_length=2000)


class AlertaEntrada(BaseModel):
    tema: str = Field(min_length=3, max_length=300)
    materia: str | None = Field(None, max_length=30)
    activa: bool = True


class AlertaCambio(AlertaEntrada):
    version: int


class AlertaSalida(Salida):
    id: uuid.UUID
    tema: str
    materia: str | None
    activa: bool
    ultimo_envio: datetime | None
    creado_en: datetime
    version: int
    avisos: int = 0


class AvisoSalida(Salida):
    id: uuid.UUID
    relevancia: int
    enviado_en: datetime | None
    creado_en: datetime
    tesis: TesisResumen


class BusquedaHistorial(Salida):
    id: uuid.UUID
    consulta: str
    filtros: dict
    resultados_count: int
    creado_en: datetime


class Resumen(BaseModel):
    tesis: int
    jurisprudencias: int
    articulos: int
    leyes: int
    tesis_nuevas_semana: int
    colecciones: int
    alertas_activas: int
    fuentes: dict[str, bool]
    busquedas_recientes: list[BusquedaHistorial]
    colecciones_recientes: list[ColeccionResumen]
    tesis_recientes: list[TesisResumen]


class ImportacionSalida(BaseModel):
    tesis_nuevas: int
    tesis_actualizadas: int
    articulos_nuevos: int
    articulos_actualizados: int


class AuditoriaSalida(Salida):
    id: uuid.UUID
    usuario_id: uuid.UUID | None
    accion: str
    entidad: str
    entidad_id: uuid.UUID | None
    expediente_id: uuid.UUID | None
    detalle: dict
    ip: str | None
    creado_en: datetime
