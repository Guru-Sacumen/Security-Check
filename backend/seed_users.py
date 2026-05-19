"""Database seeding script for ConnectX.

This module provides production-ready functions to seed the database with initial data:
- Super admin user
- Sample tenant with admin and member users
- Connector categories
- Connector catalog entries

Features:
- Idempotent operations (safe to run multiple times)
- Database connectivity validation before seeding
- Retry logic for transient failures
- CLI arguments for selective seeding
- Dry-run mode for previewing changes
- Structured logging with context
- Proper transaction handling

Usage:
    python seed_users.py [OPTIONS]
    
    Options:
        --dry-run           Preview changes without executing
        --skip-superadmin   Skip super admin creation
        --skip-tenant       Skip sample tenant creation
        --skip-categories   Skip connector categories creation
        --skip-catalog      Skip connector catalog creation
        --wait-for-db       Wait for database to become available
        --verbose           Enable verbose logging
        --help              Show help message

Environment Variables:
    SUPERADMIN_EMAIL: Super admin email
    SUPERADMIN_PASSWORD: Super admin password
    SUPERADMIN_NAME: Super admin full name
    CREATE_SAMPLE_TENANT: Create sample tenant
"""

import argparse
import logging
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any
from contextlib import contextmanager

from dotenv import load_dotenv

from database import (
    SessionLocal,
    check_db_health,
    wait_for_db,
    retry_on_db_error,
)
from models import (
    User,
    Tenant,
    Membership,
    RoleEnum,
    ConnectorCategory,
    ConnectorCatalog,
    Connector,
    RestrictedDomain,
    SuperAdminRole,
)
from auth import hash_password

load_dotenv()

from utils.logger import setup_logging
setup_logging()
logger = logging.getLogger(__name__)


class SeedingError(Exception):
    """Custom exception for seeding errors."""
    pass


class SeedingContext:
    """
    Context manager for seeding operations with dry-run support.
    
    Attributes:
        dry_run: If True, changes are not committed to the database
        stats: Dictionary tracking created/skipped entities
    """
    
    def __init__(self, dry_run: bool = False):
        self.dry_run = dry_run
        self.stats: Dict[str, Dict[str, int]] = {
            "superadmin": {"created": 0, "skipped": 0, "errors": 0},
            "tenant": {"created": 0, "skipped": 0, "errors": 0},
            "users": {"created": 0, "skipped": 0, "errors": 0},
        }
    
    def log_action(self, entity_type: str, action: str, name: str) -> None:
        """Log a seeding action with dry-run prefix if applicable."""
        prefix = "[DRY-RUN] Would" if self.dry_run else ""
        if action == "create":
            logger.info(f"{prefix} Creating {entity_type}: {name}")
            self.stats[entity_type]["created"] += 1
        elif action == "skip":
            logger.info(f"{prefix} Skipping {entity_type} (already exists): {name}")
            self.stats[entity_type]["skipped"] += 1
        elif action == "error":
            logger.error(f"Error with {entity_type}: {name}")
            self.stats[entity_type]["errors"] += 1
    
    def get_summary(self) -> str:
        """Get a summary of seeding operations."""
        lines = ["\n" + "="*50, "SEEDING SUMMARY", "="*50]
        if self.dry_run:
            lines.append("MODE: DRY-RUN (no changes made)")
        else:
            lines.append("MODE: LIVE")
        lines.append("-"*50)
        
        for entity, counts in self.stats.items():
            total = counts["created"] + counts["skipped"] + counts["errors"]
            if total > 0:
                lines.append(
                    f"{entity.capitalize():15} | Created: {counts['created']:3} | "
                    f"Skipped: {counts['skipped']:3} | Errors: {counts['errors']:3}"
                )
        
        lines.append("="*50)
        return "\n".join(lines)


