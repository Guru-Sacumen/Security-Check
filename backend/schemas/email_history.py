# schemas/email_history.py - Email history schemas for ConnectX platform
from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional


class EmailHistoryBase(BaseModel):
    subject: str = Field(..., min_length=1, max_length=255)
    message: str = Field(..., min_length=1, max_length=5000)
    recipient_email: str = Field(..., min_length=5, max_length=255)


class EmailHistoryCreate(EmailHistoryBase):
    access_request_id: str = Field(..., min_length=1)
    sent_by_user_id: Optional[str] = None


class EmailHistoryResponse(EmailHistoryBase):
    id: str
    access_request_id: str
    sent_at: datetime
    sent_by_user_id: Optional[str] = None
    email_status: str
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True


class EmailHistoryList(BaseModel):
    emails: list[EmailHistoryResponse]
    total: int
