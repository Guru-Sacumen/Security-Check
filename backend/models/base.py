# models/base.py - Shared SQLAlchemy database models base
from database import Base
from enum import Enum as PyEnum


class RoleEnum(str, PyEnum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    USER = "user"
    VIEWER = "viewer"


class ConnectorRequestStatus(str, PyEnum):
    PENDING = "PENDING"
    GRANTED = "GRANTED"
    DECLINED = "DECLINED"
