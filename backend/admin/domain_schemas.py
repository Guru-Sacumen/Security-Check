# admin/domain_schemas.py - Pydantic schemas for domain management
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator
import re


class RestrictedDomainCreate(BaseModel):
    """
    Request schema for creating a new restricted domain.
    
    Attributes:
        domain: Email domain name to restrict (e.g., gmail.com)
    """
    domain: str = Field(..., min_length=1, max_length=255)
    
    @field_validator("domain")
    @classmethod
    def validate_domain(cls, v: str) -> str:
        """
        Validate domain format.
        
        Args:
            v: Domain string
        
        Returns:
            Validated domain string
        
        Raises:
            ValueError: If domain format is invalid
        """
        # Convert to lowercase
        v = v.lower().strip()
        
        # Basic domain validation
        domain_pattern = r'^[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?)*$'
        if not re.match(domain_pattern, v):
            raise ValueError("Invalid domain format")
        
        # Ensure it has at least one dot
        if '.' not in v:
            raise ValueError("Domain must contain at least one dot (e.g., gmail.com)")
        
        return v


class RestrictedDomainUpdate(BaseModel):
    """
    Request schema for updating a restricted domain.
    
    Attributes:
        domain: Updated domain name
        is_active: Whether the restriction should be active
    """
    domain: Optional[str] = Field(None, min_length=1, max_length=255)
    is_active: Optional[bool] = None
    
    @field_validator("domain")
    @classmethod
    def validate_domain(cls, v: Optional[str]) -> Optional[str]:
        """
        Validate domain format if provided.
        
        Args:
            v: Domain string or None
        
        Returns:
            Validated domain string or None
        
        Raises:
            ValueError: If domain format is invalid
        """
        if v is None:
            return None
        
        # Convert to lowercase
        v = v.lower().strip()
        
        # Basic domain validation
        domain_pattern = r'^[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?)*$'
        if not re.match(domain_pattern, v):
            raise ValueError("Invalid domain format")
        
        # Ensure it has at least one dot
        if '.' not in v:
            raise ValueError("Domain must contain at least one dot (e.g., gmail.com)")
        
        return v


class RestrictedDomainResponse(BaseModel):
    """
    Response schema for restricted domain data.
    
    Attributes:
        id: Domain's UUID
        domain: Domain name
        is_active: Whether the restriction is active
        created_at: Creation timestamp
        created_by: User ID who created the restriction
        updated_at: Last update timestamp
        updated_by: User ID who last updated the restriction
    """
    id: str
    domain: str
    is_active: bool
    created_at: datetime
    created_by: Optional[str]
    updated_at: Optional[datetime]
    updated_by: Optional[str]
    
    class Config:
        from_attributes = True


class RestrictedDomainListResponse(BaseModel):
    """
    Response schema for list of restricted domains.
    
    Attributes:
        domains: List of restricted domains
        total: Total number of domains
        page: Current page number
        per_page: Number of domains per page
    """
    domains: list[RestrictedDomainResponse]
    total: int
    page: int
    per_page: int


class DomainCheckResponse(BaseModel):
    """
    Response schema for domain restriction check.
    
    Attributes:
        is_restricted: Whether the domain is restricted
        domain: The domain that was checked
        message: Message explaining the result
    """
    is_restricted: bool
    domain: str
    message: str


class DomainCheckRequest(BaseModel):
    """
    Request schema for domain restriction check.
    
    Attributes:
        email: Email address to check
    """
    email: str = Field(..., min_length=1, max_length=255)
    
    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        """
        Validate email format.
        
        Args:
            v: Email string
        
        Returns:
            Validated email string
        
        Raises:
            ValueError: If email format is invalid
        """
        # Basic email validation
        email_pattern = r'^[^\s@]+@[^\s@]+\.[^\s@]+$'
        if not re.match(email_pattern, v):
            raise ValueError("Invalid email format")
        
        return v.lower().strip()
