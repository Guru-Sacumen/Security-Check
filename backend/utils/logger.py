"""
Centralized logging utility for ConnectX backend.

Provides structured logging with consistent formatting across all modules.
Follows production-level standards with proper log levels and context.

Usage:
    1. Call setup_logging() once at application startup (in main.py)
    2. In modules, use: logger = logging.getLogger(__name__)
    3. All loggers will inherit the centralized configuration
"""

import logging
import os
import sys
from typing import Optional

# Flag to ensure logging is only configured once
_logging_configured = False

# Standard log format for the entire application
LOG_FORMAT = "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"
LOG_DATE_FORMAT = "%Y-%m-%d %H:%M:%S"


def setup_logging(level: Optional[str] = None) -> None:
    """
    Configure centralized logging for the entire application.
    
    This function should be called ONCE at application startup (in main.py).
    All loggers created with logging.getLogger(__name__) will inherit this config.

    Args:
        level: Log level (DEBUG, INFO, WARNING, ERROR, CRITICAL).
               Defaults to INFO, can be overridden by LOG_LEVEL env var.
    """
    global _logging_configured
    
    if _logging_configured:
        return
    
    # Determine log level from argument, environment, or default
    log_level_str = level or os.getenv("LOG_LEVEL", "INFO").upper()
    log_level = getattr(logging, log_level_str, logging.INFO)
    
    # Configure the root logger
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)
    
    # Remove any existing handlers to avoid duplicates
    root_logger.handlers.clear()
    
    # Create console handler with consistent formatting
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(log_level)
    console_handler.setFormatter(logging.Formatter(
        fmt=LOG_FORMAT,
        datefmt=LOG_DATE_FORMAT
    ))
    root_logger.addHandler(console_handler)
    
    # Suppress noisy third-party loggers
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    # Keep uvicorn access logs at INFO level to show HTTP requests
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)
    
    _logging_configured = True


def get_logger(name: str) -> logging.Logger:
    """
    Get a logger instance for the specified module.
    
    This function returns a logger that inherits from the root logger
    configured by setup_logging(). If setup_logging() hasn't been called,
    the logger will use Python's default configuration.

    Args:
        name: The name of the module (typically __name__)

    Returns:
        A Logger instance
    """
    return logging.getLogger(name)


def log_error(
    logger: logging.Logger,
    message: str,
    error: Optional[Exception] = None,
    context: Optional[dict] = None
) -> None:
    """
    Log an error with optional exception and context information.

    Args:
        logger: The logger instance to use
        message: The error message
        error: Optional exception object
        context: Optional dictionary with additional context
    """
    log_message = message
    if context:
        context_str = " | ".join(f"{k}={v}" for k, v in context.items())
        log_message = f"{message} | {context_str}"
    
    if error:
        logger.error(log_message, exc_info=True)
    else:
        logger.error(log_message)


def log_warning(
    logger: logging.Logger,
    message: str,
    context: Optional[dict] = None
) -> None:
    """
    Log a warning with optional context information.

    Args:
        logger: The logger instance to use
        message: The warning message
        context: Optional dictionary with additional context
    """
    log_message = message
    if context:
        context_str = " | ".join(f"{k}={v}" for k, v in context.items())
        log_message = f"{message} | {context_str}"
    
    logger.warning(log_message)


def log_info(
    logger: logging.Logger,
    message: str,
    context: Optional[dict] = None
) -> None:
    """
    Log an info message with optional context information.

    Args:
        logger: The logger instance to use
        message: The info message
        context: Optional dictionary with additional context
    """
    log_message = message
    if context:
        context_str = " | ".join(f"{k}={v}" for k, v in context.items())
        log_message = f"{message} | {context_str}"
    
    logger.info(log_message)