@contextmanager
def get_db_session(dry_run: bool = False):
    """
    Context manager for database sessions with dry-run support.
    
    Args:
        dry_run: If True, rollback instead of commit
        
    Yields:
        Session: Database session
    """
    db = SessionLocal()
    try:
        yield db
        if dry_run:
            logger.debug("Dry-run mode: rolling back transaction")
            db.rollback()
        else:
            db.commit()
    except Exception as e:
        db.rollback()
        raise
    finally:
        db.close()

@retry_on_db_error(max_attempts=3)
def create_super_admin(ctx: SeedingContext) -> Optional[User]:
    """
    Create initial super admin user (idempotent).
    
    If a super admin with the same email already exists, returns the existing user.
    Otherwise, creates a new super admin with credentials from environment variables.
    
    Args:
        ctx: SeedingContext for tracking operations and dry-run mode
    
    Returns:
        Optional[User]: The existing or created super admin user, or None if error occurs.
        
    Raises:
        SeedingError: If database error occurs during creation.
    """
    with get_db_session(dry_run=ctx.dry_run) as db:
        email = os.getenv("SUPERADMIN_EMAIL", "<SUPERADMIN_EMAIL>")
        password = os.getenv("SUPERADMIN_PASSWORD", "<SUPERADMIN_PASSWORD>")
        full_name = os.getenv("SUPERADMIN_NAME", "System Administrator")
        
        logger.debug(f"Checking for existing super admin with email: {email}")
        
        existing_superadmin = db.query(User).filter(
            User.email == email,
            User.superadmin.is_(True)
        ).first()

        if existing_superadmin:
            ctx.log_action("superadmin", "skip", email)
            logger.debug(f"Super admin ID: {existing_superadmin.id}")
            return existing_superadmin

        any_superadmin = db.query(User).filter(User.superadmin.is_(True)).first()
        if any_superadmin:
            logger.warning(
                f"A different super admin already exists: {any_superadmin.email}. "
                f"Creating additional super admin: {email}"
            )
        
        # Enforce minimum password length: if env is provided and < 8, skip creation
        if password and password != "<SUPERADMIN_PASSWORD>" and len(password) < 8:
            logger.error(
                "SUPERADMIN_PASSWORD is set but shorter than 8 characters. Skipping super admin creation."
            )
            ctx.log_action("superadmin", "error", email)
            return None

        ctx.log_action("superadmin", "create", email)
        
        if ctx.dry_run:
            return None
        
        superadmin = User(
            id=str(uuid.uuid4()),
            email=email,
            full_name=full_name,
            password_hash=hash_password(password[:72]),
            superadmin=True,
            auth_provider_enabled=False,  # Seed users bypass multi-provider auth
        )
        
        db.add(superadmin)
        db.flush()
        
        # Create super admin role entry
        super_admin_role = SuperAdminRole(
            id=str(uuid.uuid4()),
            user_id=superadmin.id,
            role="SUPER_ADMIN",
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
            created_by=superadmin.id
        )
        
        db.add(super_admin_role)
        db.flush()
        
        logger.info(f"Super admin created with ID: {superadmin.id}")
        return superadmin

