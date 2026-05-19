"""
Unit tests for support module Pydantic schemas.

Tests validation, serialization, and edge cases for all support schemas.
"""

import pytest
from datetime import datetime, timezone
from pydantic import ValidationError

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))

from modules.support.schemas import (
    TicketCreate, TicketUpdate, TicketResponse,
    CommentCreate, CommentUpdate, CommentResponse,
    ModuleReference, ModuleEnum, PriorityEnum, StatusEnum,
    ClosureReasonEnum, VisibilityEnum, StatusCategoryEnum,
    BoardTicket, BoardColumn, BoardResponse,
    DuplicateSuggestionsRequest, DuplicateSuggestionsResponse,
    TicketCloseRequest,
    serialize_datetime
)


class TestSerializeDatetime:
    """Tests for datetime serialization helper."""

    def test_serialize_naive_datetime(self):
        """Test serializing naive datetime assumes UTC."""
        dt = datetime(2024, 1, 15, 10, 30, 0)
        result = serialize_datetime(dt)
        assert result.endswith('Z')
        assert '2024-01-15' in result

    def test_serialize_aware_datetime(self):
        """Test serializing timezone-aware datetime."""
        dt = datetime(2024, 1, 15, 10, 30, 0, tzinfo=timezone.utc)
        result = serialize_datetime(dt)
        assert result.endswith('Z')

    def test_serialize_none(self):
        """Test serializing None returns None."""
        result = serialize_datetime(None)
        assert result is None


class TestModuleReference:
    """Tests for ModuleReference schema."""

    def test_valid_module_reference(self):
        """Test creating valid module reference."""
        ref = ModuleReference(
            module=ModuleEnum.SUPPORT,
            resource_type="ticket",
            resource_id="123"
        )
        # With use_enum_values=True, module will be the string value
        assert ref.module == ModuleEnum.SUPPORT.value
        assert ref.resource_type == "ticket"
        assert ref.resource_id == "123"

    def test_module_reference_optional_fields(self):
        """Test module reference with optional fields."""
        ref = ModuleReference(module=ModuleEnum.PRE_BUILT_CONNECTORS)
        # With use_enum_values=True, module will be the string value
        assert ref.module == ModuleEnum.PRE_BUILT_CONNECTORS.value
        assert ref.resource_type is None
        assert ref.resource_id is None

    def test_module_reference_strips_whitespace(self):
        """Test that resource_type and resource_id are stripped."""
        ref = ModuleReference(
            module=ModuleEnum.LAB,
            resource_type="  sandbox  ",
            resource_id="  abc123  "
        )
        # With use_enum_values=True, module will be the string value
        assert ref.module == ModuleEnum.LAB.value
        assert ref.resource_type == "sandbox"
        assert ref.resource_id == "abc123"

    def test_module_reference_empty_string_validation(self):
        """Test that empty strings are rejected."""
        with pytest.raises(ValidationError):
            ModuleReference(
                module=ModuleEnum.SUPPORT,
                resource_type="   "
            )

    def test_module_reference_backward_compatibility(self):
        """Test that old DB values are converted to new display values."""
        ref = ModuleReference(
            module="pre_built_connectors",
            resource_type="connector",
            resource_id="conn-123"
        )
        # With use_enum_values=True, module will be the string value, not the enum
        assert ref.module == "Pre-Built Connectors"
        # Verify it matches the enum value
        assert ref.module == ModuleEnum.PRE_BUILT_CONNECTORS.value

    def test_module_reference_new_values_work(self):
        """Test that new display values work directly."""
        ref = ModuleReference(
            module="Pre-Built Connectors",
            resource_type="connector",
            resource_id="conn-456"
        )
        # With use_enum_values=True, module will be the string value
        assert ref.module == "Pre-Built Connectors"
        # Verify it matches the enum value
        assert ref.module == ModuleEnum.PRE_BUILT_CONNECTORS.value


