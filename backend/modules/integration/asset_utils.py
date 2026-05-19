import base64
from typing import Optional, Tuple


def as_text(content: bytes | None) -> str | None:
    if not content:
        return None
    return content.decode("utf-8", errors="replace")


def format_logo_data(content: bytes | None, content_type: str | None) -> str | None:
    if not content:
        return None
    mime = (content_type or "").split(";")[0]
    if not mime.startswith("image/"):
        mime = "image/png"
    encoded = base64.b64encode(content).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def parse_data_url(value: str | None) -> Tuple[bytes | None, str | None]:
    normalized = str(value or "").strip()
    if not normalized.startswith("data:"):
        return None, None
    try:
        header, _, payload = normalized.partition(",")
        if not payload:
            return None, None
        _, meta = header.split("data:", 1)
        content_type = meta.split(";")[0] if ";" in meta else meta
        decoded = base64.b64decode(payload)
        return decoded, content_type or "image/png"
    except Exception:
        return None, None


def parse_text_blob(value: str | None, default_type: str) -> Tuple[bytes | None, str | None]:
    normalized = str(value or "").strip()
    if not normalized:
        return None, None
    if normalized.startswith("data:"):
        return None, None
    if normalized.startswith("http://") or normalized.startswith("https://"):
        return None, None
    return normalized.encode("utf-8"), default_type
