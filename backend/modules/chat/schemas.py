from typing import Optional
from pydantic import BaseModel, Field


class ChatMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    module: str = Field(..., description="lab | integration | monitoring | testing | support | general")
    conversation_id: Optional[str] = None


class ChatHistoryRequest(BaseModel):
    conversation_id: str
    limit: int = Field(default=50, ge=1, le=200)


class ChatFeedbackRequest(BaseModel):
    message_id: str
    rating: int = Field(..., description="1 = helpful, -1 = not helpful")

    def validate_rating(self) -> None:
        if self.rating not in (1, -1):
            raise ValueError("rating must be 1 or -1")


class ConversationStartResponse(BaseModel):
    conversation_id: str


class ChatMessageResponse(BaseModel):
    id: str
    role: str
    content: str
    intent: Optional[str]
    created_at: Optional[str]
    flagged: bool
