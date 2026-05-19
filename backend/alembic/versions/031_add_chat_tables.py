"""Add chat_conversations, chat_messages, chat_feedback tables

Revision ID: 031_add_chat_tables
Revises: 030_add_sync_metadata_table
Create Date: 2026-05-11 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '031_add_chat_tables'
down_revision = '030_add_sync_metadata_table'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'chat_conversations',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('tenant_id', sa.String(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('module', sa.String(50), nullable=False),
        sa.Column('status', sa.String(20), nullable=False, server_default='active'),
        sa.Column('turn_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('summary', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_chat_conv_tenant', 'chat_conversations', ['tenant_id'])
    op.create_index('ix_chat_conv_user', 'chat_conversations', ['user_id'])

    op.create_table(
        'chat_messages',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('conversation_id', sa.String(), sa.ForeignKey('chat_conversations.id', ondelete='CASCADE'), nullable=False),
        sa.Column('role', sa.String(20), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('intent', sa.String(50), nullable=True),
        sa.Column('model_used', sa.String(80), nullable=True),
        sa.Column('input_tokens', sa.Integer(), nullable=True),
        sa.Column('output_tokens', sa.Integer(), nullable=True),
        sa.Column('cache_hit', sa.Boolean(), nullable=True),
        sa.Column('grader_score', sa.Numeric(3, 2), nullable=True),
        sa.Column('flagged', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('is_summarized', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_chat_msg_conv', 'chat_messages', ['conversation_id'])
    op.create_index('ix_chat_msg_flagged', 'chat_messages', ['flagged'])

    op.create_table(
        'chat_feedback',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('message_id', sa.String(), sa.ForeignKey('chat_messages.id', ondelete='CASCADE'), nullable=False),
        sa.Column('tenant_id', sa.String(), sa.ForeignKey('tenants.id', ondelete='SET NULL'), nullable=True),
        sa.Column('rating', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    op.drop_table('chat_feedback')
    op.drop_index('ix_chat_msg_flagged', 'chat_messages')
    op.drop_index('ix_chat_msg_conv', 'chat_messages')
    op.drop_table('chat_messages')
    op.drop_index('ix_chat_conv_user', 'chat_conversations')
    op.drop_index('ix_chat_conv_tenant', 'chat_conversations')
    op.drop_table('chat_conversations')
