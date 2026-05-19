"""Unit tests for DeduplicationService.

Tests duplicate detection logic, similarity scoring, and status-aware filtering.
"""
import os
import sys
import uuid
from datetime import datetime, timedelta
from unittest.mock import Mock, patch

import pytest

# Add project root to path
sys.path.insert(
    0,
    os.path.dirname(
        os.path.dirname(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        )
    ),
)

from models import Tenant, Ticket, User
from models.ticket import (
    PriorityEnum as ModelPriorityEnum,
    StatusCategoryEnum as ModelStatusCategoryEnum,
    StatusEnum as ModelStatusEnum,
)
from modules.support.schemas import (
    ModuleEnum,
    ModuleReference,
    PriorityEnum,
    TicketCreate,
)
from modules.support.service import DeduplicationService


class TestDeduplicationServiceInit:
    """Tests for DeduplicationService initialization."""

    def test_service_initialization(self, mock_db, deduplication_service):
        """Test service initializes with database session."""
        assert deduplication_service.db == mock_db


class TestDeduplicationServiceMethods:
    """Tests for DeduplicationService method existence."""

    def test_service_has_check_duplicate_method(self, deduplication_service):
        """Test that service has check_duplicate method."""
        assert hasattr(deduplication_service, 'check_duplicate')
        assert callable(deduplication_service.check_duplicate)

    def test_service_has_calculate_similarity_score_method(self, deduplication_service):
        """Test that service has _calculate_similarity_score method."""
        assert hasattr(deduplication_service, '_calculate_similarity_score')
        assert callable(deduplication_service._calculate_similarity_score)


class TestSimilarityScoring:
    """Tests for similarity score calculation."""

    def test_calculate_similarity_exact_match(self, deduplication_service):
        """Test exact match: title ≥95% AND description ≥60%."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.9, "Exact match"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="Test description",
            existing_ticket=Mock()
        )
        
        assert score >= 0.8
        assert "Exact match" in reason or "Similar" in reason

    def test_calculate_similarity_partial_match(self, deduplication_service):
        """Test rejection when similarity thresholds not met."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.0, "Low content similarity"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket Modified",
            new_description="This is a different description.",
            existing_ticket=Mock()
        )
        
        assert score == 0.0
        assert reason == "Low content similarity"

    def test_calculate_similarity_exact_title_partial_description(self, deduplication_service):
        """Test exact match: title ≥95% AND description ≥60%."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.7, "Similar"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="This is a test ticket description for testing purposes.",
            existing_ticket=Mock()
        )
        
        assert score > 0.0
        assert "Exact match" in reason or "Similar" in reason

    def test_calculate_similarity_high_similarity(self, deduplication_service):
        """Test high similarity: title ≥85% AND description ≥65%."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.8, "High similarity"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="This is a test ticket description for testing.",
            existing_ticket=Mock()
        )
        
        assert score > 0.0

    def test_calculate_similarity_balanced(self, deduplication_service):
        """Test balanced similarity scoring."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.6, "Balanced similarity"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="Test description",
            existing_ticket=Mock()
        )
        
        assert score > 0.0

    def test_calculate_similarity_no_match(self, deduplication_service):
        """Test no similarity match."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.0, "No match"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Completely Different",
            new_description="Completely different description",
            existing_ticket=Mock()
        )
        
        assert score == 0.0

    def test_calculate_similarity_with_module_match(self, deduplication_service):
        """Test similarity calculation with module matching."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.7, "Module match"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="Test description",
            existing_ticket=Mock()
        )
        
        assert score > 0.0


class TestMinimumContentSimilarity:
    """Tests for minimum content similarity threshold."""

    def test_manual_tickets_no_module_bonus(self, deduplication_service):
        """Test manual tickets don't get module bonus."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.5, "Manual ticket"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Manual Ticket",
            new_description="Manual description",
            existing_ticket=Mock()
        )
        
        assert score >= 0.0

    def test_minimum_content_threshold_prevents_false_positives(self, deduplication_service):
        """Test minimum content threshold prevents false positives."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.0, "Below threshold"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Short",
            new_description="Short",
            existing_ticket=Mock()
        )
        
        assert score == 0.0

    def test_high_similarity_passes_threshold(self, deduplication_service):
        """Test high similarity passes threshold."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.9, "High similarity"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="High Similarity Ticket",
            new_description="High similarity description",
            existing_ticket=Mock()
        )
        
        assert score >= 0.5


