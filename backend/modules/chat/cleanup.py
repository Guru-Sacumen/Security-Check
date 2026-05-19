"""
Conversation cleanup job — removes stale conversations from the DB.

Runs as a background thread on a 24h interval.
Configurable via:
  CHAT_CONV_RETENTION_DAYS  — conversations inactive longer than this are deleted (default 30)
"""
import logging
import os
import threading
import time
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from models.chat import ChatConversation, ChatMessage, ChatFeedback

logger = logging.getLogger(__name__)

RETENTION_DAYS = int(os.getenv("CHAT_CONV_RETENTION_DAYS", "30"))
RUN_INTERVAL_SECONDS = 24 * 60 * 60  # 24 hours


def run_cleanup(db: Session) -> dict:
    """
    Delete conversations (and their messages/feedback) that have had no activity
    for longer than RETENTION_DAYS. Returns a summary dict for logging.
    """
    cutoff = datetime.utcnow() - timedelta(days=RETENTION_DAYS)
    logger.info(f"[cleanup] starting | cutoff={cutoff.date()} retention_days={RETENTION_DAYS}")

    try:
        stale = (
            db.query(ChatConversation)
            .filter(ChatConversation.updated_at < cutoff)
            .all()
        )

        stale_ids = [c.id for c in stale]
        count = len(stale_ids)

        if count == 0:
            logger.info("[cleanup] no stale conversations found")
            return {"deleted_conversations": 0, "deleted_messages": 0}

        # Delete feedback → messages → conversations (FK order)
        feedback_deleted = (
            db.query(ChatFeedback)
            .filter(ChatFeedback.message_id.in_(
                db.query(ChatMessage.id).filter(ChatMessage.conversation_id.in_(stale_ids))
            ))
            .delete(synchronize_session=False)
        )

        messages_deleted = (
            db.query(ChatMessage)
            .filter(ChatMessage.conversation_id.in_(stale_ids))
            .delete(synchronize_session=False)
        )

        db.query(ChatConversation).filter(ChatConversation.id.in_(stale_ids)).delete(synchronize_session=False)
        db.commit()

        logger.info(
            f"[cleanup] done | conversations={count} messages={messages_deleted} feedback={feedback_deleted}"
        )
        return {"deleted_conversations": count, "deleted_messages": messages_deleted}

    except Exception as exc:
        db.rollback()
        logger.error(f"[cleanup] failed: {exc}", exc_info=True)
        return {"deleted_conversations": 0, "deleted_messages": 0}


def _cleanup_loop(get_db_fn):
    """Background thread: run cleanup every 24h."""
    while True:
        try:
            db: Session = next(get_db_fn())
            try:
                run_cleanup(db)
            finally:
                db.close()
        except Exception as exc:
            logger.error(f"[cleanup] loop error: {exc}", exc_info=True)
        time.sleep(RUN_INTERVAL_SECONDS)


def start_cleanup_scheduler(get_db_fn) -> None:
    """Start the background cleanup thread. Call once on app startup."""
    if not os.getenv("CHAT_CONV_RETENTION_DAYS"):
        logger.info(f"[cleanup] CHAT_CONV_RETENTION_DAYS not set, using default {RETENTION_DAYS} days")

    t = threading.Thread(target=_cleanup_loop, args=(get_db_fn,), daemon=True, name="chat-cleanup")
    t.start()
    logger.info(f"[cleanup] scheduler started | retention={RETENTION_DAYS} days | interval=24h")
