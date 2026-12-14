"""Dependency-free loopback API for the optional local workspace sidecar."""
from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from . import config, documents, research, retrieval, storage

MAX_REQUEST_BYTES = config.MAX_UPLOAD_BYTES + 1024 * 1024
ACTOR_RE = re.compile(r"^[\w .@+-]{1,120}$")


def _json_bytes(payload: object) -> bytes:
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    server_version = "AYNTRIA-local-demo/1.0"

    def log_message(self, fmt: str, *args: object) -> None:
        print(f"AYNTRIA API {self.client_address[0]} - {fmt % args}")

    def _send(self, status: int, payload: object) -> None:
        data = _json_bytes(payload)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def _body(self) -> bytes:
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise documents.DocumentError("Invalid content length") from exc
        if size <= 0 or size > MAX_REQUEST_BYTES:
            raise documents.DocumentError("Request is empty or exceeds the request limit")
        data = self.rfile.read(size)
        if len(data) != size:
            raise documents.DocumentError("Incomplete request body")
        return data

    def _actor(self, values: dict[str, object]) -> str:
        actor = str(values.get("actor", "local-operator")).strip()
        if not ACTOR_RE.fullmatch(actor):
            raise documents.DocumentError("Actor label contains unsupported characters")
        return actor

    def do_OPTIONS(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin not in config.FRONTEND_ORIGINS:
            self._send(403, {"error": "Origin not allowed"})
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def end_headers(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin in config.FRONTEND_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        super().end_headers()

    def do_GET(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin and origin not in config.FRONTEND_ORIGINS:
            self._send(403, {"error": "Origin not allowed"})
            return
        path = urlparse(self.path).path
        try:
            if path == "/api/health":
                self._send(200, {"status": "ok", "scope": "local synthetic research demo"})
            elif path == "/api/status":
                self._send(200, {
                    "notice": "SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE. No diagnosis or clinical validation.",
                    "providers": retrieval.provider_status(),
                    "research": research.status(),
                    "storage": {"kind": "sqlite", "organization_scope": config.ORGANIZATION_ID,
                                "access_control": "not_implemented_local_demo_only"},
                })
            elif path == "/api/documents":
                self._send(200, {"documents": storage.list_documents()})
            elif path == "/api/audit":
                self._send(200, {"events": storage.list_audit_events()})
            elif path == "/api/research/runs":
                self._send(200, {"runs": research.list_runs(), "status": research.status()})
            elif path == "/api/knowledge":
                self._send(200, {"notice": "Lexical retrieval is a keyword fallback, not semantic model inference.",
                                 "documents": storage.list_documents(),
                                 "retrieval_method": retrieval.provider_status()["retrieval"]})
            else:
                self._send(404, {"error": "Not found"})
        except Exception as exc:
            self._send(500, {"error": str(exc)[:240]})

    def do_POST(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin and origin not in config.FRONTEND_ORIGINS:
            self._send(403, {"error": "Origin not allowed"})
            return
        path = urlparse(self.path).path
        try:
            if path == "/api/documents":
                if "multipart/form-data" not in self.headers.get("Content-Type", ""):
                    raise documents.DocumentError("Upload must use multipart/form-data")
                body = self._body()
                fields, filename, media_type, data = documents.parse_multipart(self.headers["Content-Type"], body)
                if fields.get("synthetic_attestation") != "yes":
                    raise documents.DocumentError("Operator must attest that the upload contains synthetic/demo-only material")
                actor = self._actor(fields)
                result = documents.ingest(filename, media_type, data, actor)
                self._send(201, {"document": result,
                                 "notice": "Document is pending review; it is unavailable to retrieval until approved."})
                return
            body = self._body()
            values = json.loads(body.decode("utf-8"))
            if not isinstance(values, dict):
                raise documents.DocumentError("Expected a JSON object")
            actor = self._actor(values)
            if path.startswith("/api/documents/") and path.endswith("/review"):
                parts = path.strip("/").split("/")
                if len(parts) != 4:
                    self._send(404, {"error": "Not found"})
                    return
                document_id = parts[2]
                decision = values.get("decision")
                if decision not in {"approved", "rejected"}:
                    raise documents.DocumentError("Decision must be approved or rejected")
                with storage.connect() as db:
                    row = db.execute("SELECT status,uploaded_by FROM documents WHERE id=? AND organization_id=?",
                                     (document_id, config.ORGANIZATION_ID)).fetchone()
                    if not row:
                        self._send(404, {"error": "Document not found"})
                        return
                    if row["status"] != "pending_review":
                        self._send(409, {"error": "Only pending documents may be reviewed"})
                        return
                    if actor.casefold() == row["uploaded_by"].casefold():
                        self._send(409, {"error": "Reviewer label must differ from uploader label. This local label check is not authenticated identity verification."})
                        return
                    db.execute("UPDATE documents SET status=?,reviewed_by=?,reviewed_at=? WHERE id=? AND organization_id=?",
                               (decision, actor, storage.utc_now(), document_id, config.ORGANIZATION_ID))
                    storage.audit(db, actor, f"document.{decision}", document_id,
                                  {"uploaded_by": row["uploaded_by"], "approval_is_local_workflow_only": True})
                self._send(200, {"id": document_id, "status": decision,
                                 "notice": "Local review status recorded. The demo has no authenticated independent-approver controls."})
                return
            if path == "/api/knowledge/search":
                query = str(values.get("query", "")).strip()
                if not query or len(query) > 2000:
                    raise documents.DocumentError("Query must contain 1–2000 characters")
                if values.get("synthetic_attestation") != "yes":
                    raise documents.DocumentError("Search is limited to explicitly attested synthetic/demo-only content")
                method = retrieval.provider_status()["retrieval"]
                sources = retrieval.semantic_search(query)
                if sources is None:
                    method = "lexical_fallback"
                    sources = retrieval.lexical_search(query)
                answer, provider = retrieval.medgemma_answer(query, sources)
                with storage.connect() as db:
                    storage.audit(db, actor, "knowledge.search", "approved_documents",
                                  {"query_sha256": hashlib.sha256(query.encode()).hexdigest(),
                                   "retrieval_method": method, "source_count": len(sources)})
                self._send(200, {"retrieval_method": method, "provider_status": provider,
                                 "answer": answer,
                                 "message": ("No matching approved document excerpts were found." if not sources else None)
                                 if answer is None else None,
                                 "sources": [{key: source[key] for key in ("source_id", "document_id", "filename", "page", "section", "chunk_index", "score", "text")}
                                             for source in sources],
                                 "notice": "Experimental document-grounding demo only. Verify source passages. Not clinical advice."})
                return
            if path == "/api/research/prepare":
                if values.get("research_attestation") != "source_rights_verified_offline_research_only":
                    raise documents.DocumentError(
                        "Explicitly attest that dataset provenance, access rights, and license were reviewed and this is offline non-clinical research only"
                    )
                manifest = research.prepare_rolling_dataset(
                    window_hours=int(values.get("window_hours", 6)),
                    horizon_hours=int(values.get("horizon_hours", 6)),
                    max_stays=int(values.get("max_stays", 50000)),
                    max_samples=int(values.get("max_samples", 100_000)),
                    actor=actor,
                )
                self._send(201, {"run": manifest})
                return
            self._send(404, {"error": "Not found"})
        except (documents.DocumentError, ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send(400, {"error": str(exc)[:300]})
        except RuntimeError as exc:
            self._send(409, {"error": str(exc)[:300]})
        except Exception as exc:
            self._send(500, {"error": str(exc)[:240]})

    def do_PUT(self) -> None:
        self._send(405, {"error": "Method not allowed"})

    def do_DELETE(self) -> None:
        self._send(405, {"error": "Method not allowed"})


def main() -> None:
    storage.initialize()
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    host = os.environ.get("AYNTRIA_API_HOST", "127.0.0.1")
    if host not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit("The unauthenticated local demo API must bind to loopback only")
    port = int(os.environ.get("AYNTRIA_API_PORT", "8765"))
    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    print(f"AYNTRIA local demo API listening on http://{host}:{port}")
    print("No authentication or user-level access control is implemented; loopback binding only.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