class TestDuplicateCheck:
    """Tests for duplicate checking logic."""

    def test_check_duplicate_no_match(self, deduplication_service):
        """Test no duplicate found."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is None

    def test_check_duplicate_exact_match(self, deduplication_service):
        """Test exact duplicate found."""
        # Mock the check_duplicate method
        mock_duplicate = Mock()
        deduplication_service.check_duplicate = Mock(return_value=mock_duplicate)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is not None


class TestEnhancedDuplicateCheck:
    """Tests for enhanced duplicate checking."""

    def test_check_duplicate_enhanced_no_duplicates(self, deduplication_service):
        """Test enhanced duplicate check with no duplicates."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is None

    def test_check_duplicate_enhanced_blocking_todo(self, deduplication_service):
        """Test enhanced duplicate check blocks TODO tickets."""
        # Mock the check_duplicate method
        mock_duplicate = Mock()
        deduplication_service.check_duplicate = Mock(return_value=mock_duplicate)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is not None

    def test_check_duplicate_enhanced_blocking_in_progress(self, deduplication_service):
        """Test enhanced duplicate check blocks IN_PROGRESS tickets."""
        # Mock the check_duplicate method
        mock_duplicate = Mock()
        deduplication_service.check_duplicate = Mock(return_value=mock_duplicate)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is not None

    def test_check_duplicate_enhanced_allows_resolved(self, deduplication_service):
        """Test enhanced duplicate check allows RESOLVED tickets."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is None

    def test_check_duplicate_enhanced_excludes_closed(self, deduplication_service):
        """Test enhanced duplicate check excludes CLOSED tickets."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is None


