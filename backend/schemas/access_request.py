# schemas/access_request.py - Pydantic schemas for access requests
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field
from typing import Optional


class AccessRequestCreate(BaseModel):
    """Schema for creating a new access request"""
    company_name: str = Field(..., min_length=2, max_length=255)
    customer_name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    mobile_number: Optional[str] = Field(None, max_length=20)
    company_address: Optional[str] = Field(None, max_length=1000)
    designation: Optional[str] = Field(None, max_length=255)
    description: str = Field(..., min_length=10, max_length=2000)


class AccessRequestResponse(BaseModel):
    """Schema for access request response"""
    id: str
    company_name: str
    customer_name: str
    email: str
    mobile_number: Optional[str]
    company_address: Optional[str]
    designation: Optional[str]
    description: str
    status: str
    approved_by_user_id: Optional[str]
    approved_at: Optional[datetime]
    approval_note: Optional[str]
    tenant_id: Optional[str]  # ID of created company/tenant
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class AccessRequestDecision(BaseModel):
    """Schema for admin decision on access request"""
    status: str  # APPROVED or DECLINED
    approval_note: Optional[str] = Field(None, max_length=1000)


class AccessRequestList(BaseModel):
    """Schema for list of access requests"""
    requests: list[AccessRequestResponse]
    total: int
    page: int
    per_page: int


class AccessRequestFilter(BaseModel):
    """Schema for filtering access requests"""
    status: Optional[str] = None
    company_name: Optional[str] = None
    email: Optional[str] = None
    date_from: Optional[datetime] = None
    date_to: Optional[datetime] = None
    page: int = Field(default=1, ge=1)
    per_page: int = Field(default=20, ge=1, le=100)
