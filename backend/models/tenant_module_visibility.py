# models/tenant_module_visibility.py - Tenant Module Visibility model
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Boolean, Text, JSON
from sqlalchemy.orm import relationship
from models.base import Base


class TenantModuleVisibility(Base):
    """
    Model to store module visibility settings for each tenant.
    
    This model controls which modules are visible to users of a specific tenant.
    """
    __tablename__ = "tenant_module_visibility"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, unique=True)
    visible_modules = Column(JSON, nullable=False)  # List of visible module identifiers
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationship to tenant
    tenant = relationship("Tenant", backref="module_visibility")

    def __repr__(self):
        return f"<TenantModuleVisibility(tenant_id='{self.tenant_id}', modules={self.visible_modules})>"


# Module constants
AVAILABLE_MODULES = {
    "pre-built": {
        "name": "Pre-built Connectors",
        "url": "/integration-library",
        "description": "Pre-built Connectors",
        "disabled": False
    },
    "lab-validation": {
        "name": "Labs",
        "url": "/lab-validation",
        "description": "Labs",
        "disabled": False
    },
    "agentic-monitor": {
        "name": "AI Monitoring",
        "url": "/agentic-monitor",
        "description": "AI Monitoring",
        "disabled": False
    },
    "automated-testing": {
        "name": "AI Testing",
        "url": "/automated-testing",
        "description": "AI Testing",
        "disabled": False
    },
    "sacunxt": {
        "name": "SacuNXT",
        "url": "/sacunxt",
        "description": "SacuNXT",
        "disabled": True
    },
    "support": {
        "name": "Support",
        "url": "/support",
        "description": "Support",
        "disabled": False
    },
    "ai-chat": {
        "name": "AI Chat",
        "url": None,
        "description": "ConnectX AI Assistant",
        "disabled": True
    }
}

# Default modules (all modules visible by default)
DEFAULT_VISIBLE_MODULES = list(AVAILABLE_MODULES.keys())
