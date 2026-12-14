"""Environment-backed configuration for the local AYNTRIA demo sidecar."""
from __future__ import annotations

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("AYNTRIA_DATA_DIR", PROJECT_ROOT / "data")).expanduser().resolve()
DATABASE_PATH = DATA_DIR / "ayntria_demo.sqlite3"
DOCUMENTS_DIR = DATA_DIR / "documents"
ORGANIZATION_ID = os.environ.get("AYNTRIA_ORGANIZATION_ID", "lako-local-demo").strip()[:100] or "lako-local-demo"
MAX_UPLOAD_BYTES = min(max(int(os.environ.get("AYNTRIA_MAX_UPLOAD_BYTES", 10 * 1024 * 1024)), 1024), 25 * 1024 * 1024)
MAX_EXTRACTED_CHARS = 4_000_000
MAX_CONTEXT_CHARS = 12_000
MAX_RETRIEVAL_CHUNKS = 5
CHUNK_CHARS = 1200
CHUNK_OVERLAP = 180

MEDGEMMA_BASE_URL = os.environ.get("MEDGEMMA_BASE_URL", "").strip().rstrip("/")
MEDGEMMA_MODEL_ID = os.environ.get("MEDGEMMA_MODEL_ID", "medgemma-2-E4B-it").strip()
MEDGEMMA_TIMEOUT_SECONDS = min(max(float(os.environ.get("MEDGEMMA_TIMEOUT_SECONDS", "45")), 1), 180)
EMBEDDINGGEMMA_MODEL_PATH = os.environ.get("EMBEDDINGGEMMA_MODEL_PATH", "").strip()
EMBEDDINGGEMMA_BASE_URL = os.environ.get("EMBEDDINGGEMMA_BASE_URL", "").strip().rstrip("/")
EMBEDDINGGEMMA_MODEL_ID = os.environ.get("EMBEDDINGGEMMA_MODEL_ID", "google/embeddinggemma-2").strip()
EMBEDDINGGEMMA_API_KEY = os.environ.get("EMBEDDINGGEMMA_API_KEY", "").strip()
PHYSIONET2019_DATA_DIR = os.environ.get("PHYSIONET2019_DATA_DIR", "").strip()
SEPSIS_MODEL_PATH = os.environ.get("AYNTRIA_SEPSIS_MODEL_PATH", "").strip()
RESEARCH_PREP_ENABLED = os.environ.get("AYNTRIA_ENABLE_RESEARCH_PREP", "0").strip().lower() in {"1", "true", "yes"}
FRONTEND_ORIGINS = {
    value.strip()
    for value in os.environ.get(
        "AYNTRIA_FRONTEND_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000,http://localhost:4173,http://127.0.0.1:4173"
    ).split(",")
    if value.strip()
}
