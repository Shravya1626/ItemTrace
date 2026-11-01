
from datetime import datetime, date, time
import json
import re
import unicodedata
import uuid
from pathlib import Path
from io import BytesIO
from PIL import Image
import os
from cryptography.fernet import Fernet, InvalidToken

import jwt
from fastapi import Depends, FastAPI, HTTPException, UploadFile, File, Form, status
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.feature_extraction.text import TfidfVectorizer

from auth import (
    ALGORITHM,
    SECRET_KEY,
    create_access_token,
    hash_password,
    verify_password,
)
from database import Base, engine, get_db
from models import Item, User, Notification, VerificationRequest
# Private encryption for verification answers.
_encryption_key = os.getenv("VERIFICATION_ENCRYPTION_KEY")
if not _encryption_key:
    raise RuntimeError(
        "VERIFICATION_ENCRYPTION_KEY is missing from backend/.env"
    )

_answer_cipher = Fernet(_encryption_key.encode())


def encrypt_verification_answer(answer: str) -> str:
    return _answer_cipher.encrypt(answer.encode("utf-8")).decode("utf-8")


def decrypt_verification_answer(encrypted_answer: str | None) -> str | None:
    if not encrypted_answer:
        return None
    try:
        return _answer_cipher.decrypt(
            encrypted_answer.encode("utf-8")
        ).decode("utf-8")
    except (InvalidToken, ValueError):
        return None

app = FastAPI(
    title="ItemTrace API",
    description="API for lost-and-found item matching and ownership verification.",
    version="0.9.0",
)



app.add_middleware(
    CORSMiddleware,
    allow_origins=[
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
    "https://item-trace.vercel.app",
    "https://item-trace-hhymomndf-shravya1626s-projects.vercel.app",
],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

bearer_scheme = HTTPBearer()
# TF-IDF is used for lightweight text matching.
import logging

logger = logging.getLogger("itemtrace.matching")

# -------------------- IMAGE UPLOAD CONFIGURATION --------------------

UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_SIZE = 5 * 1024 * 1024  # 5 MB
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# -------------------- REQUEST MODELS --------------------

class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ItemReportRequest(BaseModel):
    title: str = Field(min_length=2, max_length=150)
    description: str = Field(min_length=5, max_length=5000)
    category: str = Field(min_length=2, max_length=100)
    location: str = Field(min_length=2, max_length=255)
    item_date: datetime
    report_type: str = Field(pattern="^(lost|found)$")


class VerificationCreateRequest(BaseModel):
    lost_item_id: int
    found_item_id: int
    evidence_description: str | None = Field(
        default=None,
        max_length=3000,
    )


class OwnerQuestionRequest(BaseModel):
    verification_question: str = Field(
        min_length=5,
        max_length=500,
    )
    expected_answer: str = Field(
        min_length=1,
        max_length=1000,
    )


class OwnerDecisionRequest(BaseModel):
    decision: str = Field(
        pattern="^(approved|rejected|inconclusive)$"
    )
    collection_place: str | None = Field(
        default=None,
        min_length=3,
        max_length=500,
    )
    collection_date: date | None = None
    collection_time: time | None = None


class ClaimantAnswerRequest(BaseModel):
    claimant_answer: str = Field(
        min_length=1,
        max_length=1000,
    )


# -------------------- AUTHENTICATION --------------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM],
        )
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.get(User, user_id)

    if user is None:
        raise HTTPException(status_code=401, detail="User not found")

    return user


@app.on_event("startup")
def create_tables():
    Base.metadata.create_all(bind=engine)


# -------------------- BASIC ROUTES --------------------

@app.get("/")
def home():
    return {
        "message": "Welcome to ItemTrace API",
        "status": "running",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "ItemTrace API"}


# -------------------- REGISTER --------------------

@app.post("/register", status_code=201)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    email = str(data.email).lower()

    existing_user = (
        db.query(User).filter(User.email == email).first()
    )

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="Email already registered",
        )

    user = User(
        name=data.name.strip(),
        email=email,
        password_hash=hash_password(data.password),
        is_admin=False,
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "message": "Registration successful",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
        },
    }


# -------------------- LOGIN --------------------

@app.post("/login")
def login(data: LoginRequest, db: Session = Depends(get_db)):
    email = str(data.email).lower()

    user = db.query(User).filter(User.email == email).first()

    if user is None or not verify_password(
        data.password,
        user.password_hash,
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password",
        )

    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
        },
    }


@app.get("/me")
def me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
    }


# -------------------- ITEM REPORTS --------------------

def serialize_item(
    item: Item,
    include_user_id: bool = True,
    include_description: bool = True,
):
    result = {
        "id": item.id,
        "title": item.title,
        "category": item.category,
        "location": item.location,
        "item_date": item.item_date.isoformat(),
        "report_type": item.report_type,
        "status": item.status,
    }
    if include_description:
        result["description"] = item.description
    else:
        result["description"] = None
        result["is_my_report"] = False

    if item.image_path:
        result["image_url"] = f"/uploads/{Path(item.image_path).name}"
    else:
        result["image_url"] = None
    if include_user_id:
        result["user_id"] = item.user_id

    return result


