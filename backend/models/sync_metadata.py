# models/sync_metadata.py - Sync state tracking for incremental sync
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Text
from models.base import Base


class SyncMetadata(Base):
    """
    Tracks sync state for incremental sync detection.

    Stores:
    - file_hash: SHA256 hash of the Excel file to detect if file changed
    - row_checksums: JSON mapping of connector_id -> row checksum
    - last_synced_at: Timestamp of last successful sync
    - sync_type: Which sync script wrote this record
    """

    __tablename__ = "sync_metadata"

    id = Column(String, primary_key=True)
    sync_type = Column(String, nullable=False, unique=True)
    file_hash = Column(String(64), nullable=True)
    row_checksums = Column(Text, nullable=True)
    last_synced_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
