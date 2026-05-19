# schemas/super_admin_role.py - Super Admin Role schemas
from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime


class SuperAdminRoleBase(BaseModel):
    """Base schema for Super Admin Role"""
    role: str  # "SUPER_ADMIN", "SUPER_ADMIN_ADMIN", "SUPER_ADMIN_USER"


class SuperAdminRoleCreate(SuperAdminRoleBase):
    """Schema for creating a Super Admin Role"""
    user_id: str
    email: EmailStr
    full_name: Optional[str] = None
    password: Optional[str] = None


class SuperAdminRoleUpdate(BaseModel):
    """Schema for updating a Super Admin Role"""
    role: str


class SuperAdminUser(BaseModel):
    """Schema for Super Admin User information"""
    id: str
    email: str
    full_name: Optional[str] = None
    superadmin: bool
    role: str
    created_at: datetime
    updated_at: Optional[datetime] = None
    created_by: Optional[str] = None


class SuperAdminUserCreate(BaseModel):
    """Schema for creating a new Super Admin user"""
    email: EmailStr
    full_name: Optional[str] = None
    password: Optional[str] = None
    role: str  # "SUPER_ADMIN", "ADMIN", "USER"


class SuperAdminUserUpdate(BaseModel):
    """Schema for updating a Super Admin user"""
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    role: Optional[str] = None
    password: Optional[str] = None


class UserManagementResponse(BaseModel):
    """Schema for User Management API responses"""
    users: List[SuperAdminUser]
    total: int
    page: int
    per_page: int
    total_pages: int


class RolePermission(BaseModel):
    """Schema for role permissions"""
    role: str
    permissions: List[str]


class RolePermissionsResponse(BaseModel):
    """Schema for role permissions response"""
    roles: List[RolePermission]
    current_user_role: str
