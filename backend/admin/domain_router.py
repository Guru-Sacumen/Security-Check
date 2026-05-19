# admin/domain_router.py - API endpoints for domain management
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from database import SessionLocal
from auth.dependencies import get_current_user, get_current_superadmin, get_db
from models.user import User
from admin.domain_service import DomainService
from admin.domain_schemas import (
    RestrictedDomainCreate, 
    RestrictedDomainUpdate, 
    RestrictedDomainResponse,
    RestrictedDomainListResponse,
    DomainCheckResponse,
    DomainCheckRequest
)

router = APIRouter(prefix="/admin/domains", tags=["domain management"])


@router.post("/restricted", response_model=RestrictedDomainResponse)
async def create_restricted_domain(
    domain_data: RestrictedDomainCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Create a new restricted email domain.
    
    Only superadmins can create restricted domains.
    """
    try:
        domain = DomainService.create_restricted_domain(
            db=db, 
            domain_data=domain_data, 
            current_user_id=current_user.id
        )
        return domain
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create restricted domain"
        )


@router.get("/restricted", response_model=RestrictedDomainListResponse)
async def get_restricted_domains(
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum number of records to return"),
    active_only: Optional[bool] = Query(None, description="Filter: True=active only, False=inactive only, None=all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Get list of restricted email domains with pagination.
    
    Only superadmins can view restricted domains.
    """
    try:
        domains, total = DomainService.get_restricted_domains(
            db=db, 
            skip=skip, 
            limit=limit,
            active_only=active_only
        )
        
        # Calculate page number
        page = (skip // limit) + 1
        
        return RestrictedDomainListResponse(
            domains=domains,
            total=total,
            page=page,
            per_page=limit
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve restricted domains"
        )


@router.get("/restricted/{domain_id}", response_model=RestrictedDomainResponse)
async def get_restricted_domain(
    domain_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Get a specific restricted domain by ID.
    
    Only superadmins can view restricted domains.
    """
    domain = DomainService.get_restricted_domain_by_id(db=db, domain_id=domain_id)
    
    if not domain:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restricted domain not found"
        )
    
    return domain


@router.put("/restricted/{domain_id}", response_model=RestrictedDomainResponse)
async def update_restricted_domain(
    domain_id: str,
    domain_data: RestrictedDomainUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Update a restricted domain.
    
    Only superadmins can update restricted domains.
    """
    try:
        domain = DomainService.update_restricted_domain(
            db=db, 
            domain_id=domain_id, 
            domain_data=domain_data,
            current_user_id=current_user.id
        )
        
        if not domain:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Restricted domain not found"
            )
        
        return domain
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update restricted domain"
        )


@router.delete("/restricted/{domain_id}")
async def delete_restricted_domain(
    domain_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Delete a restricted domain.
    
    Only superadmins can delete restricted domains.
    """
    success = DomainService.delete_restricted_domain(db=db, domain_id=domain_id)
    
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Restricted domain not found"
        )
    
    return {"message": "Restricted domain deleted successfully"}


@router.post("/check", response_model=DomainCheckResponse)
async def check_domain_restriction(
    request: DomainCheckRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Check if an email domain is restricted.
    
    Any authenticated user can check domain restrictions.
    """
    try:
        is_restricted, restricted_domain = DomainService.is_domain_restricted(
            db=db, 
            email=request.email
        )
        
        if is_restricted:
            return DomainCheckResponse(
                is_restricted=True,
                domain=request.email.split('@')[1].lower() if '@' in request.email else request.email,
                message=f"Domain '{restricted_domain.domain}' is restricted and cannot be used for registration"
            )
        else:
            return DomainCheckResponse(
                is_restricted=False,
                domain=request.email.split('@')[1].lower() if '@' in request.email else request.email,
                message="Domain is not restricted"
            )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to check domain restriction"
        )
