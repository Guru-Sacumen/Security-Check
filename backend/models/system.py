# models/system.py - Lab related models
import uuid
from sqlalchemy import Column, String, Text, Boolean, DateTime, ForeignKey, LargeBinary
from sqlalchemy.sql import func
from .base import Base

def gen_uuid():
    return str(uuid.uuid4())

class System(Base):
    __tablename__ = "systems"

    id               = Column(String, primary_key=True, default=gen_uuid)
    tenant_id        = Column(String, ForeignKey("tenants.id"), nullable=True)
    name             = Column(String(200), nullable=False)
    category         = Column(String(50), nullable=False)  # SIEM/SOAR/EDR/ITSM/IAM/Other
    logo_url         = Column(String, nullable=True)  # Base64 data URL or external URL
    logo_blob        = Column(LargeBinary, nullable=True)  # Raw binary image data
    logo_content_type = Column(String(50), nullable=True)  # MIME type (e.g., image/png)
    description      = Column(Text, nullable=True)
    api_link         = Column(String(500), nullable=True)  # API base URL for this system
    access_username  = Column(String(200), nullable=True)  # Username for accessing this lab system
    url_endpoints    = Column(Text, nullable=True)  # JSON or text list of endpoints
    version          = Column(String(50), nullable=True)  # Version of the system
    supports_virtual = Column(Boolean, default=True, nullable=False)
    supports_live    = Column(Boolean, default=True, nullable=False)
    is_active        = Column(Boolean, default=True, nullable=False)
    created_at       = Column(DateTime, server_default=func.now())
    updated_at       = Column(DateTime, server_default=func.now(), onupdate=func.now())