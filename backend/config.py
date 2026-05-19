# config.py - Environment variables and settings
# 
# PURPOSE: Centralized configuration management for ConnectX application
# CHANGE: Added comprehensive documentation for all configuration sections
# 
# Configuration Sections:
# - Database: PostgreSQL connection settings
# - JWT: Authentication token configuration
# - Email: SMTP settings for notifications
# - File Storage: Upload handling and security
# - Integration: External service connections (AutoNXT, CARE)
# 
# Security Notes:
# - All sensitive values loaded from environment variables
# - Default values provided only for development
# - Integration URLs and keys pending deployment confirmation

import os
from typing import List, Any
from pydantic_settings import BaseSettings
from pydantic import Field, field_validator
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()


class Settings(BaseSettings):
    """Application settings with environment variable support
    
    PURPOSE: Centralized settings management with validation
    CHANGE: Enhanced documentation for each configuration section
    
    Environment Variables:
    - All settings can be overridden via environment variables
    - Use uppercase names (e.g., DATABASE_URL)
    - Prefix with CONNECTX_ if needed to avoid conflicts
    
    Validation:
    - Pydantic provides automatic type validation
    - Custom validators for complex requirements
    
    Database Configuration:
    - ConnectX application database via DATABASE_URL
    """
    
    model_config = {"extra": "ignore"}
    
    # Database Configuration (ConnectX Application)
    local_database_url: str = os.getenv("DATABASE_URL", "postgresql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:<DB_PORT>/<DB_NAME>")
    
    # Database Pool Configuration
    db_pool_size: int = int(os.getenv("DB_POOL_SIZE", "5"))
    db_max_overflow: int = int(os.getenv("DB_MAX_OVERFLOW", "10"))
    db_pool_timeout: int = int(os.getenv("DB_POOL_TIMEOUT", "30"))
    db_connect_timeout: int = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
    db_pool_recycle: int = int(os.getenv("DB_POOL_RECYCLE", "300"))
    db_retry_attempts: int = int(os.getenv("DB_RETRY_ATTEMPTS", "3"))
    db_retry_delay: float = float(os.getenv("DB_RETRY_DELAY", "1.0"))
    db_retry_backoff: float = float(os.getenv("DB_RETRY_BACKOFF", "2.0"))
    
    @property
    def database_url(self) -> str:
        """Returns the ConnectX application database URL"""
        return self.local_database_url
    
    # JWT Configuration
    jwt_secret: str = os.getenv("JWT_SECRET", "<JWT_SECRET>")
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
    
    # Email Configuration
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_username: str = os.getenv("SMTP_USER", os.getenv("SMTP_USERNAME", ""))
    smtp_password: str = os.getenv("SMTP_PASS", os.getenv("SMTP_PASSWORD", ""))
    smtp_from_email: str = os.getenv("FROM_ADDR", os.getenv("SMTP_FROM_EMAIL", ""))
    smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
    
    # File Storage Configuration
    upload_dir: str = os.getenv("UPLOAD_DIR", "uploads")
    max_file_size: int = int(os.getenv("MAX_FILE_SIZE", "10485760"))  # 10MB
    allowed_extensions: str = os.getenv("ALLOWED_EXTENSIONS", "pdf,doc,docx,txt,jpg,jpeg,png,gif")
    
    # Application Configuration
    debug: bool = os.getenv("DEBUG", "false").lower() == "true"
    log_level: str = os.getenv("LOG_LEVEL", "INFO")
    skip_asset_download: bool = os.getenv("SKIP_ASSET_DOWNLOAD", "false").lower() == "true"
    trust_x_forwarded_proto: bool = os.getenv("TRUST_X_FORWARDED_PROTO", "false").lower() == "true"
    
    # Account Lockout Configuration
    account_lockout_max_attempts: int = int(os.getenv("ACCOUNT_LOCKOUT_MAX_ATTEMPTS", "5"))
    account_lockout_duration_minutes: int = int(os.getenv("ACCOUNT_LOCKOUT_DURATION_MINUTES", "5"))
    
    # Super Admin Configuration
    superadmin_email: str = os.getenv("SUPERADMIN_EMAIL", "<SUPERADMIN_EMAIL>")
    superadmin_password: str = os.getenv("SUPERADMIN_PASSWORD", "<SUPERADMIN_PASSWORD>")
    superadmin_name: str = os.getenv("SUPERADMIN_NAME", "System Administrator")
    
    # Sample Tenant Configuration
    create_sample_tenant: bool = os.getenv("CREATE_SAMPLE_TENANT", "true").lower() == "true"
    demo_admin_email: str = os.getenv("DEMO_ADMIN_EMAIL", "<DEMO_ADMIN_EMAIL>")
    demo_admin_password: str = os.getenv("DEMO_ADMIN_PASSWORD", "<DEMO_ADMIN_PASSWORD>")
    demo_user_email: str = os.getenv("DEMO_USER_EMAIL", "<DEMO_USER_EMAIL>")
    demo_user_password: str = os.getenv("DEMO_USER_PASSWORD", "<DEMO_USER_PASSWORD>")
    
    # Frontend Configuration
    frontend_url: str = os.getenv("FRONTEND_URL", "http://localhost:3000")
    cors_origins: str = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173")
    cors_methods: str = os.getenv("CORS_METHODS", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
    cors_headers: str = os.getenv("CORS_HEADERS", "Authorization,Content-Type")
    
    # AutoNXT Integration (VM Deployment)
    # PURPOSE: Configuration for automated testing service integration
    # CHANGE: Updated to use env override with VM endpoint default
    # 
    # Notes:
    # - Default endpoint: http://10.10.17.167:5000
    # - Override via AUTONXT_BASE_URL per environment/laptop
    # - API key is service-level authentication (not user-specific)
    # - All requests include tenant context via headers for security
    # - Service will gracefully handle missing configuration during development
    autonxt_base_url: str = os.getenv("AUTONXT_BASE_URL", "http://10.10.17.167:5000")    # AutoNXT deployed VM
    autonxt_api_key: str = os.getenv("AUTONXT_API_KEY", "")                           # Service-level auth key (if needed)

    # CARE Integration (VM Deployment)
    # PURPOSE: Configuration for monitoring service integration
    # CHANGE: Updated to use env override with VM endpoint default
    #
    # Notes:
    # - Default endpoint: http://10.10.17.167:8001
    # - Override via CARE_BASE_URL per environment/laptop
    # - API key is service-level authentication (not user-specific)
    # - All requests include tenant context via headers for security
    care_base_url: str = os.getenv("CARE_BASE_URL", "http://10.10.17.167:5000")  # VM CARE endpoint
    care_api_key: str = os.getenv("CARE_API_KEY", "")  # service-level auth key for CARE

    # Google OAuth Configuration
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")


# Global settings instance
settings = Settings()
