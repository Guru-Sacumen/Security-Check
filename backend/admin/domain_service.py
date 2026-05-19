# admin/domain_service.py - Service for managing restricted email domains
import uuid
from typing import Optional, List
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from models.restricted_domain import RestrictedDomain
from admin.domain_schemas import RestrictedDomainCreate, RestrictedDomainUpdate
from auth.dependencies import get_current_user


class DomainService:
    """Service for managing restricted email domains"""
    
    @staticmethod
    def create_restricted_domain(
        db: Session, 
        domain_data: RestrictedDomainCreate, 
        current_user_id: str
    ) -> RestrictedDomain:
        """
        Create a new restricted domain.
        
        Args:
            db: Database session
            domain_data: Domain creation data
            current_user_id: ID of user creating the domain
            
        Returns:
            Created restricted domain
            
        Raises:
            HTTPException: If domain already exists
        """
        # Check if domain already exists
        existing_domain = db.query(RestrictedDomain).filter(
            RestrictedDomain.domain == domain_data.domain
        ).first()
        
        if existing_domain:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Domain '{domain_data.domain}' already exists"
            )
        
        # Create new restricted domain
        restricted_domain = RestrictedDomain(
            id=str(uuid.uuid4()),
            domain=domain_data.domain,
            is_active=True,
            created_by=current_user_id
        )
        
        db.add(restricted_domain)
        db.commit()
        db.refresh(restricted_domain)
        
        return restricted_domain
    
    @staticmethod
    def get_restricted_domains(
        db: Session, 
        skip: int = 0, 
        limit: int = 100,
        active_only: Optional[bool] = None
    ) -> tuple[List[RestrictedDomain], int]:
        """
        Get list of restricted domains with pagination.
        
        Args:
            db: Database session
            skip: Number of records to skip
            limit: Maximum number of records to return
            active_only: Whether to return only active domains (True), 
                        only inactive domains (False), or all domains (None)
            
        Returns:
            Tuple of (domains list, total count)
        """
        query = db.query(RestrictedDomain)
        
        # Filter by active status
        if active_only is True:
            query = query.filter(RestrictedDomain.is_active == True)
        elif active_only is False:
            query = query.filter(RestrictedDomain.is_active == False)
        # If active_only is None, show all domains (no filter)
        
        total = query.count()
        domains = query.offset(skip).limit(limit).all()
        
        return domains, total
    
    @staticmethod
    def get_restricted_domain_by_id(db: Session, domain_id: str) -> Optional[RestrictedDomain]:
        """
        Get a restricted domain by ID.
        
        Args:
            db: Database session
            domain_id: Domain ID
            
        Returns:
            Restricted domain or None if not found
        """
        return db.query(RestrictedDomain).filter(RestrictedDomain.id == domain_id).first()
    
    @staticmethod
    def get_restricted_domain_by_name(db: Session, domain: str) -> Optional[RestrictedDomain]:
        """
        Get a restricted domain by domain name.
        
        Args:
            db: Database session
            domain: Domain name
            
        Returns:
            Restricted domain or None if not found
        """
        return db.query(RestrictedDomain).filter(RestrictedDomain.domain == domain).first()
    
    @staticmethod
    def update_restricted_domain(
        db: Session, 
        domain_id: str, 
        domain_data: RestrictedDomainUpdate,
        current_user_id: str
    ) -> Optional[RestrictedDomain]:
        """
        Update a restricted domain.
        
        Args:
            db: Database session
            domain_id: Domain ID
            domain_data: Domain update data
            current_user_id: ID of user updating the domain
            
        Returns:
            Updated restricted domain or None if not found
            
        Raises:
            HTTPException: If domain name already exists for another domain
        """
        domain = db.query(RestrictedDomain).filter(RestrictedDomain.id == domain_id).first()
        
        if not domain:
            return None
        
        # Check if new domain name conflicts with existing domain
        if domain_data.domain and domain_data.domain != domain.domain:
            existing_domain = db.query(RestrictedDomain).filter(
                RestrictedDomain.domain == domain_data.domain,
                RestrictedDomain.id != domain_id
            ).first()
            
            if existing_domain:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Domain '{domain_data.domain}' already exists"
                )
            
            domain.domain = domain_data.domain
        
        # Update is_active if provided
        if domain_data.is_active is not None:
            domain.is_active = domain_data.is_active
        
        domain.updated_by = current_user_id
        db.commit()
        db.refresh(domain)
        
        return domain
    
    @staticmethod
    def delete_restricted_domain(db: Session, domain_id: str) -> bool:
        """
        Delete a restricted domain.
        
        Args:
            db: Database session
            domain_id: Domain ID
            
        Returns:
            True if deleted, False if not found
        """
        domain = db.query(RestrictedDomain).filter(RestrictedDomain.id == domain_id).first()
        
        if not domain:
            return False
        
        db.delete(domain)
        db.commit()
        
        return True
    
    @staticmethod
    def is_domain_restricted(db: Session, email: str) -> tuple[bool, Optional[RestrictedDomain]]:
        """
        Check if an email domain is restricted.
        
        Args:
            db: Database session
            email: Email address to check
            
        Returns:
            Tuple of (is_restricted, restricted_domain)
        """
        # Extract domain from email
        try:
            domain = email.split('@')[1].lower()
        except (IndexError, AttributeError):
            return False, None
        
        # Check if domain is in restricted list and active
        restricted_domain = db.query(RestrictedDomain).filter(
            RestrictedDomain.domain == domain,
            RestrictedDomain.is_active == True
        ).first()
        
        return restricted_domain is not None, restricted_domain