class TestTicketCreate:
    """Tests for TicketCreate schema."""

    def test_valid_ticket_create(self):
        """Test creating valid ticket."""
        ticket = TicketCreate(
            title="Test Ticket",
            description="This is a test description.",
            priority=PriorityEnum.MEDIUM
        )
        assert ticket.title == "Test Ticket"
        assert ticket.description == "This is a test description."
        assert ticket.priority == PriorityEnum.MEDIUM
        assert ticket.force_create is False
        assert ticket.due_date is None

    def test_ticket_create_with_module_reference(self):
        """Test creating ticket with module reference."""
        from datetime import datetime, timedelta
        due_date = datetime.utcnow() + timedelta(days=5)
        
        ticket = TicketCreate(
            title="Integration Issue",
            description="Problem with connector.",
            priority=PriorityEnum.HIGH,
            due_date=due_date,
            module_reference=ModuleReference(
                module=ModuleEnum.PRE_BUILT_CONNECTORS,
                resource_type="connector",
                resource_id="conn-123"
            )
        )
        # With use_enum_values=True, module will be the string value
        assert ticket.module_reference.module == ModuleEnum.PRE_BUILT_CONNECTORS.value
        assert ticket.due_date == due_date

    def test_ticket_create_title_validation(self):
        """Test title minimum length validation."""
        with pytest.raises(ValidationError):
            TicketCreate(
                title="",
                description="Valid description"
            )

    def test_ticket_create_title_strips_whitespace(self):
        """Test that title is stripped of whitespace."""
        ticket = TicketCreate(
            title="  Test Title  ",
            description="Description"
        )
        assert ticket.title == "Test Title"

    def test_ticket_create_description_max_length(self):
        """Test description maximum length validation."""
        long_description = "x" * 10001
        with pytest.raises(ValidationError):
            TicketCreate(
                title="Test",
                description=long_description
            )

    def test_ticket_create_default_priority(self):
        """Test default priority is MEDIUM."""
        ticket = TicketCreate(
            title="Test",
            description="Description"
        )
        assert ticket.priority == PriorityEnum.MEDIUM

    def test_ticket_create_force_create_flag(self):
        """Test force_create flag."""
        ticket = TicketCreate(
            title="Test",
            description="Description",
            force_create=True
        )
        assert ticket.force_create is True

    def test_ticket_create_with_metadata(self):
        """Test creating ticket with metadata."""
        ticket = TicketCreate(
            title="Test",
            description="Description",
            metadata={"key": "value", "count": 42}
        )
        assert ticket.metadata == {"key": "value", "count": 42}


class TestTicketUpdate:
    """Tests for TicketUpdate schema."""

    def test_valid_ticket_update(self):
        """Test valid ticket update."""
        update = TicketUpdate(
            title="Updated Title",
            description="Updated description",
            priority=PriorityEnum.HIGH
        )
        assert update.title == "Updated Title"
        assert update.priority == PriorityEnum.HIGH

    def test_ticket_update_partial(self):
        """Test partial ticket update."""
        update = TicketUpdate(title="Only Title Updated")
        assert update.title == "Only Title Updated"
        assert update.description is None
        assert update.priority is None

    def test_ticket_update_empty_is_valid(self):
        """Test empty update is valid."""
        update = TicketUpdate()
        assert update.title is None
        assert update.description is None


class TestCommentCreate:
    """Tests for CommentCreate schema."""

    def test_valid_comment_create(self):
        """Test creating valid comment."""
        comment = CommentCreate(
            body="This is a comment.",
            visibility=VisibilityEnum.USER
        )
        assert comment.body == "This is a comment."
        assert comment.visibility == VisibilityEnum.USER

    def test_comment_create_internal_visibility(self):
        """Test creating internal comment."""
        comment = CommentCreate(
            body="Internal note",
            visibility=VisibilityEnum.INTERNAL
        )
        assert comment.visibility == VisibilityEnum.INTERNAL

    def test_comment_create_empty_body(self):
        """Test empty body validation."""
        with pytest.raises(ValidationError):
            CommentCreate(body="", visibility=VisibilityEnum.USER)

    def test_comment_create_default_visibility(self):
        """Test default visibility is USER."""
        comment = CommentCreate(body="Test comment")
        assert comment.visibility == VisibilityEnum.USER


class TestCommentUpdate:
    """Tests for CommentUpdate schema."""

    def test_valid_comment_update(self):
        """Test valid comment update."""
        update = CommentUpdate(body="Updated comment body")
        assert update.body == "Updated comment body"

    def test_comment_update_empty_body(self):
        """Test empty body validation."""
        with pytest.raises(ValidationError):
            CommentUpdate(body="")


class TestTicketCloseRequest:
    """Tests for TicketCloseRequest schema."""

    def test_valid_close_request(self):
        """Test valid close request."""
        request = TicketCloseRequest(
            closure_reason=ClosureReasonEnum.RESOLVED,
            closure_notes="Issue has been fixed."
        )
        assert request.closure_reason == ClosureReasonEnum.RESOLVED
        assert request.closure_notes == "Issue has been fixed."

    def test_close_request_all_reasons(self):
        """Test all closure reasons are valid."""
        reasons = [
            ClosureReasonEnum.RESOLVED,
            ClosureReasonEnum.NOT_REPRODUCIBLE,
            ClosureReasonEnum.DUPLICATE,
            ClosureReasonEnum.OUT_OF_SCOPE,
            ClosureReasonEnum.USER_CANCELLED,
            ClosureReasonEnum.WONT_FIX,
            ClosureReasonEnum.DEFERRED,
        ]
        for reason in reasons:
            request = TicketCloseRequest(closure_reason=reason)
            assert request.closure_reason == reason

    def test_close_request_optional_notes(self):
        """Test closure notes are optional."""
        request = TicketCloseRequest(closure_reason=ClosureReasonEnum.RESOLVED)
        assert request.closure_notes is None


