# modules/lab/encryption.py
import os
import base64
from cryptography.fernet import Fernet

def _get_key() -> bytes:
    """Get encryption key from environment or generate a default one."""
    key = os.getenv("ENCRYPTION_KEY")
    if not key:
        # Fallback for local dev — in production always set ENCRYPTION_KEY in .env
        key = "random-string-for-local-dev"
    # Fernet needs a 32-byte url-safe base64 key
    return key.encode()

def encrypt_credentials(plain_text: str) -> str:
    """Encrypt a string using Fernet (AES-256)."""
    f = Fernet(_get_key())
    encrypted = f.encrypt(plain_text.encode())
    return encrypted.decode()

def decrypt_credentials(encrypted_text: str) -> str:
    """Decrypt a Fernet-encrypted string."""
    f = Fernet(_get_key())
    decrypted = f.decrypt(encrypted_text.encode())
    return decrypted.decode()
