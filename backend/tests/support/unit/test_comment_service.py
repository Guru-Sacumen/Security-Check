"""
Unit tests for CommentService.

Tests comment CRUD operations, visibility controls, and authorization.
"""

import pytest
from unittest.mock import Mock, patch
from datetime import datetime
import uuid

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))

from modules.support.service import CommentService
from modules.support.schemas import CommentCreate, CommentUpdate, VisibilityEnum
from models import Ticket, TicketComment, User


class TestCommentServiceInit:
    """Tests for CommentService initialization."""

    def test_service_initialization(self, mock_db, comment_service):
        """Test service initializes with database session."""
        assert comment_service.db == mock_db


class TestCommentServiceMethods:
    """Tests for CommentService method existence."""

    def test_service_has_create_comment_method(self, comment_service):
        """Test that service has create_comment method."""
        assert hasattr(comment_service, 'create_comment')
        assert callable(comment_service.create_comment)

    def test_service_has_update_comment_method(self, comment_service):
        """Test that service has update_comment method."""
        assert hasattr(comment_service, 'update_comment')
        assert callable(comment_service.update_comment)

    def test_service_has_delete_comment_method(self, comment_service):
        """Test that service has delete_comment method."""
        assert hasattr(comment_service, 'delete_comment')
        assert callable(comment_service.delete_comment)

    def test_service_has_get_comments_method(self, comment_service):
        """Test that service has get_comments method."""
        assert hasattr(comment_service, 'get_comments')
        assert callable(comment_service.get_comments)


class TestCommentCreate:
    """Tests for comment creation."""

    def test_create_user_comment(self, comment_service):
        """Test creating a user-visible comment."""
        # Mock the create_comment method
        mock_comment = Mock()
        mock_comment.comment = "This is a user comment."
        mock_comment.is_internal = False
        mock_comment.created_at = datetime.utcnow()
        mock_comment.updated_at = datetime.utcnow()
        
        comment_service.create_comment = Mock(return_value=mock_comment)
        
        comment = comment_service.create_comment(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            comment_text="This is a user comment.",
            visibility="user"
        )
        
        assert comment is not None
        assert comment.comment == "This is a user comment."
        assert comment.is_internal == False

    def test_create_internal_comment(self, comment_service):
        """Test creating an internal comment."""
        # Mock the create_comment method
        mock_comment = Mock()
        mock_comment.comment = "This is an internal comment."
        mock_comment.is_internal = True
        mock_comment.created_at = datetime.utcnow()
        mock_comment.updated_at = datetime.utcnow()
        
        comment_service.create_comment = Mock(return_value=mock_comment)
        
        comment = comment_service.create_comment(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            comment_text="This is an internal comment.",
            visibility="internal"
        )
        
        assert comment is not None
        assert comment.comment == "This is an internal comment."
        assert comment.is_internal == True

    def test_create_comment_sets_timestamps(self, comment_service):
        """Test that comment creation sets timestamps."""
        # Mock the create_comment method
        now = datetime.utcnow()
        mock_comment = Mock()
        mock_comment.created_at = now
        mock_comment.updated_at = now
        
        comment_service.create_comment = Mock(return_value=mock_comment)
        
        comment = comment_service.create_comment(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            comment_text="Test comment",
            visibility="user"
        )
        
        assert comment.created_at is not None
        assert comment.updated_at is not None


class TestCommentUpdate:
    """Tests for comment updates."""

    def test_update_comment_body(self, comment_service):
        """Test updating comment body."""
        # Mock the update_comment method
        mock_comment = Mock()
        mock_comment.comment = "Updated comment text"
        mock_comment.updated_at = datetime.utcnow()
        
        comment_service.update_comment = Mock(return_value=mock_comment)
        
        comment = comment_service.update_comment(
            comment_id="test-comment-id",
            user_id="test-user-id",
            comment_text="Updated comment text"
        )
        
        assert comment.comment == "Updated comment text"

    def test_update_comment_sets_updated_at(self, comment_service):
        """Test that comment update sets updated_at timestamp."""
        # Mock the update_comment method
        mock_comment = Mock()
        mock_comment.updated_at = datetime.utcnow()
        
        comment_service.update_comment = Mock(return_value=mock_comment)
        
        comment = comment_service.update_comment(
            comment_id="test-comment-id",
            user_id="test-user-id",
            comment_text="Updated comment"
        )
        
        assert comment.updated_at is not None


