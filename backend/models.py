
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    name: Mapped[str] = mapped_column(
        String(100), nullable=False
    )
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    password_hash: Mapped[str] = mapped_column(
        String(255), nullable=False
    )
    is_admin: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    reports: Mapped[list["Item"]] = relationship(
        back_populates="reporter"
    )


class Item(Base):
    __tablename__ = "items"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    title: Mapped[str] = mapped_column(
        String(150), nullable=False
    )
    description: Mapped[str] = mapped_column(
        Text, nullable=False
    )
    category: Mapped[str] = mapped_column(
        String(100), nullable=False
    )
    location: Mapped[str] = mapped_column(
        String(255), nullable=False
    )
    item_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    report_type: Mapped[str] = mapped_column(
        String(10), nullable=False
    )
    image_path: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(30), default="open", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False
    )

    reporter: Mapped[User] = relationship(
        back_populates="reports"
    )

    lost_verifications: Mapped[list["VerificationRequest"]] = (
        relationship(
            back_populates="lost_item",
            foreign_keys="VerificationRequest.lost_item_id",
        )
    )

    found_verifications: Mapped[list["VerificationRequest"]] = (
        relationship(
            back_populates="found_item",
            foreign_keys="VerificationRequest.found_item_id",
        )
    )


class VerificationRequest(Base):
    __tablename__ = "verification_requests"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    lost_item_id: Mapped[int] = mapped_column(
        ForeignKey("items.id"), nullable=False, index=True
    )
    found_item_id: Mapped[int] = mapped_column(
        ForeignKey("items.id"), nullable=False, index=True
    )
    claimant_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )

    # The owner sets the question after the claimant submits a claim.
    verification_question: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )

    # Existing columns are retained for compatibility.
    # claimant_answer_hash stores the owner's expected answer hash.
    # owner_answer_hash stores the claimant's submitted answer hash.
    claimant_answer_hash: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )
    owner_answer_hash: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )
    # Encrypted answer text for private owner-side review.
    expected_answer_encrypted: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )
    claimant_answer_encrypted: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    evidence_description: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )

    admin_notes: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

    lost_item: Mapped[Item] = relationship(
        back_populates="lost_verifications",
        foreign_keys=[lost_item_id],
    )
    found_item: Mapped[Item] = relationship(
        back_populates="found_verifications",
        foreign_keys=[found_item_id],
    )
    claimant: Mapped[User] = relationship(
        foreign_keys=[claimant_user_id]
    )


class Notification(Base):
    __tablename__ = "notifications"

    item_id: Mapped[int | None] = mapped_column(
        ForeignKey("items.id"), nullable=True
    )
    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(
        String(150), nullable=False
    )
    message: Mapped[str] = mapped_column(
        String(1000), nullable=False
    )
    notification_type: Mapped[str] = mapped_column(
        String(50), default="general", nullable=False
    )
    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