@retry_on_db_error(max_attempts=3)
def create_sample_tenant(ctx: SeedingContext) -> Optional[Tenant]:
    """
    Create a sample tenant with admin and member users (idempotent).
    
    Creates a sample tenant named 'Demo Company' with:
    - One admin user (<DEMO_ADMIN_EMAIL>)
    - One member user (<DEMO_USER_EMAIL>)
    - One sample connector (Microsoft Teams)
    
    Args:
        ctx: SeedingContext for tracking operations and dry-run mode
    
    Returns:
        Optional[Tenant]: The created tenant or None if error occurs.
        
    Raises:
        SeedingError: If database error occurs during creation.
    """
    with get_db_session(dry_run=ctx.dry_run) as db:
        tenant_name = "Demo Company"
        
        existing_tenant = db.query(Tenant).filter(Tenant.name == tenant_name).first()
        if existing_tenant:
            ctx.log_action("tenant", "skip", tenant_name)
            return existing_tenant
        
        ctx.log_action("tenant", "create", tenant_name)
        
        if ctx.dry_run:
            ctx.log_action("users", "create", "<DEMO_ADMIN_EMAIL>")
            ctx.log_action("users", "create", "<DEMO_USER_EMAIL>")
            return None
        
        tenant = Tenant(
            id=str(uuid.uuid4()),
            name=tenant_name
        )
        db.add(tenant)
        db.flush()
        
        admin_email = os.getenv("DEMO_ADMIN_EMAIL", "<DEMO_ADMIN_EMAIL>")
        admin_password = os.getenv("DEMO_ADMIN_PASSWORD", "<DEMO_ADMIN_PASSWORD>")
        
        existing_admin = db.query(User).filter(User.email == admin_email).first()
        if not existing_admin:
            # Enforce minimum password length: if env is provided and < 8, skip creation
            if (
                admin_password
                and admin_password != "<DEMO_ADMIN_PASSWORD>"
                and len(admin_password) < 8
            ):
                logger.error(
                    "DEMO_ADMIN_PASSWORD is set but shorter than 8 characters. Skipping demo admin creation."
                )
                ctx.log_action("users", "error", admin_email)
            else:
                admin_user = User(
                    id=str(uuid.uuid4()),
                    email=admin_email,
                    full_name="Demo Admin",
                    password_hash=hash_password(admin_password[:72]),
                    superadmin=False,
                    auth_provider_enabled=False,  # Seed users bypass multi-provider auth
                )
                db.add(admin_user)
                db.flush()
                ctx.log_action("users", "create", admin_email)
                
                admin_membership = Membership(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant.id,
                    user_id=admin_user.id,
                    role=RoleEnum.ADMIN
                )
                db.add(admin_membership)
        else:
            ctx.log_action("users", "skip", admin_email)
        
        member_email = os.getenv("DEMO_USER_EMAIL", "<DEMO_USER_EMAIL>")
        member_password = os.getenv("DEMO_USER_PASSWORD", "<DEMO_USER_PASSWORD>")
        
        existing_member = db.query(User).filter(User.email == member_email).first()
        if not existing_member:
            # Enforce minimum password length: if env is provided and < 8, skip creation
            if (
                member_password
                and member_password != "<DEMO_USER_PASSWORD>"
                and len(member_password) < 8
            ):
                logger.error(
                    "DEMO_USER_PASSWORD is set but shorter than 8 characters. Skipping demo user creation."
                )
                ctx.log_action("users", "error", member_email)
            else:
                member_user = User(
                    id=str(uuid.uuid4()),
                    email=member_email,
                    full_name="Demo User",
                    password_hash=hash_password(member_password[:72]),
                    superadmin=False,
                    auth_provider_enabled=False,  # Seed users bypass multi-provider auth
                )
                db.add(member_user)
                db.flush()
                ctx.log_action("users", "create", member_email)
                
                member_membership = Membership(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant.id,
                    user_id=member_user.id,
                    role=RoleEnum.USER
                )
                db.add(member_membership)
        else:
            ctx.log_action("users", "skip", member_email)
        
        existing_connector = db.query(Connector).filter(
            Connector.id == "conn_demo_001"
        ).first()
        
        if not existing_connector:
            connector = Connector(
                id="conn_demo_001",
                tenant_id=tenant.id,
                name="Microsoft Teams",
                category="Communication",
                type="Communication",
                external_url="https://teams.microsoft.com"
            )
        
        logger.info(f"Sample tenant created with ID: {tenant.id}")
        return tenant


