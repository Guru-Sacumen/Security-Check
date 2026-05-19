# Shared cache for Google OAuth deduplication
import time
from collections import defaultdict

# Global cache to prevent duplicate code processing
processed_codes = defaultdict(float)
CODE_EXPIRY_TIME = 300  # 5 minutes

def is_code_processed(code: str) -> bool:
    """Check if a code has already been processed."""
    current_time = time.time()
    return code in processed_codes and (current_time - processed_codes[code]) < CODE_EXPIRY_TIME

def mark_code_processed(code: str) -> None:
    """Mark a code as processed."""
    processed_codes[code] = time.time()

def cleanup_old_codes() -> None:
    """Clean up expired codes."""
    current_time = time.time()
    old_codes = [code for code, timestamp in processed_codes.items() 
                 if current_time - timestamp > CODE_EXPIRY_TIME]
    for old_code in old_codes:
        del processed_codes[old_code]