class TestDuplicateSuggestionsRequest:
    """Tests for DuplicateSuggestionsRequest schema."""

    def test_valid_duplicate_check_request(self):
        """Test valid duplicate check request."""
        request = DuplicateSuggestionsRequest(
            title="Login issue",
            description="Cannot login to the system",
            priority=PriorityEnum.HIGH
        )
        assert request.title == "Login issue"
        assert request.priority == PriorityEnum.HIGH

    def test_duplicate_check_with_module_reference(self):
        """Test duplicate check with module reference."""
        request = DuplicateSuggestionsRequest(
            title="Connector error",
            description="API connector failing",
            priority=PriorityEnum.MEDIUM,
            module_reference=ModuleReference(
                module=ModuleEnum.PRE_BUILT_CONNECTORS,
                resource_type="connector",
                resource_id="conn-456"
            )
        )
        # With use_enum_values=True, module will be the string value
        assert request.module_reference.module == ModuleEnum.PRE_BUILT_CONNECTORS.value


class TestBoardTicket:
    """Tests for BoardTicket schema."""

    def test_valid_board_ticket(self):
        """Test valid board ticket."""
        ticket = BoardTicket(
            id="ticket-123",
            ticket_number="CX-0001",
            title="Test Ticket",
            priority=PriorityEnum.HIGH,
            status=StatusEnum.TODO,
            status_category=StatusCategoryEnum.TODO,
            assigned_to=None,
            created_at=datetime.utcnow()
        )
        assert ticket.ticket_number == "CX-0001"
        assert ticket.priority == PriorityEnum.HIGH
        assert ticket.status_category == StatusCategoryEnum.TODO


class TestBoardColumn:
    """Tests for BoardColumn schema."""

    def test_valid_board_column(self):
        """Test valid board column."""
        column = BoardColumn(
            status=StatusEnum.TODO,
            count=5,
            tickets=[]
        )
        assert column.status == StatusEnum.TODO
        assert column.count == 5
        assert column.tickets == []


class TestPriorityEnum:
    """Tests for PriorityEnum."""

    def test_all_priorities(self):
        """Test all priority values."""
        assert PriorityEnum.LOW.value == "LOW"
        assert PriorityEnum.MEDIUM.value == "MEDIUM"
        assert PriorityEnum.HIGH.value == "HIGH"
        assert PriorityEnum.CRITICAL.value == "CRITICAL"


class TestStatusEnum:
    """Tests for StatusEnum."""

    def test_all_statuses(self):
        """Test all status values."""
        assert StatusEnum.BACKLOG.value == "Backlog"
        assert StatusEnum.TODO.value == "To Do"
        assert StatusEnum.IN_PROGRESS.value == "In Progress"
        assert StatusEnum.RESOLVED.value == "Resolved"
        assert StatusEnum.CLOSED.value == "Closed"


class TestStatusCategoryEnum:
    """Tests for StatusCategoryEnum."""

    def test_all_status_categories(self):
        """Test all status category values."""
        assert StatusCategoryEnum.TODO.value == "TODO"
        assert StatusCategoryEnum.IN_PROGRESS.value == "IN_PROGRESS"
        assert StatusCategoryEnum.RESOLVED.value == "RESOLVED"
        assert StatusCategoryEnum.CLOSED.value == "CLOSED"


class TestModuleEnum:
    """Tests for ModuleEnum."""

    def test_all_modules(self):
        """Test all module values with new display-friendly format."""
        assert ModuleEnum.PRE_BUILT_CONNECTORS.value == "Pre-Built Connectors"
        assert ModuleEnum.LAB.value == "Lab"
        assert ModuleEnum.AUTOMATED_TESTING.value == "Automated Testing"
        assert ModuleEnum.AGENTIC_MONITOR.value == "Agentic Monitor"
        assert ModuleEnum.SUPPORT.value == "Support"


class TestVisibilityEnum:
    """Tests for VisibilityEnum."""

    def test_all_visibilities(self):
        """Test all visibility values."""
        assert VisibilityEnum.INTERNAL.value == "internal"
        assert VisibilityEnum.USER.value == "user"


class TestClosureReasonEnum:
    """Tests for ClosureReasonEnum."""

    def test_all_closure_reasons(self):
        """Test all closure reason values."""
        assert ClosureReasonEnum.RESOLVED.value == "resolved"
        assert ClosureReasonEnum.NOT_REPRODUCIBLE.value == "not_reproducible"
        assert ClosureReasonEnum.DUPLICATE.value == "duplicate"
        assert ClosureReasonEnum.OUT_OF_SCOPE.value == "out_of_scope"
        assert ClosureReasonEnum.USER_CANCELLED.value == "user_cancelled"
        assert ClosureReasonEnum.WONT_FIX.value == "wont_fix"
        assert ClosureReasonEnum.DEFERRED.value == "deferred"