@app.post("/items", status_code=201)
def create_item_report(
    data: ItemReportRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
        # A photo is mandatory for found-item reports.
    if data.report_type == "found":
        raise HTTPException(
            status_code=422,
            detail="A photo is required when reporting a found item.",
        )
    item = Item(
        title=data.title.strip(),
        description=data.description.strip(),
        category=data.category.strip(),
        location=data.location.strip(),
        item_date=data.item_date,
        report_type=data.report_type,
        status="open",
        user_id=user.id,
    )

    db.add(item)
    db.commit()
    db.refresh(item)

    return {
        "message": "Item report created successfully",
        "item": serialize_item(item),
    }
@app.post("/items/with-photo", status_code=201)
async def create_item_report_with_photo(
    title: str = Form(..., min_length=2, max_length=150),
    description: str = Form(..., min_length=5, max_length=5000),
    category: str = Form(..., min_length=2, max_length=100),
    location: str = Form(..., min_length=2, max_length=255),
    item_date: datetime = Form(...),
    report_type: str = Form(...),
    photo: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Validate the report type
    if report_type not in ("lost", "found"):
        raise HTTPException(
            status_code=400,
            detail="Report type must be 'lost' or 'found'.",
        )

    # Validate the uploaded file type
    if photo.content_type not in (
        "image/jpeg",
        "image/png",
        "image/webp",
    ):
        raise HTTPException(
            status_code=415,
            detail="Upload a JPEG, PNG, or WebP image.",
        )

    # Read at most 5 MB plus one byte to check the size
    contents = await photo.read(MAX_IMAGE_SIZE + 1)

    if len(contents) > MAX_IMAGE_SIZE:
        await photo.close()
        raise HTTPException(
            status_code=413,
            detail="Image must be 5 MB or smaller.",
        )

    # Verify that the uploaded file is a real image
    try:
        image = Image.open(BytesIO(contents))
        image.verify()

        # Reopen the image after verification
        image = Image.open(BytesIO(contents))
        image_format = image.format

    except Exception:
        await photo.close()
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image.",
        )

    # Allow only supported image formats
    extension_by_format = {
        "JPEG": ".jpg",
        "PNG": ".png",
        "WEBP": ".webp",
    }

    extension = extension_by_format.get(image_format)

    if extension is None:
        await photo.close()
        raise HTTPException(
            status_code=415,
            detail="Only JPEG, PNG, and WebP images are supported.",
        )

    # Generate a unique filename
    filename = f"{uuid.uuid4().hex}{extension}"
    destination = UPLOAD_DIR / filename

    try:
        # Save the uploaded image
        destination.write_bytes(contents)

        # Create the database record
        item = Item(
            title=title.strip(),
            description=description.strip(),
            category=category.strip(),
            location=location.strip(),
            item_date=item_date,
            report_type=report_type,
            status="open",
            user_id=user.id,
            image_path=str(destination),
        )

        db.add(item)
        db.commit()
        db.refresh(item)

    except Exception:
        db.rollback()
        destination.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail="Could not save the item report.",
        )

    finally:
        await photo.close()

    return {
        "message": "Item report with photo created successfully",
        "item": serialize_item(item),
    }

@app.get("/items")
def list_item_reports(
    report_type: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Item)

    if report_type is not None:
        if report_type not in ("lost", "found"):
            raise HTTPException(
                status_code=422,
                detail="report_type must be 'lost' or 'found'",
            )
        query = query.filter(Item.report_type == report_type)

    items = query.order_by(Item.created_at.desc()).all()
    return [
        serialize_item(
            item,
            include_description=(item.user_id == user.id),
        )
        for item in items
    ]


@app.get("/my-items")
def my_item_reports(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(Item)
        .filter(Item.user_id == user.id)
        .order_by(Item.created_at.desc())
        .all()
    )
    return [
        serialize_item(item, include_user_id=False)
        for item in items
    ]


# -------------------- TEXT NORMALIZATION --------------------

def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "")
    value = value.casefold()
    return " ".join(re.findall(r"[a-z0-9]+", value))



def text_similarity(
    text_a: str | None,
    text_b: str | None,
) -> float:
    """Calculate text similarity using TF-IDF and cosine similarity."""

    if not text_a or not text_b:
        return 0.0

    a = normalize_text(text_a)
    b = normalize_text(text_b)

    if not a or not b:
        return 0.0

    if a == b:
        return 1.0

    try:
        vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            stop_words="english",
        )

        tfidf_matrix = vectorizer.fit_transform([a, b])

        tfidf_score = float(
            cosine_similarity(
                tfidf_matrix[0:1],
                tfidf_matrix[1:2],
            )[0][0]
        )

        words_a = set(a.split())
        words_b = set(b.split())

        union = words_a | words_b

        lexical_score = (
            len(words_a & words_b) / len(union)
            if union
            else 0.0
        )

        final_score = (
            0.70 * tfidf_score
            + 0.30 * lexical_score
        )

        return max(0.0, min(1.0, final_score))

    except ValueError:
        # Handles descriptions with no usable TF-IDF vocabulary.
        return 0.0

    except Exception as exc:
        logger.exception("Text similarity error: %s", exc)
        raise

