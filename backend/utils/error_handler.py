"""
Centralized error handling utility for ConnectX backend.

Provides standardized error responses and exception handling
following production-level standards.
"""

from fastapi import HTTPException, status
from typing import Optional, Any
from utils.logger import get_logger, log_error

logger = get_logger(__name__)


class AppError(Exception):
    """
    Base application error class.

    Attributes:
        message: Human-readable error message
        status_code: HTTP status code
        error_code: Application-specific error code
    """

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        error_code: Optional[str] = None
    ):
        self.message = message
        self.status_code = status_code
        self.error_code = error_code or "INTERNAL_ERROR"
        super().__init__(self.message)


class NotFoundError(AppError):
    """Resource not found error."""

    def __init__(self, resource: str, identifier: Optional[str] = None):
        message = f"{resource} not found"
        if identifier:
            message = f"{resource} with id '{identifier}' not found"
        super().__init__(
            message=message,
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="NOT_FOUND"
        )


class ValidationError(AppError):
    """Validation error for invalid input."""

    def __init__(self, message: str):
        super().__init__(
            message=message,
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="VALIDATION_ERROR"
        )


class AuthenticationError(AppError):
    """Authentication error."""

    def __init__(self, message: str = "Authentication failed"):
        super().__init__(
            message=message,
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="AUTHENTICATION_ERROR"
        )


class AuthorizationError(AppError):
    """Authorization error for insufficient permissions."""

    def __init__(self, message: str = "Insufficient permissions"):
        super().__init__(
            message=message,
            status_code=status.HTTP_403_FORBIDDEN,
            error_code="AUTHORIZATION_ERROR"
        )


class ConflictError(AppError):
    """Conflict error for duplicate resources."""

    def __init__(self, message: str):
        super().__init__(
            message=message,
            status_code=status.HTTP_409_CONFLICT,
            error_code="CONFLICT_ERROR"
        )


def handle_exception(
    error: Exception,
    context: Optional[str] = None,
    user_message: Optional[str] = None
) -> HTTPException:
    """
    Handle an exception and return an appropriate HTTPException.

    Args:
        error: The exception to handle
        context: Optional context for logging
        user_message: Optional user-friendly message to return

    Returns:
        HTTPException with appropriate status code and message
    """
    log_context = {"context": context} if context else None
    
    if isinstance(error, AppError):
        log_error(logger, error.message, error, log_context)
        return HTTPException(
            status_code=error.status_code,
            detail=error.message
        )
    
    if isinstance(error, HTTPException):
        log_error(logger, str(error.detail), error, log_context)
        return error
    
    # For unexpected errors, log full details but return generic message
    log_error(logger, f"Unexpected error: {str(error)}", error, log_context)
    
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=user_message or "An unexpected error occurred. Please try again later."
    )


def safe_execute(
    operation: callable,
    context: str,
    user_message: Optional[str] = None,
    default_value: Any = None,
    raise_on_error: bool = True
) -> Any:
    """
    Safely execute an operation with proper error handling.

    Args:
        operation: The callable to execute
        context: Context description for logging
        user_message: Optional user-friendly error message
        default_value: Value to return if operation fails and raise_on_error is False
        raise_on_error: Whether to raise HTTPException on error

    Returns:
        The result of the operation or default_value on error

    Raises:
        HTTPException: If operation fails and raise_on_error is True
    """
    try:
        return operation()
    except Exception as error:
        if raise_on_error:
            raise handle_exception(error, context, user_message)
        else:
            log_error(logger, f"Operation failed: {context}", error)
            return default_value