def seed_restricted_domains():
    """
    Seed the restricted domains table with default domains
    """
    db = SessionLocal()
    try:
        default_domains = [
            "gmail.com",
            "yahoo.com"
        ]
        
        for domain_name in default_domains:
            existing_domain = db.query(RestrictedDomain).filter(
                RestrictedDomain.domain == domain_name
            ).first()
            
            if existing_domain:
                logger.info(f"Domain '{domain_name}' already exists, skipping...")
                continue
            
            restricted_domain = RestrictedDomain(
                id=str(uuid.uuid4()),
                domain=domain_name,
                is_active=True,
                created_by="system"
            )
            
            db.add(restricted_domain)
            logger.info(f"Added restricted domain: {domain_name}")
        
        db.commit()
        logger.info("Successfully seeded restricted domains!")
        
    except Exception as e:
        logger.error(f"Error seeding restricted domains: {e}")
        db.rollback()
    finally:
        db.close()


def seed_all(dry_run: bool = False, skip_superadmin: bool = False, skip_tenant: bool = False,
             wait_for_database: bool = False) -> bool:
    """Run all database seeding operations.
    
    Executes the complete seeding process:
    1. Creates database tables
    2. Creates super admin user
    3. Optionally creates sample tenant
    
    Returns:
        bool: True if seeding completed successfully, False otherwise
        
    Raises:
        SeedingError: If any seeding operation fails.
    """
    ctx = SeedingContext(dry_run=dry_run)
    
    logger.info("="*60)
    logger.info("ConnectX Database Seeding")
    logger.info("="*60)
    
    if dry_run:
        logger.info("MODE: DRY-RUN (no changes will be made)")
    
    db_url = os.getenv('DATABASE_URL', 'postgresql://user:***@localhost/connectx')
    masked_url = db_url.split('@')[-1] if '@' in db_url else db_url
    logger.info(f"Database: ...@{masked_url}")
    
    if wait_for_database:
        logger.info("Waiting for database to become available...")
        if not wait_for_db(max_attempts=30, delay=2.0):
            logger.error("Database connection failed. Aborting seeding.")
            return False
    else:
        health = check_db_health()
        if health["status"] != "healthy":
            logger.error(f"Database health check failed: {health.get('error')}")
            logger.info("Tip: Use --wait-for-db to wait for database availability")
            return False
        logger.info(f"Database connected (latency: {health['latency_ms']}ms)")
    
    if not skip_superadmin:
        logger.info("Creating super admin...")
        create_super_admin(ctx)
        
    logger.info("Database seeding completed!")
    return True


def parse_args() -> argparse.Namespace:
    """
    Parse command-line arguments.
    
    Returns:
        argparse.Namespace: Parsed arguments
    """
    parser = argparse.ArgumentParser(
        description="ConnectX Database Seeding Script",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python seed_users.py                    # Run full seeding
  python seed_users.py --dry-run          # Preview changes
  python seed_users.py --wait-for-db      # Wait for DB in containers
  python seed_users.py --skip-tenant      # Skip demo tenant creation

Environment Variables:
  SUPERADMIN_EMAIL      Super admin email
  SUPERADMIN_PASSWORD   Super admin password
  CREATE_SAMPLE_TENANT  Create demo tenant
        """
    )
    
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview changes without executing"
    )
    parser.add_argument(
        "--skip-superadmin",
        action="store_true",
        help="Skip super admin creation"
    )
    parser.add_argument(
        "--skip-tenant",
        action="store_true",
        help="Skip sample tenant creation"
    )
    parser.add_argument(
        "--wait-for-db",
        action="store_true",
        help="Wait for database to become available"
    )
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="Enable verbose (debug) logging"
    )
    
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    
    if args.verbose:
        logging.getLogger().setLevel(logging.DEBUG)
        logger.setLevel(logging.DEBUG)
    
    success = seed_all(
        dry_run=args.dry_run,
        skip_superadmin=args.skip_superadmin,
        skip_tenant=args.skip_tenant,
        wait_for_database=args.wait_for_db,
    )
    
    seed_restricted_domains()
    
    sys.exit(0 if success else 1)
    