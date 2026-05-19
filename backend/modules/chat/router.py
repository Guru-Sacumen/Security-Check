import logging
import os
import time
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from auth import get_db
from auth.dependencies import get_current_user_with_tenant
from models.user import User

from .schemas import ChatMessageRequest, ChatFeedbackRequest, ChatMessageResponse
from .service import ChatService

logger = logging.getLogger(__name__)

RATE_LIMIT = int(os.getenv("CHAT_RATE_LIMIT_PER_MINUTE", "15"))

VALID_MODULES = {"lab-validation", "pre-built", "agentic-monitor", "automated-testing", "support", "general"}

# In-memory sliding-window rate limiter (per user_id).
# For multi-worker deployments, replace with a Redis-backed limiter.
_rate_store: dict[str, list[float]] = defaultdict(list)

def _enforce_rate_limit(user_id: str) -> None:
    now = time.time()
    window_start = now - 60
    history = _rate_store[user_id]
    history[:] = [t for t in history if t > window_start]
    if len(history) >= RATE_LIMIT:
        logger.warning(f"[rate_limit] user={user_id} exceeded {RATE_LIMIT} msg/min")
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Please wait before sending another message.")
    history.append(now)

router = APIRouter(prefix="/chat", tags=["chat"])


def _get_service(
    user_with_tenant=Depends(get_current_user_with_tenant),
    db: Session = Depends(get_db),
) -> tuple[ChatService, Session, str, str, str, str | None]:
    """Returns (service, db, tenant_id, user_id, role, auth_token)."""
    tenant_id = user_with_tenant.tenant_id
    user = user_with_tenant.user
    if not tenant_id:
        raise HTTPException(status_code=400, detail="No tenant context in token.")
    role = getattr(user, "role", "user")
    auth_token = getattr(user_with_tenant, "token", None)
    return ChatService(db=db), db, tenant_id, str(user.id), str(role), auth_token


def _save_active_conv(db: Session, user_id: str, conversation_id: str) -> None:
    """Persist the latest conversation ID on the user row for cross-device resumption."""
    try:
        db.query(User).filter(User.id == user_id).update({"active_conv_id": conversation_id})
        db.commit()
    except Exception:
        db.rollback()


@router.post("/message")
def send_message(
    body: ChatMessageRequest,
    deps=Depends(_get_service),
):
    """
    Send a chat message and receive a streaming SSE response.

    SSE event types:
      start  — {"model": "..."}
      token  — {"content": "..."}  (streamed per token)
      replace — {"content": "..."} (sent if response was blocked, replaces streamed tokens)
      done   — {"intent": "...", "flagged": bool}
      error  — {"message": "..."}
    """
    service, db, tenant_id, user_id, role, auth_token = deps

    _enforce_rate_limit(user_id)

    logger.info(f"[router.send_message] tenant={tenant_id} user={user_id} module={body.module} conv={body.conversation_id}")

    if body.module not in VALID_MODULES:
        raise HTTPException(status_code=400, detail=f"Invalid module. Choose from: {sorted(VALID_MODULES)}")

    # Enforce tenant module visibility
    enabled = service.get_enabled_modules(tenant_id)
    if body.module not in enabled:
        raise HTTPException(status_code=403, detail=f"Module '{body.module}' is not enabled for your organization.")

    # Ensure conversation exists
    conversation_id = service.get_or_create_conversation(
        conversation_id=body.conversation_id,
        module=body.module,
        tenant_id=tenant_id,
        user_id=user_id,
    )
    _save_active_conv(db, user_id, conversation_id)

    logger.debug(f"[router.send_message] resolved conv_id={conversation_id}")

    def stream():
        yield from service.handle_message(
            conversation_id=conversation_id,
            user_message=body.message,
            module=body.module,
            tenant_id=tenant_id,
            user_id=user_id,
            role=role,
            auth_token=auth_token,
        )

    logger.info(f"[router.send_message] starting SSE stream conv={conversation_id}")
    return StreamingResponse(stream(), media_type="text/event-stream")


@router.get("/history/{conversation_id}")
def get_history(
    conversation_id: str,
    limit: int = 50,
    deps=Depends(_get_service),
):
    """Return the message history for a conversation (tenant-scoped)."""
    service, db, tenant_id, _, _, _ = deps
    messages = service.get_history(
        conversation_id=conversation_id,
        tenant_id=tenant_id,
        limit=min(limit, 200),
    )
    return {"conversation_id": conversation_id, "messages": messages}


@router.post("/conversation")
def start_conversation(
    module: str,
    deps=Depends(_get_service),
):
    """Create a new conversation and return its ID. Optional — /message auto-creates one too."""
    if module not in VALID_MODULES:
        raise HTTPException(status_code=400, detail=f"Invalid module.")
    service, db, tenant_id, user_id, _, _ = deps
    conversation_id = service.get_or_create_conversation(
        conversation_id=None,
        module=module,
        tenant_id=tenant_id,
        user_id=user_id,
    )
    _save_active_conv(db, user_id, conversation_id)
    return {"conversation_id": conversation_id}


@router.get("/modules")
def get_enabled_modules(deps=Depends(_get_service)):
    """Return the list of chat module keys enabled for this tenant."""
    service, db, tenant_id, _, _, _ = deps
    return {"modules": service.get_enabled_modules(tenant_id)}


@router.get("/conversations")
def list_conversations(
    limit: int = 20,
    deps=Depends(_get_service),
):
    """Return recent conversations for this user (newest first)."""
    service, db, tenant_id, user_id, _, _ = deps
    convs = service.list_conversations(
        tenant_id=tenant_id,
        user_id=user_id,
        limit=min(limit, 50),
    )
    return {"conversations": convs}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    deps=Depends(_get_service),
):
    """Delete a conversation and all its messages (tenant + user scoped)."""
    service, db, tenant_id, user_id, _, _ = deps
    deleted = service.delete_conversation(
        conversation_id=conversation_id,
        tenant_id=tenant_id,
        user_id=user_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"status": "deleted"}


@router.post("/feedback")
def submit_feedback(
    body: ChatFeedbackRequest,
    deps=Depends(_get_service),
):
    """Submit thumbs up (1) or thumbs down (-1) on an assistant message."""
    if body.rating not in (1, -1):
        raise HTTPException(status_code=400, detail="rating must be 1 or -1")
    service, db, tenant_id, _, _, _ = deps
    service.save_feedback(
        message_id=body.message_id,
        tenant_id=tenant_id,
        rating=body.rating,
    )
    return {"status": "ok"}