def normalize_verification_answer(value: str) -> str:
    """Normalize answers while preserving non-English letters and punctuation."""
    value = unicodedata.normalize("NFKC", value or "")
    value = value.casefold()
    return " ".join(value.split())


def get_verification_metadata(note: str | None) -> dict:
    """Read verification workflow metadata stored in admin_notes."""
    if not note:
        return {}

    try:
        data = json.loads(note)
        if isinstance(data, dict):
            return data
    except (ValueError, TypeError):
        pass

    # Support collection notes created by the older version.
    if note.startswith("COLLECTION_PLACE::"):
        return {"collection_place": note.split("::", 1)[1]}

    return {}


def save_verification_metadata(request, **updates):
    metadata = get_verification_metadata(request.admin_notes)
    metadata.update(updates)
    request.admin_notes = json.dumps(metadata)

def get_question_history(request) -> list:
    metadata = get_verification_metadata(request.admin_notes)
    history = metadata.get("question_history", [])

    return history if isinstance(history, list) else []


def save_question_history(request, history: list):
    save_verification_metadata(
        request,
        question_history=history,
    )
def collection_place_from_note(note: str | None) -> str | None:
    return get_verification_metadata(note).get("collection_place")


def collection_date_from_note(note: str | None) -> str | None:
    return get_verification_metadata(note).get("collection_date")


def collection_time_from_note(note: str | None) -> str | None:
    return get_verification_metadata(note).get("collection_time")


# -------------------- CATEGORY MATCHING --------------------

CATEGORY_ALIASES = {
    "jewellery": "jewelry",
    "jewel": "jewelry",
    "ornament": "jewelry",
    "ornaments": "jewelry",
    "ring": "jewelry",
    "rings": "jewelry",
    "necklace": "jewelry",
    "bracelet": "jewelry",
    "earrings": "jewelry",
    "mobile": "electronics",
    "mobile phone": "electronics",
    "cell phone": "electronics",
    "laptop": "electronics",
    "computer": "electronics",
    "headphones": "electronics",
    "headset": "electronics",
    "earbuds": "electronics",
    "wallets": "wallet",
    "purse": "wallet",
    "purses": "wallet",
    "handbag": "bag",
    "handbags": "bag",
    "backpack": "bag",
    "school bag": "bag",
    "watches": "watch",
    "spectacles": "eyewear",
    "glasses": "eyewear",
    "keys": "key",
    "documents": "document",
    "id card": "document",
    "identity card": "document",
    "water bottle": "bottle",
    "bottles": "bottle",
    "flask": "bottle",
    "thermos": "bottle",
}

KNOWN_CATEGORY_GROUPS = {
    "wallet": "wallet",
    "bag": "bag",
    "jewelry": "jewelry",
    "watch": "watch",
    "eyewear": "eyewear",
    "electronics": "electronics",
    "clothing": "clothing",
    "footwear": "clothing",
    "document": "document",
    "book": "book",
    "key": "key",
    "bottle": "bottle",
}


def normalize_category(value: str) -> str:
    category = normalize_text(value)
    return CATEGORY_ALIASES.get(category, category)


def category_similarity(category_a: str, category_b: str) -> float:
    a = normalize_category(category_a)
    b = normalize_category(category_b)

    if not a or not b:
        return 0.0

    if a == b:
        return 1.0

    group_a = KNOWN_CATEGORY_GROUPS.get(a)
    group_b = KNOWN_CATEGORY_GROUPS.get(b)

    if group_a and group_b:
        return 0.65 if group_a == group_b else 0.0

    # "Other" is too broad to be strong evidence.
    if a == "other" or b == "other":
        return 0.30

    # Avoid treating unrelated known categories as similar.
    if group_a or group_b:
        return 0.0

    return text_similarity(a, b)


def categories_compatible(category_a: str, category_b: str) -> bool:
    a = normalize_category(category_a)
    b = normalize_category(category_b)

    if not a or not b:
        return False

    if a == b:
        return True

    group_a = KNOWN_CATEGORY_GROUPS.get(a)
    group_b = KNOWN_CATEGORY_GROUPS.get(b)

    if group_a and group_b:
        return group_a == group_b

    # "Other" reports remain eligible, but receive a lower score.
    if a == "other" or b == "other":
        return True

    return category_similarity(a, b) >= 0.80


# -------------------- LOCATION MATCHING --------------------

LOCATION_ALIASES = {
    "malnad college of engineering hassan library": "library",
    "malnad college of engineering library": "library",
    "mce hassan library": "library",
    "mce library": "library",
    "college library": "library",
    "college canteen": "canteen",
}


def normalize_location(value: str) -> str:
    location = normalize_text(value)

    for alias, replacement in sorted(
        LOCATION_ALIASES.items(),
        key=lambda pair: len(pair[0]),
        reverse=True,
    ):
        location = re.sub(
            rf"\b{re.escape(alias)}\b",
            replacement,
            location,
        )

    return " ".join(location.split())


