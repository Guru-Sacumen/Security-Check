# schemas/tenant.py - Tenant related Pydantic schemas
from typing import Optional, List
from pydantic import BaseModel, EmailStr
from models import RoleEnum


class TenantUpdate(BaseModel):
    name: Optional[str] = None
    company_address: Optional[str] = None
    mobile_number: Optional[str] = None
    designation: Optional[str] = None
    admin_email: Optional[EmailStr] = None
    admin_full_name: Optional[str] = None
    admin_password: Optional[str] = None
    connectors: Optional[list[str]] = None
    visible_modules: Optional[list[str]] = None


class CompanyCreate(BaseModel):
    name: str
    admin_email: EmailStr
    admin_full_name: str
    admin_password: str
    connectors: list[str] = []  # list of connector ids to mark as purchased
    visible_modules: list[str] = None  # list of visible modules for this tenant
    company_address: Optional[str] = None
    mobile_number: Optional[str] = None
    designation: Optional[str] = None


class CompanyAdminCreate(BaseModel):
    email: EmailStr
    full_name: str
    password: str


class TenantConnectorCreate(BaseModel):
    connector_id: str
    name: Optional[str] = None
    category: Optional[str] = None
    type: Optional[str] = None
    logo_url: Optional[str] = None
    external_url: Optional[str] = None
