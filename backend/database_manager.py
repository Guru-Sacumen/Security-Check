"""Database Manager - Centralized database connection management.

PURPOSE: Manage ConnectX application database connections
SECURITY: Ensures proper isolation and connection management
"""
import logging
import os
import time
from contextlib import contextmanager
from typing import Generator, Optional

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session, declarative_base, sessionmaker

load_dotenv()
logger = logging.getLogger(__name__)


class DatabaseManager:
    """
    Manages the ConnectX application database connection.
    
    Features:
    - Connection pooling
    - Independent session management
    - Proper error isolation
    - Health check
    """
    
    def __init__(self):
        """Initialize database manager with configuration"""
        raw_db_url = os.getenv(
            "DATABASE_URL",
            "postgresql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:<DB_PORT>/<DB_NAME>"
        )
        self.main_db_url = raw_db_url.replace("+asyncpg", "")
        
        # Connection pool settings
        self.pool_size = int(os.getenv("DB_POOL_SIZE", "5"))
        self.max_overflow = int(os.getenv("DB_MAX_OVERFLOW", "10"))
        self.pool_timeout = int(os.getenv("DB_POOL_TIMEOUT", "30"))
        self.pool_recycle = int(os.getenv("DB_POOL_RECYCLE", "300"))
        
        # Initialize engines
        self._main_engine = None
        self._main_session_factory = None
        
        # Base class for models
        self.MainBase = declarative_base()
    
    @property
    def main_engine(self):
        """Lazy-load main database engine"""
        if self._main_engine is None:
            logger.info("Initializing ConnectX main database engine")
            self._main_engine = create_engine(
                self.main_db_url,
                pool_size=self.pool_size,
                max_overflow=self.max_overflow,
                pool_timeout=self.pool_timeout,
                pool_recycle=self.pool_recycle,
                pool_pre_ping=True,
                echo=False,
            )
        return self._main_engine
    
    @property
    def MainSessionLocal(self):
        """Get main database session factory"""
        if self._main_session_factory is None:
            self._main_session_factory = sessionmaker(
                bind=self.main_engine,
                autoflush=False,
                autocommit=False,
            )
        return self._main_session_factory
    
    def get_main_db(self) -> Generator[Session, None, None]:
        """
        Get main database session with automatic cleanup.
        
        Yields:
            Session: Main database session
            
        Example:
            >>> for db in db_manager.get_main_db():
            ...     users = db.query(User).all()
        """
        db = self.MainSessionLocal()
        try:
            yield db
        except Exception as e:
            logger.error(f"Main database session error: {e}")
            db.rollback()
            raise
        finally:
            db.close()
    
    @contextmanager
    def main_session(self):
        """
        Context manager for main database session.
        
        Example:
            >>> with db_manager.main_session() as db:
            ...     user = db.query(User).first()
        """
        db = self.MainSessionLocal()
        try:
            yield db
            db.commit()
        except Exception as e:
            logger.error(f"Main database transaction error: {e}")
            db.rollback()
            raise
        finally:
            db.close()
    
    def check_main_db_health(self) -> dict:
        """
        Check main database connectivity and health.
        
        Returns:
            dict: Health check result with status and details
        """
        result = {
            "database": "main",
            "status": "unhealthy",
            "latency_ms": None,
            "error": None
        }
        
        try:
            start = time.time()
            
            with self.main_session() as db:
                db.execute(text("SELECT 1"))
            
            latency = (time.time() - start) * 1000
            result.update({
                "status": "healthy",
                "latency_ms": round(latency, 2)
            })
            logger.debug(f"Main database health check passed: latency={latency:.2f}ms")
            
        except Exception as e:
            # Log the real error server-side but don't expose it in response
            logger.error(f"Main database health check failed: {e}")
            # Remove error details from public response
            result["error"] = "Database connection failed"
        
        return result
    
    def check_all_databases(self) -> dict:
        """
        Check health of all databases.
        
        Returns:
            dict: Combined health check results
        """
        return {
            "main": self.check_main_db_health()
        }
    
    def dispose_all(self):
        """Dispose all database engines and close connections"""
        if self._main_engine:
            logger.info("Disposing main database engine")
            self._main_engine.dispose()
            self._main_engine = None
            self._main_session_factory = None
        


# Global database manager instance
db_manager = DatabaseManager()

# Backward compatibility exports
engine = db_manager.main_engine
SessionLocal = db_manager.MainSessionLocal
Base = db_manager.MainBase
get_db_session = db_manager.get_main_db