def location_similarity(location_a: str, location_b: str) -> float:
    a = normalize_location(location_a)
    b = normalize_location(location_b)

    if not a or not b:
        return 0.0

    if a == b:
        return 1.0

    # Different location descriptions should not automatically
    # receive a high score just because their words are related.
    semantic_score = text_similarity(a, b)

    if a in b or b in a:
        return min(0.80, semantic_score)

    return min(0.75, semantic_score)

# -------------------- DATE MATCHING --------------------

def date_similarity(date_a: datetime, date_b: datetime) -> float:
    days_apart = abs((date_a.date() - date_b.date()).days)
    return max(0.0, 1.0 - days_apart / 30.0)


def image_similarity(image_path_a: str | None, image_path_b: str | None) -> float | None:
    """
    Return visual similarity from 0.0 to 1.0.
    Uses grayscale average-hash similarity and colour-histogram similarity.
    Returns None when either image is missing or cannot be read.
    """
    if not image_path_a or not image_path_b:
        return None

    path_a = UPLOAD_DIR / Path(image_path_a).name
    path_b = UPLOAD_DIR / Path(image_path_b).name

    if not path_a.is_file() or not path_b.is_file():
        return None

    try:
        with Image.open(path_a) as source_a:
            img_a = source_a.convert("RGB")
            img_a.thumbnail((256, 256))
            img_a = img_a.copy()

        with Image.open(path_b) as source_b:
            img_b = source_b.convert("RGB")
            img_b.thumbnail((256, 256))
            img_b = img_b.copy()

        # Compare coarse grayscale structure using average hashes.
        def average_hash(image):
            pixels = list(
                image.convert("L").resize((8, 8)).getdata()
            )
            average = sum(pixels) / len(pixels)
            return [pixel >= average for pixel in pixels]

        hash_a = average_hash(img_a)
        hash_b = average_hash(img_b)

        hash_similarity = sum(
            a == b for a, b in zip(hash_a, hash_b)
        ) / len(hash_a)

        # Compare colour histograms, divided into 16 bins per channel.
        def colour_histogram(image):
            small = image.resize((128, 128))
            histogram = []
            for channel in small.split():
                raw = channel.histogram()
                bins = [
                    sum(raw[i:i + 16])
                    for i in range(0, 256, 16)
                ]
                total = sum(bins) or 1
                histogram.extend(value / total for value in bins)
            return histogram

        hist_a = colour_histogram(img_a)
        hist_b = colour_histogram(img_b)

        colour_similarity = sum(
            min(a, b) for a, b in zip(hist_a, hist_b)
        ) / 3.0

        score = 0.7 * hash_similarity + 0.3 * colour_similarity
        return max(0.0, min(1.0, score))

    except Exception:
        return None

# -------------------- MATCH SCORING --------------------

COLOR_GROUPS = {
    "black": {"black"},
    "white": {"white"},
    "blue": {"blue", "navy"},
    "navy": {"blue", "navy"},
    "red": {"red", "maroon"},
    "maroon": {"red", "maroon"},
    "green": {"green"},
    "yellow": {"yellow", "gold"},
    "gold": {"gold", "yellow"},
    "silver": {"silver", "grey", "gray"},
    "grey": {"silver", "grey", "gray"},
    "gray": {"silver", "grey", "gray"},
    "brown": {"brown"},
    "pink": {"pink"},
    "purple": {"purple"},
}




def extract_colors(text: str) -> set[str]:
    words = set(normalize_text(text).split())

    detected = {
        color
        for color in COLOR_GROUPS
        if color in words
    }

    # Merge equivalent color names into one group.
    groups = []
    for color in detected:
        matching_group = next(
            (
                group
                for group in groups
                if color in group
                or any(
                    existing in COLOR_GROUPS[color]
                    for existing in group
                )
            ),
            None,
        )

        if matching_group is None:
            groups.append(set(COLOR_GROUPS[color]))
        else:
            matching_group.update(COLOR_GROUPS[color])

    # Return one representative for each color group.
    result = set()
    for group in groups:
        result.add(next(iter(sorted(group))))

    return result




def description_conflict_penalty(
    lost: Item,
    found: Item,
) -> float:
    """Penalize conflicting main item colors, ignoring accessory colors."""
    import re

    accessory_pattern = re.compile(
        r"\b(?:cap|lid|cover|sticker|keychain|strap|"
        r"zipper|handle|scratch|button)\b"
    )

    def main_colors(item: Item) -> set[str]:
        title = normalize_text(item.title or "")
        description = normalize_text(item.description or "")

        # Prefer a color explicitly stated in the title.
        title_colors = extract_colors(title)
        if title_colors:
            return title_colors

        # Remove accessory descriptions, including their preceding color.
        description = re.sub(
            r"\b(?:with|and|has|having)\s+"
            r"(?:(?:a|an|the)\s+)?"
            r"(?:black|white|blue|navy|red|maroon|green|yellow|gold|"
            r"silver|grey|gray|brown|pink|purple)\s+"
            r"(?:cap|lid|cover|sticker|keychain|strap|zipper|handle|button)\b",
            " ",
            description,
        )

        # Also remove any remaining accessory-related details.
        description = accessory_pattern.sub(" ", description)

        return extract_colors(description)

    lost_colors = main_colors(lost)
    found_colors = main_colors(found)

    # Don't penalize when either main color is unknown or ambiguous.
    if len(lost_colors) != 1 or len(found_colors) != 1:
        return 0.0

    lost_color = next(iter(lost_colors))
    found_color = next(iter(found_colors))

    compatible = COLOR_GROUPS.get(lost_color, {lost_color})

    if found_color in compatible:
        return 0.0

    return 0.25