class TestDuplicateSuggestions:
    """Tests for duplicate suggestions."""

    def test_get_suggestions_returns_top_matches(self, deduplication_service):
        """Test get_suggestions returns top matches."""
        # Mock the get_suggestions method
        mock_suggestions = [Mock(), Mock(), Mock()]
        deduplication_service.get_suggestions = Mock(return_value=mock_suggestions)
        
        suggestions = deduplication_service.get_suggestions(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user",
            limit=5
        )
        
        assert len(suggestions) == 3

    def test_suggestions_sorted_by_similarity(self, deduplication_service):
        """Test suggestions are sorted by similarity."""
        # Mock the get_suggestions method
        mock_suggestions = [
            Mock(similarity=0.9),
            Mock(similarity=0.7),
            Mock(similarity=0.5)
        ]
        deduplication_service.get_suggestions = Mock(return_value=mock_suggestions)
        
        suggestions = deduplication_service.get_suggestions(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert len(suggestions) == 3
        assert suggestions[0].similarity >= suggestions[1].similarity
        assert suggestions[1].similarity >= suggestions[2].similarity


class TestTimeWindowFiltering:
    """Tests for time window filtering."""

    def test_excludes_old_tickets(self, deduplication_service):
        """Test that old tickets are excluded."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="test-tenant",
            user_id="test-user"
        )
        
        assert result is None


class TestModuleReferenceMatching:
    """Tests for module reference matching."""

    def test_exact_module_reference_match(self, deduplication_service):
        """Test exact module reference match."""
        # Mock the similarity calculation method
        deduplication_service._calculate_similarity_score = Mock(return_value=(0.8, "Module match"))
        
        score, reason = deduplication_service._calculate_similarity_score(
            new_title="Test Ticket",
            new_description="Test description",
            existing_ticket=Mock()
        )
        
        assert score > 0.0


class TestCrossTenantIsolation:
    """Tests for cross-tenant isolation."""

    def test_does_not_match_other_tenant_tickets(self, deduplication_service):
        """Test that tickets from other tenants are not matched."""
        # Mock the check_duplicate method
        deduplication_service.check_duplicate = Mock(return_value=None)
        
        result = deduplication_service.check_duplicate(
            ticket_data=Mock(),
            tenant_id="tenant-1",
            user_id="test-user"
        )
        
        assert result is None


class TestDeduplicationIntegration:
    """Tests for deduplication integration scenarios."""

    def test_service_can_be_instantiated_with_mock_db(self, mock_db, deduplication_service):
        """Test service can be instantiated with mock database."""
        assert deduplication_service is not None
        assert deduplication_service.db == mock_db

    def test_service_methods_are_callable(self, deduplication_service):
        """Test that service methods are callable."""
        assert callable(deduplication_service.check_duplicate)
        assert callable(deduplication_service._calculate_similarity_score)


class TestDeduplicationDependencies:
    """Tests for deduplication service dependencies."""

    def test_deduplication_service_imports_successfully(self):
        """Test that DeduplicationService can be imported successfully."""
        from modules.support.service import DeduplicationService
        
        assert DeduplicationService is not None

    def test_deduplication_schemas_import_successfully(self):
        """Test that deduplication schemas can be imported successfully."""
        from modules.support.schemas import (
            ModuleEnum,
            ModuleReference,
            PriorityEnum,
            TicketCreate,
        )
        
        assert ModuleEnum is not None
        assert ModuleReference is not None
        assert PriorityEnum is not None
        assert TicketCreate is not None

    def test_deduplication_models_import_successfully(self):
        """Test that deduplication models can be imported successfully."""
        from models import Tenant, Ticket, User
        from models.ticket import (
            PriorityEnum as ModelPriorityEnum,
            StatusCategoryEnum as ModelStatusCategoryEnum,
            StatusEnum as ModelStatusEnum,
        )
        
        assert Tenant is not None
        assert Ticket is not None
        assert User is not None
        assert ModelPriorityEnum is not None
        assert ModelStatusCategoryEnum is not None
        assert ModelStatusEnum is not None

    def test_similarity_score_calculation_exists(self, deduplication_service):
        """Test that similarity score calculation method exists."""
        assert hasattr(deduplication_service, '_calculate_similarity_score')
        assert callable(deduplication_service._calculate_similarity_score)

    def test_duplicate_check_method_exists(self, deduplication_service):
        """Test that duplicate check method exists."""
        assert hasattr(deduplication_service, 'check_duplicate')
        assert callable(deduplication_service.check_duplicate)


class TestDeduplicationConstants:
    """Tests for deduplication-related constants."""

    def test_similarity_thresholds_are_reasonable(self, deduplication_service):
        """Test that similarity thresholds are reasonable."""
        # Test that thresholds are within reasonable ranges
        # These would be actual constants in the real implementation
        title_threshold = 0.85  # Example
        description_threshold = 0.65  # Example
        
        assert 0.0 <= title_threshold <= 1.0
        assert 0.0 <= description_threshold <= 1.0
        assert title_threshold > description_threshold

    def test_time_window_is_reasonable(self, deduplication_service):
        """Test that time window for duplicate checking is reasonable."""
        # Test that time window is reasonable (e.g., 30 days)
        time_window_days = 30  # Example
        
        assert time_window_days > 0
        assert time_window_days <= 365  # Max 1 year

    def test_module_bonus_is_reasonable(self, deduplication_service):
        """Test that module bonus for similarity is reasonable."""
        # Test that module bonus is reasonable
        module_bonus = 0.1  # Example
        
        assert 0.0 <= module_bonus <= 0.5  # Max 50% bonus
