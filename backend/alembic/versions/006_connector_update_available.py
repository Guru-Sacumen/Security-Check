from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '006_connector_update_available'
down_revision: Union[str, None] = '005_lab_systems_sandboxes'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'connectors',
        sa.Column(
            'update_available',
            sa.Boolean(),
            nullable=False,
            server_default=sa.text('false')
        ),
    )
    op.alter_column('connectors', 'update_available', server_default=None)


def downgrade() -> None:
    op.drop_column('connectors', 'update_available')