def calculate_match(lost: Item, found: Item) -> dict:
    title_score = text_similarity(
        lost.title,
        found.title,
    )

    description_score = text_similarity(
        lost.description,
        found.description,
    )

    # Descriptions contain more distinguishing details than titles.
    text_score = (
        0.30 * title_score
        + 0.70 * description_score
    )

    category_score = category_similarity(
        lost.category,
        found.category,
    )

    location_score = location_similarity(
        lost.location,
        found.location,
    )

    date_score = date_similarity(
        lost.item_date,
        found.item_date,
    )

    image_score = image_similarity(
        lost.image_path,
        found.image_path,
    )

    penalty = description_conflict_penalty(
        lost, found
    )

    # Reject incompatible categories.
    if not categories_compatible(
        lost.category, found.category
    ):
        final_score = 0.0

    else:
        # Use the same metadata weights whether or not photos exist.
        # Missing photos contribute no visual evidence.
        if image_score is None:
            final_score = (
                0.50 * text_score
                + 0.20 * category_score
                + 0.18 * location_score
                + 0.12 * date_score
            )
        else:
            final_score = (
                0.35 * text_score
                + 0.20 * category_score
                + 0.15 * location_score
                + 0.10 * date_score
                + 0.20 * image_score
            )

        # Weak location agreement reduces confidence.
        if location_score < 0.30:
            final_score *= 0.75
        elif location_score < 0.50:
            final_score *= 0.90

        # Reports far apart in time receive a penalty.
        if date_score < 0.30:
            final_score *= 0.80

        # Penalize contradictory main item colours.
        final_score -= penalty

        # Images are supporting evidence, not proof.
        if image_score is not None:
            if image_score < 0.20:
                final_score *= 0.70
            elif image_score < 0.35:
                final_score *= 0.85

    final_score = max(
        0.0,
        min(1.0, final_score),
    )

    return {
        "score": round(final_score * 100, 1),
        "text_similarity": round(text_score * 100, 1),
        "category_similarity": round(category_score * 100, 1),
        "location_similarity": round(location_score * 100, 1),
        "date_similarity": round(date_score * 100, 1),
        "image_similarity": (
            round(image_score * 100, 1)
            if image_score is not None
            else None
        ),
        "conflict_penalty": round(penalty * 100, 1),
    }


# -------------------- DISCOVER MATCHES --------------------

@app.get("/matches")
def discover_matches(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = db.query(Item).filter(Item.status == "open").all()

    lost_items = [i for i in items if i.report_type == "lost"]
    found_items = [i for i in items if i.report_type == "found"]

    matches = []

    for lost in lost_items:
        for found in found_items:
            # A user should only see matches involving one of their own reports.
            if user.id not in (lost.user_id, found.user_id):
                continue

            if not categories_compatible(
                lost.category,
                found.category,
            ):
                continue

            try:
                print(
                    f"MATCH DEBUG: Comparing lost item {lost.id} "
                    f"with found item {found.id}",
                    flush=True,
                )

                factors = calculate_match(lost, found)

                print(
                    f"MATCH DEBUG: Calculation successful. "
                    f"Score = {factors['score']}",
                    flush=True,
                )

            except Exception:
                import traceback

                print(
                    "MATCH DEBUG: calculate_match FAILED",
                    flush=True,
                )
                traceback.print_exc()
                raise
            # Exclude matches with a main-colour conflict.
            if factors["conflict_penalty"] > 0:
                continue

            # Require both a reasonable combined score and
            # meaningful text evidence.
            if factors["score"] < 65:
                continue

            if factors["text_similarity"] < 25:
                continue

            matches.append({
                "lost_item": {
                    "id": lost.id,
                    "title": lost.title,
                    "description": lost.description if lost.user_id == user.id else None,
                    "is_my_report": lost.user_id == user.id,
                    "category": lost.category,
                    "location": lost.location,
                    "item_date": lost.item_date.isoformat(),
                    "image_url": (
                        f"/uploads/{Path(lost.image_path).name}"
                        if lost.image_path else None
                    ),
                },
                "found_item": {
                    "id": found.id,
                    "title": found.title,
                    "description": found.description if found.user_id == user.id else None,
                    "is_my_report": found.user_id == user.id,
                    "category": found.category,
                    "location": found.location,
                    "item_date": found.item_date.isoformat(),
                    "image_url": (
                        f"/uploads/{Path(found.image_path).name}"
                        if found.image_path else None
                    ),
                },
                "match_score": factors["score"],
                "matching_factors": {
                    "text_similarity": factors["text_similarity"],
                    "category_similarity": factors["category_similarity"],
                    "location_similarity": factors["location_similarity"],
                    "date_similarity": factors["date_similarity"],
                    "image_similarity": factors["image_similarity"],
                    "conflict_penalty": factors["conflict_penalty"],
                },
                "message": (
                    "Potential match only. Ownership must be verified separately."
                ),
            })

    matches.sort(
        key=lambda match: match["match_score"],
        reverse=True,
    )

    lost_by_id = {item.id: item for item in lost_items}
    found_by_id = {item.id: item for item in found_items}

    for match in matches:
        lost_id = match["lost_item"]["id"]
        found_id = match["found_item"]["id"]

        lost = lost_by_id.get(lost_id)
        found = found_by_id.get(found_id)

        if lost is None or found is None:
            continue

        message = (
            f"Potential match found for '{lost.title}' and '{found.title}'. "
            "Review the match and verify ownership."
        )
        pair_type = f"match:{lost_id}:{found_id}"

        for recipient_id in {lost.user_id, found.user_id}:
            existing = (
                db.query(Notification)
                .filter(
                    Notification.user_id == recipient_id,
                    Notification.item_id == lost_id,
                    Notification.notification_type == pair_type,
                )
                .first()
            )

            if existing is None:
                db.add(Notification(
                    user_id=recipient_id,
                    title="Potential lost-and-found match",
                    message=message,
                    notification_type=pair_type,
                    item_id=lost_id,
                    is_read=False,
                ))

    db.commit()

    return {
        "message": "Potential lost-and-found matches",
        "matching_method": (
            "TF-IDF text similarity, normalized metadata, "
            "and visual image similarity when both photos are available"
        ),
        "total_matches": len(matches),
        "matches": matches,
    }

# -------------------- IN-APP NOTIFICATIONS --------------------

@app.get("/notifications")
def get_notifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notifications = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(100)
        .all()
    )

    return {
        "notifications": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "notification_type": n.notification_type,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in notifications
        ],
        "unread_count": sum(
            1 for n in notifications if not n.is_read
        ),
    }


