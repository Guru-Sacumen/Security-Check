"""Database connection and session management for ConnectX.

This module provides production-ready database connectivity with:
- Connection pooling with configurable limits
- Retry logic for transient failures
- Connection timeout configuration
- Health check functionality
- Graceful error handling

IMPORTANT: This module now uses the centralized database_manager for proper
database segregation. See DATABASE_SEGREGATION.md for details.

Environment Variables:
    DATABASE_URL: PostgreSQL connection string
    DB_POOL_SIZE: Connection pool size (default: 5)
    DB_MAX_OVERFLOW: Max overflow connections (default: 10)
    DB_POOL_TIMEOUT: Pool checkout timeout in seconds (default: 30)
    DB_CONNECT_TIMEOUT: Connection timeout in seconds (default: 10)
    DB_POOL_RECYCLE: Connection recycle time in seconds (default: 300)
"""

import os
import logging
import time
from functools import wraps
from typing import Generator, Callable, Any, Optional

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base, Session
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from database_manager import db_manager

load_dotenv()

logger = logging.getLogger(__name__)

# Backward compatibility exports from database_manager
engine = db_manager.main_engine
SessionLocal = db_manager.MainSessionLocal
Base = db_manager.MainBase

# Database configuration (for reference only, actual config in database_manager)
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:<DB_PORT>/<DB_NAME>"
)

# Connection pool settings (for reference only)
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "5"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "10"))
DB_POOL_TIMEOUT = int(os.getenv("DB_POOL_TIMEOUT", "30"))
DB_CONNECT_TIMEOUT = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
DB_POOL_RECYCLE = int(os.getenv("DB_POOL_RECYCLE", "300"))

# Retry settings
DB_RETRY_ATTEMPTS = int(os.getenv("DB_RETRY_ATTEMPTS", "3"))
DB_RETRY_DELAY = float(os.getenv("DB_RETRY_DELAY", "1.0"))
DB_RETRY_BACKOFF = float(os.getenv("DB_RETRY_BACKOFF", "2.0"))


def check_db_health() -> dict:
    """
    Check database connectivity and health.
    Uses centralized database manager for proper isolation.
    
    Returns:
        dict: Health check result with status and details
        
    Example:
        >>> result = check_db_health()
        >>> result
        {'status': 'healthy', 'latency_ms': 5.2, 'pool_size': 5, 'checked_out': 1}
    """
    return db_manager.check_main_db_health()


def retry_on_db_error(
    max_attempts: int = DB_RETRY_ATTEMPTS,
    delay: float = DB_RETRY_DELAY,
    backoff: float = DB_RETRY_BACKOFF,
    exceptions: tuple = (OperationalError,)
) -> Callable:
    """
    Decorator for retrying database operations on transient failures.
    
    Args:
        max_attempts: Maximum number of retry attempts
        delay: Initial delay between retries in seconds
        backoff: Multiplier for delay after each retry
        exceptions: Tuple of exception types to catch and retry
        
    Returns:
        Callable: Decorated function with retry logic
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            last_exception = None
            current_delay = delay
            
            for attempt in range(1, max_attempts + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions as e:
                    last_exception = e
                    if attempt < max_attempts:
                        logger.warning(
                            f"Database operation failed (attempt {attempt}/{max_attempts}): {e}. "
                            f"Retrying in {current_delay:.1f}s..."
                        )
                        time.sleep(current_delay)
                        current_delay *= backoff
                    else:
                        logger.error(
                            f"Database operation failed after {max_attempts} attempts: {e}"
                        )
            
            raise last_exception
        return wrapper
    return decorator


def wait_for_db(
    max_attempts: int = 30,
    delay: float = 2.0,
    timeout: Optional[float] = None
) -> bool:
    """
    Wait for database to become available.
    
    Useful for containerized deployments where the database may not be
    immediately available when the application starts.
    
    Args:
        max_attempts: Maximum number of connection attempts
        delay: Delay between attempts in seconds
        timeout: Total timeout in seconds (overrides max_attempts if set)
        
    Returns:
        bool: True if database is available, False otherwise
    """
    start_time = time.time()
    attempt = 0
    
    logger.info("Waiting for database connection...")
    
    while attempt < max_attempts:
        if timeout and (time.time() - start_time) >= timeout:
            logger.error(f"Database connection timeout after {timeout}s")
            return False
        
        attempt += 1
        health = check_db_health()
        
        if health["status"] == "healthy":
            logger.info(
                f"Database connected after {attempt} attempt(s), "
                f"latency: {health['latency_ms']}ms"
            )
            return True
        
        logger.warning(
            f"Database not ready (attempt {attempt}/{max_attempts}): {health.get('error', 'Unknown error')}"
        )
        time.sleep(delay)
    
    logger.error(f"Database connection failed after {max_attempts} attempts")
    return False


def get_db_session() -> Generator[Session, None, None]:
    """
    Get a database session with automatic cleanup.
    
    This is a generator function that yields a database session and
    ensures proper cleanup regardless of success or failure.
    
    Yields:
        Session: Database session
        
    Example:
        >>> for db in get_db_session():
        ...     users = db.query(User).all()
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_pool_status() -> dict:
    """
    Get current connection pool status.
    
    Returns:
        dict: Pool status with size, checked out, and overflow info
    """
    pool = engine.pool
    return {
        "pool_size": DB_POOL_SIZE,
        "max_overflow": DB_MAX_OVERFLOW,
        "checked_out": pool.checkedout() if hasattr(pool, 'checkedout') else None,
        "checked_in": pool.checkedin() if hasattr(pool, 'checkedin') else None,
        "overflow": pool.overflow() if hasattr(pool, 'overflow') else None,
        "invalid": pool.invalidatedcount() if hasattr(pool, 'invalidatedcount') else None,
    }