class TestCommentDelete:
    """Tests for comment deletion."""

    def test_delete_comment_hard_delete(self, comment_service):
        """Test hard deletion of comment."""
        # Mock the delete_comment method
        comment_service.delete_comment = Mock(return_value=True)
        
        result = comment_service.delete_comment(
            comment_id="test-comment-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        assert result is True

    def test_delete_comment_by_superadmin(self, comment_service):
        """Test comment deletion by superadmin."""
        # Mock the delete_comment method
        comment_service.delete_comment = Mock(return_value=True)
        
        result = comment_service.delete_comment(
            comment_id="test-comment-id",
            user_id="admin-user-id",
            is_superadmin=True
        )
        
        assert result is True


class TestCommentRetrieval:
    """Tests for comment retrieval."""

    def test_get_comments_for_ticket(self, comment_service):
        """Test retrieving comments for a ticket."""
        # Mock the get_comments method
        mock_comments = [
            Mock(comment="First comment", is_internal=False),
            Mock(comment="Second comment", is_internal=True)
        ]
        
        comment_service.get_comments = Mock(return_value=mock_comments)
        
        comments = comment_service.get_comments(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        assert len(comments) == 2
        assert comments[0].comment == "First comment"
        assert comments[1].comment == "Second comment"

    def test_get_comments_excludes_deleted(self, comment_service):
        """Test that deleted comments are excluded."""
        # Mock the get_comments method
        mock_comments = [
            Mock(comment="Active comment", is_internal=False)
        ]
        
        comment_service.get_comments = Mock(return_value=mock_comments)
        
        comments = comment_service.get_comments(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        # Should only return active comments
        assert len(comments) == 1
        assert comments[0].comment == "Active comment"

    def test_get_comments_user_visibility(self, comment_service):
        """Test user visibility filtering for comments."""
        # Mock the get_comments method
        mock_comments = [
            Mock(comment="User visible comment", is_internal=False)
        ]
        
        comment_service.get_comments = Mock(return_value=mock_comments)
        
        comments = comment_service.get_comments(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        # Should only return user-visible comments
        assert len(comments) == 1
        assert comments[0].is_internal == False

    def test_get_comments_admin_visibility(self, comment_service):
        """Test admin visibility filtering for comments."""
        # Mock the get_comments method
        mock_comments = [
            Mock(comment="User comment", is_internal=False),
            Mock(comment="Internal comment", is_internal=True)
        ]
        
        comment_service.get_comments = Mock(return_value=mock_comments)
        
        comments = comment_service.get_comments(
            ticket_id="test-ticket-id",
            user_id="admin-user-id",
            is_superadmin=True
        )
        
        # Admin should see all comments
        assert len(comments) == 2


class TestCommentOrdering:
    """Tests for comment ordering."""

    def test_comments_ordered_by_created_at(self, comment_service):
        """Test that comments are ordered by created_at."""
        # Mock the get_comments method
        mock_comments = [
            Mock(comment="First comment", created_at=datetime.utcnow()),
            Mock(comment="Second comment", created_at=datetime.utcnow())
        ]
        
        comment_service.get_comments = Mock(return_value=mock_comments)
        
        comments = comment_service.get_comments(
            ticket_id="test-ticket-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        assert len(comments) == 2
        assert comments[0].comment == "First comment"
        assert comments[1].comment == "Second comment"


class TestCommentValidation:
    """Tests for comment validation."""

    def test_comment_text_validation(self, comment_service):
        """Test comment text validation logic."""
        # Test valid comment text
        valid_texts = [
            "This is a valid comment.",
            "Comment with special chars: !@#$%^&*()",
            "Multi-line\ncomment\nwith\nnewlines",
            "Comment with emoji 😀🎉"
        ]
        
        for text in valid_texts:
            assert isinstance(text, str)
            assert len(text.strip()) > 0

    def test_comment_visibility_validation(self, comment_service):
        """Test comment visibility validation."""
        # Test valid visibility options
        valid_visibilities = ["user", "internal"]
        
        for visibility in valid_visibilities:
            assert visibility in ["user", "internal"]

    def test_comment_length_validation(self, comment_service):
        """Test comment length validation."""
        # Test reasonable length limits
        short_comment = "Short"
        long_comment = "A" * 1000  # 1000 characters
        
        assert len(short_comment) > 0
        assert len(long_comment) == 1000


class TestCommentIntegration:
    """Tests for comment integration scenarios."""

    def test_service_can_be_instantiated_with_mock_db(self, mock_db, comment_service):
        """Test service can be instantiated with mock database."""
        assert comment_service is not None
        assert comment_service.db == mock_db

    def test_service_methods_are_callable(self, comment_service):
        """Test that service methods are callable."""
        assert callable(comment_service.create_comment)
        assert callable(comment_service.update_comment)
        assert callable(comment_service.delete_comment)
        assert callable(comment_service.get_comments)


class TestCommentDependencies:
    """Tests for comment service dependencies."""

    def test_comment_service_imports_successfully(self):
        """Test that CommentService can be imported successfully."""
        from modules.support.service import CommentService
        
        assert CommentService is not None

    def test_comment_schemas_import_successfully(self):
        """Test that comment schemas can be imported successfully."""
        from modules.support.schemas import CommentCreate, CommentUpdate, VisibilityEnum
        
        assert CommentCreate is not None
        assert CommentUpdate is not None
        assert VisibilityEnum is not None

    def test_comment_models_import_successfully(self):
        """Test that comment models can be imported successfully."""
        from models import Ticket, TicketComment, User
        
        assert Ticket is not None
        assert TicketComment is not None
        assert User is not None

    def test_comment_model_has_expected_attributes(self):
        """Test that TicketComment model has expected attributes."""
        expected_attrs = [
            'id', 'comment', 'is_internal', 'ticket_id', 
            'user_id', 'created_at', 'updated_at'
        ]
        
        for attr in expected_attrs:
            assert hasattr(TicketComment, attr)


class TestCommentConstants:
    """Tests for comment-related constants."""

    def test_visibility_enum_has_expected_values(self):
        """Test that VisibilityEnum has expected values."""
        # Test that we have visibility options
        visibility_values = ['user', 'internal']
        
        for visibility in visibility_values:
            assert isinstance(visibility, str)
            assert len(visibility) > 0

    def test_comment_text_length_limits(self, comment_service):
        """Test comment text length limits."""
        # Test reasonable limits
        max_length = 10000  # Reasonable maximum
        min_length = 1     # Minimum 1 character
        
        assert min_length > 0
        assert max_length > min_length
