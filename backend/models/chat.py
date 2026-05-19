import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, DateTime, ForeignKey, Boolean, Text,
    Integer, Numeric, Index,
)
from database import Base


def _gen_uuid() -> str:
    return str(uuid.uuid4())


class ChatConversation(Base):
    __tablename__ = "chat_conversations"

    id = Column(String, primary_key=True, default=_gen_uuid)
    tenant_id = Column(String, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    module = Column(String(50), nullable=False)   # lab | integration | monitoring | testing | support | general
    status = Column(String(20), default="active", nullable=False)   # active | escalated | closed
    turn_count = Column(Integer, default=0, nullable=False)
    summary = Column(Text, nullable=True)         # rolling Haiku/LLM summary (NULL until turn 6)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index("ix_chat_conv_tenant", "tenant_id"),
        Index("ix_chat_conv_user", "user_id"),
    )


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String, primary_key=True, default=_gen_uuid)
    conversation_id = Column(String, ForeignKey("chat_conversations.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False)        # user | assistant
    content = Column(Text, nullable=False)           # raw message text only, never the assembled prompt
    intent = Column(String(50), nullable=True)       # classified intent (set on assistant messages)
    model_used = Column(String(80), nullable=True)   # e.g. deepseek-chat | claude-sonnet-4-6
    input_tokens = Column(Integer, nullable=True)
    output_tokens = Column(Integer, nullable=True)
    cache_hit = Column(Boolean, default=False, nullable=True)
    grader_score = Column(Numeric(3, 2), nullable=True)   # 0.00 – 1.00
    flagged = Column(Boolean, default=False, nullable=False)
    is_summarized = Column(Boolean, default=False, nullable=False)  # TRUE once captured in conversation.summary
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index("ix_chat_msg_conv", "conversation_id"),
        Index("ix_chat_msg_flagged", "flagged"),
    )


class ChatFeedback(Base):
    __tablename__ = "chat_feedback"

    id = Column(String, primary_key=True, default=_gen_uuid)
    message_id = Column(String, ForeignKey("chat_messages.id", ondelete="CASCADE"), nullable=False)
    tenant_id = Column(String, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True)
    rating = Column(Integer, nullable=False)    # 1 = helpful, -1 = not helpful
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
