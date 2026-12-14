"""Safe, provenance-preserving document extraction for local demo uploads."""
from __future__ import annotations

import hashlib
import html
import os
import re
import shutil
import subprocess
import tempfile
import uuid
import zipfile
from email.parser import BytesParser
from email.policy import default
from pathlib import Path
from xml.etree import ElementTree

from . import config, storage

ALLOWED_EXTENSIONS = {".txt", ".md", ".markdown", ".pdf", ".docx"}


class DocumentError(ValueError):
    pass


def _plain_text(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _extract_docx(data: bytes) -> list[tuple[int | None, str | None, str]]:
    try:
        with zipfile.ZipFile(__import__("io").BytesIO(data)) as archive:
            infos = archive.infolist()
            if len(infos) > 200 or sum(item.file_size for item in infos) > 20 * 1024 * 1024:
                raise DocumentError("DOCX archive exceeds safe extraction limits")
            if "word/document.xml" not in archive.namelist():
                raise DocumentError("DOCX document content is missing")
            xml_data = archive.read("word/document.xml")
    except (zipfile.BadZipFile, KeyError) as exc:
        raise DocumentError("Invalid DOCX file") from exc
    try:
        root = ElementTree.fromstring(xml_data)
    except ElementTree.ParseError as exc:
        raise DocumentError("DOCX XML could not be parsed") from exc
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    output: list[tuple[int | None, str | None, str]] = []
    section: str | None = None
    for para in root.findall(".//w:body/w:p", ns):
        text = "".join(node.text or "" for node in para.findall(".//w:t", ns)).strip()
        if not text:
            continue
        style = para.find("w:pPr/w:pStyle", ns)
        style_name = style.attrib.get(f"{{{ns['w']}}}val", "") if style is not None else ""
        if style_name.lower().startswith("heading"):
            section = text[:200]
            continue
        output.append((None, section, text))
    return output


def _extract_pdf(data: bytes) -> list[tuple[int | None, str | None, str]]:
    executable = shutil.which("pdftotext")
    if not executable:
        raise DocumentError("PDF extraction requires the system pdftotext utility")
    with tempfile.TemporaryDirectory(prefix="ayntria-pdf-") as temp_dir:
        source = Path(temp_dir) / "upload.pdf"
        target = Path(temp_dir) / "extract.txt"
        source.write_bytes(data)
        try:
            result = subprocess.run(
                [executable, "-layout", "-enc", "UTF-8", str(source), str(target)],
                capture_output=True, timeout=30, check=False,
                env={"PATH": os.environ.get("PATH", ""), "HOME": temp_dir},
            )
        except subprocess.TimeoutExpired as exc:
            raise DocumentError("PDF extraction timed out") from exc
        if result.returncode != 0 or not target.exists():
            raise DocumentError("PDF could not be extracted as text")
        text = target.read_text("utf-8", errors="replace")
    return [(index, None, page) for index, page in enumerate(text.split("\f"), start=1) if page.strip()]


def extract(filename: str, data: bytes) -> list[tuple[int | None, str | None, str]]:
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise DocumentError("Upload exceeds the configured byte limit")
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise DocumentError("Supported formats: PDF, DOCX, TXT, and Markdown")
    if extension == ".pdf":
        pages = _extract_pdf(data)
    elif extension == ".docx":
        pages = _extract_docx(data)
    else:
        text = _plain_text(data)
        if extension in {".md", ".markdown"}:
            pages = []
            section: str | None = None
            for line in text.splitlines():
                heading = re.match(r"^#{1,6}\s+(.+?)\s*#*\s*$", line)
                if heading:
                    section = heading.group(1).strip()[:200]
                elif line.strip():
                    pages.append((None, section, line.strip()))
        else:
            pages = [(None, None, line.strip()) for line in text.splitlines() if line.strip()]
    char_count = sum(len(text) for _, _, text in pages)
    if char_count == 0:
        raise DocumentError("No extractable text was found")
    if char_count > config.MAX_EXTRACTED_CHARS:
        raise DocumentError("Extracted document exceeds the text limit")
    return pages


def make_chunks(pages: list[tuple[int | None, str | None, str]]) -> list[tuple[int, int | None, str | None, str]]:
    chunks: list[tuple[int, int | None, str | None, str]] = []
    for page, section, text in pages:
        text = re.sub(r"\s+", " ", html.unescape(text)).strip()
        cursor = 0
        while cursor < len(text):
            end = min(cursor + config.CHUNK_CHARS, len(text))
            if end < len(text):
                boundary = text.rfind(" ", cursor + config.CHUNK_CHARS // 2, end)
                if boundary > cursor:
                    end = boundary
            part = text[cursor:end].strip()
            if part:
                chunks.append((len(chunks), page, section, part))
            if end >= len(text):
                break
            cursor = max(end - config.CHUNK_OVERLAP, cursor + 1)
    return chunks


def ingest(filename: str, media_type: str, data: bytes, actor: str) -> dict:
    pages = extract(filename, data)
    chunks = make_chunks(pages)
    document_id = str(uuid.uuid4())
    digest = hashlib.sha256(data).hexdigest()
    safe_filename = Path(filename.replace("\\", "/")).name[:180] or "upload"
    extension = Path(safe_filename).suffix.lower()
    stored_path = config.DOCUMENTS_DIR / f"{document_id}{extension}"
    config.DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    stored_path.write_bytes(data)
    os.chmod(stored_path, 0o600)
    try:
        with storage.connect() as db:
            db.execute(
                "INSERT INTO documents(id,organization_id,filename,media_type,sha256,byte_size,status,uploaded_by,created_at,extracted_chars) "
                "VALUES(?,?,?,?,?,?,'pending_review',?,?,?)",
                (document_id, config.ORGANIZATION_ID, safe_filename, media_type[:120], digest,
                 len(data), actor[:120], storage.utc_now(), sum(len(text) for _, _, text in pages)),
            )
            db.executemany(
                "INSERT INTO chunks(id,document_id,organization_id,chunk_index,page_number,section,text) VALUES(?,?,?,?,?,?,?)",
                [(str(uuid.uuid4()), document_id, config.ORGANIZATION_ID, index, page, section, text)
                 for index, page, section, text in chunks],
            )
            storage.audit(db, actor, "document.uploaded_pending_review", document_id,
                          {"filename": safe_filename, "sha256": digest, "chunks": len(chunks)})
    except Exception:
        stored_path.unlink(missing_ok=True)
        raise
    return {"id": document_id, "filename": safe_filename, "status": "pending_review",
            "extracted_chars": sum(len(text) for _, _, text in pages), "chunks": len(chunks)}


def parse_multipart(content_type: str, body: bytes) -> tuple[dict[str, str], str, str, bytes]:
    message = BytesParser(policy=default).parsebytes(
        b"Content-Type: " + content_type.encode("latin-1", "replace") + b"\r\nMIME-Version: 1.0\r\n\r\n" + body
    )
    if not message.is_multipart():
        raise DocumentError("Expected a multipart form upload")
    fields: dict[str, str] = {}
    file_part = None
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        payload = part.get_payload(decode=True) or b""
        filename = part.get_filename()
        if filename is not None:
            if name == "file":
                file_part = (filename, part.get_content_type(), payload)
        else:
            fields[name] = payload.decode("utf-8", errors="replace")[:500]
    if not file_part:
        raise DocumentError("Upload is missing the file field")
    return fields, *file_part