@app.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notification = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
        .first()
    )

    if notification is None:
        raise HTTPException(
            status_code=404,
            detail="Notification not found",
        )

    notification.is_read = True
    db.commit()

    return {"message": "Notification marked as read"}


# -------------------- CREATE PRIVATE VERIFICATION REQUEST --------------------

@app.post("/verifications", status_code=201)
def create_verification(
    data: VerificationCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lost_item = db.get(Item, data.lost_item_id)
    found_item = db.get(Item, data.found_item_id)

    if lost_item is None or found_item is None:
        raise HTTPException(
            status_code=404,
            detail="Item not found",
        )

    if (
        lost_item.report_type != "lost"
        or found_item.report_type != "found"
    ):
        raise HTTPException(
            status_code=400,
            detail="Select one lost report and one found report",
        )

    if lost_item.user_id == found_item.user_id:
        raise HTTPException(
            status_code=400,
            detail="These reports belong to the same user",
        )

    if user.id != lost_item.user_id:
        raise HTTPException(
            status_code=403,
            detail=(
                "Only the person who reported the lost item "
                "can submit this claim"
            ),
        )

    existing = (
        db.query(VerificationRequest)
        .filter(
            VerificationRequest.lost_item_id == lost_item.id,
            VerificationRequest.found_item_id == found_item.id,
            VerificationRequest.claimant_user_id == user.id,
            VerificationRequest.status.in_([
                "pending",
                "question_set",
                "claimant_answered",
                "owner_responded",
                "needs_more_evidence",
            ]),
        )
        .first()
    )

    if existing:
        raise HTTPException(
            status_code=409,
            detail="An active verification already exists for this pair",
        )

    request = VerificationRequest(
        lost_item_id=lost_item.id,
        found_item_id=found_item.id,
        claimant_user_id=user.id,
        verification_question="",
        claimant_answer_hash=None,
        owner_answer_hash=None,
        evidence_description=(
            data.evidence_description.strip()
            if data.evidence_description
            else None
        ),
        status="pending",
    )

    db.add(request)
    db.commit()
    db.refresh(request)

    db.add(Notification(
        user_id=found_item.user_id,
        title="Ownership verification requested",
        message=(
            f"Someone submitted a private ownership claim for "
            f"found item '{found_item.title}'. Set a private question "
            "to continue verification."
        ),
        notification_type=f"verification:{request.id}",
        item_id=found_item.id,
        is_read=False,
    ))
    db.commit()

    return {
        "message": "Private verification claim submitted",
        "verification_id": request.id,
        "status": request.status,
    }


# -------------------- CLAIMANT'S VERIFICATION REQUESTS --------------------

@app.get("/verifications/mine")
def my_verifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    requests = (
        db.query(VerificationRequest)
        .filter(VerificationRequest.claimant_user_id == user.id)
        .order_by(VerificationRequest.created_at.desc())
        .all()
    )

    return [
        {
            "id": r.id,
            "lost_item_id": r.lost_item_id,
            "found_item_id": r.found_item_id,
            "verification_question": r.verification_question,
            "status": r.status,
            "evidence_description": r.evidence_description,
            "collection_place": (
                collection_place_from_note(r.admin_notes)
                if r.status == "approved"
                else None
            ),
            "collection_date": (
                collection_date_from_note(r.admin_notes)
                if r.status == "approved"
                else None
            ),
            "collection_time": (
                collection_time_from_note(r.admin_notes)
                if r.status == "approved"
                else None
            ),
            "decision_message": (
    "Your claim was approved. Check the collection location, date and time."
    if r.status == "approved"
    else "Your claim was rejected by the finder."
    if r.status == "rejected"
    else "The finder could not confidently verify ownership after three questions. Your claim is inconclusive."
    if r.status == "inconclusive"
    else None
),
            "created_at": r.created_at.isoformat(),
        }
        for r in requests
    ]


# -------------------- FOUND-ITEM OWNER'S REQUESTS --------------------

@app.get("/verifications/owner")
def owner_verifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    requests = (
        db.query(VerificationRequest)
        .join(
            Item,
            VerificationRequest.found_item_id == Item.id,
        )
        .filter(Item.user_id == user.id)
        .order_by(VerificationRequest.created_at.desc())
        .all()
    )

    return [
        {
            "id": r.id,
            "lost_item_id": r.lost_item_id,
            "found_item_id": r.found_item_id,
            "verification_question": r.verification_question,
            "expected_answer": decrypt_verification_answer(
                r.expected_answer_encrypted
            ),
            "claimant_answer": decrypt_verification_answer(
                r.claimant_answer_encrypted
            ),
            "evidence_description": r.evidence_description,
            "status": r.status,
            "question_round": get_verification_metadata(
                r.admin_notes
            ).get("question_round", 0),

            "answer_matches": get_verification_metadata(
                r.admin_notes
            ).get("answer_matches", 0),
            "question_history": [
    {
        "round": entry.get("round"),
        "question": entry.get("question"),
        "expected_answer": decrypt_verification_answer(
            entry.get("expected_answer_encrypted")
        ),
        "claimant_answer": decrypt_verification_answer(
            entry.get("claimant_answer_encrypted")
        ),
        "answer_matches": entry.get("answer_matches"),
    }
    for entry in get_question_history(r)
],

            "collection_place": collection_place_from_note(r.admin_notes) if r.status == "approved" else None,
            "created_at": r.created_at.isoformat(),
        }
        for r in requests
    ]


# -------------------- OWNER SETS PRIVATE QUESTION --------------------




# -------------------- CLAIMANT ANSWERS OWNER'S QUESTION --------------------

@app.post("/verifications/{verification_id}/claimant-answer")
def submit_claimant_answer(
    verification_id: int,
    data: ClaimantAnswerRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    request = db.get(VerificationRequest, verification_id)

    if request is None:
        raise HTTPException(
            status_code=404,
            detail="Verification request not found",
        )

    if request.claimant_user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="Only the claimant can answer this question",
        )

    if request.status != "question_set":
        raise HTTPException(
            status_code=409,
            detail="This request is not awaiting a claimant answer",
        )

    if not request.claimant_answer_hash:
        raise HTTPException(
            status_code=409,
            detail="The finder has not set an expected answer",
        )

    normalized_answer = normalize_verification_answer(
        data.claimant_answer
    )

    # Compare the answer without automatically rejecting the claim.
    answer_matches = verify_password(
        normalized_answer,
        request.claimant_answer_hash,
    )

    metadata = get_verification_metadata(request.admin_notes)
    question_round = metadata.get("question_round", 0)

    if question_round not in (1, 2, 3):
        raise HTTPException(
            status_code=409,
            detail="Invalid verification question round",
        )

    # Encrypt the claimant's answer.
    encrypted_claimant_answer = encrypt_verification_answer(
        data.claimant_answer.strip()
    )

    # Preserve the complete private question-and-answer history.
    history = get_question_history(request)

    history.append({
        "round": question_round,
        "question": request.verification_question,
        "expected_answer_encrypted": request.expected_answer_encrypted,
        "claimant_answer_encrypted": encrypted_claimant_answer,
        "answer_matches": bool(answer_matches),
    })

    save_question_history(request, history)

    # Save the current claimant answer securely.
    request.owner_answer_hash = hash_password(normalized_answer)
    request.claimant_answer_encrypted = encrypted_claimant_answer

    # Both matching and non-matching answers go to the finder.
    request.status = "claimant_answered"

    save_verification_metadata(
        request,
        question_round=question_round,
        answer_matches=bool(answer_matches),
    )

    found_item = db.get(Item, request.found_item_id)

    db.commit()

    if found_item is not None:
        db.add(Notification(
            user_id=found_item.user_id,
            title="Claimant submitted a verification answer",
            message=(
                f"The claimant submitted an answer for verification "
                f"request #{request.id}. Review the answer and decide "
                "whether to approve, ask another question, or reject."
            ),
            notification_type=f"verification-result:{request.id}",
            item_id=request.found_item_id,
            is_read=False,
        ))
        db.commit()

    return {
        "message": (
            "Your answer has been submitted. "
            "The finder will review it and make the next decision."
        ),
        "verification_id": request.id,
        "status": request.status,
    }


@app.post("/verifications/{verification_id}/owner-question")
def set_owner_question(
    verification_id: int,
    data: OwnerQuestionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    request = db.get(VerificationRequest, verification_id)

    if request is None:
        raise HTTPException(
            status_code=404,
            detail="Verification request not found",
        )

    found_item = db.get(Item, request.found_item_id)

    if found_item is None or found_item.user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="Only the found-item owner can set the question",
        )

    metadata = get_verification_metadata(request.admin_notes)
    current_round = metadata.get("question_round", 0)

    # First question
    if request.status in ("pending", "needs_more_evidence"):
        if current_round != 0:
            raise HTTPException(
                status_code=409,
                detail="The first verification question has already been used",
            )

        new_round = 1

    # Follow-up questions
    elif request.status == "claimant_answered":
        if current_round not in (1, 2):
            raise HTTPException(
                status_code=409,
                detail="The maximum of three questions has been reached",
            )

        new_round = current_round + 1

    else:
        raise HTTPException(
            status_code=409,
            detail="This request cannot receive another question",
        )

    # Save the new private question.
    request.verification_question = data.verification_question.strip()

    normalized_answer = normalize_verification_answer(
        data.expected_answer
    )

    # Store the expected answer as a hash for comparison.
    request.claimant_answer_hash = hash_password(normalized_answer)

    # Store an encrypted copy for the finder to review later.
    request.expected_answer_encrypted = encrypt_verification_answer(
        data.expected_answer.strip()
    )

    # Clear only the current answer fields.
    # Previous answers remain in question_history.
    request.claimant_answer_encrypted = None
    request.owner_answer_hash = None

    request.status = "question_set"

    save_verification_metadata(
        request,
        question_round=new_round,
        answer_matches=None,
    )

    db.commit()

    db.add(Notification(
        user_id=request.claimant_user_id,
        title="New ownership verification question",
        message=(
            f"The finder has asked verification question "
            f"{new_round} of 3 for claim #{request.id}. "
            "Open your claims to answer it."
        ),
        notification_type=f"verification-question:{request.id}",
        item_id=request.lost_item_id,
        is_read=False,
    ))

    db.commit()

    return {
        "message": "Private verification question saved",
        "verification_id": request.id,
        "question_round": new_round,
        "status": request.status,
    }

# -------------------- OWNER APPROVES OR REJECTS CLAIM --------------------

@app.post("/verifications/{verification_id}/owner-decision")
def owner_decision(
    verification_id: int,
    data: OwnerDecisionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    request = db.get(VerificationRequest, verification_id)

    if request is None:
        raise HTTPException(
            status_code=404,
            detail="Verification request not found",
        )

    found_item = db.get(Item, request.found_item_id)

    if found_item is None or found_item.user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="Only the found-item owner can decide this claim",
        )

    if request.status != "claimant_answered":
        raise HTTPException(
            status_code=409,
            detail="The claimant must submit an answer before a final decision",
        )

    metadata = get_verification_metadata(request.admin_notes)
    question_round = metadata.get("question_round", 0)

    # Inconclusive is allowed only after all three questions.
    if data.decision == "inconclusive" and question_round != 3:
        raise HTTPException(
            status_code=409,
            detail="Inconclusive decision is allowed only after three questions",
        )



    if data.decision == "approved":

        if (
            not data.collection_place
            or not data.collection_date
            or not data.collection_time
        ):
            raise HTTPException(
                status_code=422,
                detail=(
                    "Collection place, date and time are required "
                    "when approving a claim"
                ),
            )

        request.status = "approved"

        # Close both reports after successful ownership approval.
        lost_item = db.get(Item, request.lost_item_id)

        if lost_item is not None:
            lost_item.status = "closed"

        found_item.status = "closed"

        save_verification_metadata(
            request,
            collection_place=data.collection_place.strip(),
            collection_date=data.collection_date.isoformat(),
            collection_time=data.collection_time.isoformat(),
        )

        notification_title = "Your ownership claim was approved"
        notification_message = (
            f"Your claim for '{found_item.title}' was approved. "
            "Check your claims for the collection location, date and time."
        )

    elif data.decision == "rejected":

        request.status = "rejected"

        save_verification_metadata(
            request,
            collection_place=None,
            collection_date=None,
            collection_time=None,
        )

        notification_title = "Your ownership claim was rejected"
        notification_message = (
            f"Your ownership claim for '{found_item.title}' "
            "was rejected by the finder."
        )

    elif data.decision == "inconclusive":

        request.status = "inconclusive"

        save_verification_metadata(
            request,
            collection_place=None,
            collection_date=None,
            collection_time=None,
        )

        notification_title = "Your ownership claim is inconclusive"
        notification_message = (
            "The finder could not confidently verify ownership "
            "after three questions. Your claim is now closed."
        )

    else:
        raise HTTPException(
            status_code=422,
            detail="Invalid decision. Use approved, rejected, or inconclusive.",
        )



    db.add(Notification(
        user_id=request.claimant_user_id,
        title=notification_title,
        message=notification_message,
        notification_type=f"verification-decision:{request.id}",
        item_id=request.lost_item_id,
        is_read=False,
    ))

    db.commit()
    db.refresh(request)

    return {
        "message": (
            "Ownership claim approved"
            if request.status == "approved"
            else "Ownership claim rejected"
            if request.status == "rejected"
            else "Ownership claim marked inconclusive"
        ),
        "verification_id": request.id,
        "status": request.status,
    }
