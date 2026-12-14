"""Offline, separately governed PhysioNet 2019 rolling-window preparation.

This module never serves source rows to the Patient Intelligence UI, trains a model,
calculates probabilities, or labels the public dataset synthetic. It is disabled by
default and requires an explicit local dataset path plus a separate opt-in flag.
"""
from __future__ import annotations

import csv
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from . import config, storage

LABEL_COLUMN = "SepsisLabel"
ID_COLUMN = "stay_key_sha256"


def status() -> dict:
    configured = bool(config.PHYSIONET2019_DATA_DIR)
    path = Path(config.PHYSIONET2019_DATA_DIR).expanduser() if configured else None
    available = bool(config.RESEARCH_PREP_ENABLED and path and path.is_dir())
    return {
        "status": "ready_for_research_preparation" if available else "disabled_or_unavailable",
        "enabled": config.RESEARCH_PREP_ENABLED,
        "dataset_configured": configured,
        "dataset_path_exists": bool(path and path.is_dir()),
        "model_configured": bool(config.SEPSIS_MODEL_PATH),
        "prediction_available": False,
        "rolling_window_preparation_available": available,
        "provenance_verified": False,
        "notice": (
            "Separate offline research only. The operator-supplied dataset directory is not provenance-verified. Official PhysioNet "
            "records, if independently verified, are real de-identified data, not synthetic, and are never shown in this demo's "
            "patient workspace. No model inference, training, probabilities, or clinical validation are available."
        ),
    }


def _causal_row(rows: list[dict[str, str]], index: int, feature_columns: list[str], window_hours: int) -> dict[str, str]:
    start = max(0, index - window_hours + 1)
    window = rows[start:index + 1]  # Includes current hour only; no future measurements.
    result: dict[str, str] = {}
    for column in feature_columns:
        observed: list[float] = []
        for row in window:
            value = row.get(column, "").strip()
            if not value or value.lower() in {"nan", "na", "null"}:
                continue
            try:
                number = float(value)
            except ValueError:
                continue
            if number == number and abs(number) != float("inf"):
                observed.append(number)
        result[f"{column}__last"] = f"{observed[-1]:.8g}" if observed else ""
        result[f"{column}__count_{window_hours}h"] = str(len(observed))
    result["history_hours"] = str(len(window))
    return result


def prepare_rolling_dataset(*, window_hours: int = 6, horizon_hours: int = 6,
                            max_stays: int = 50000, max_samples: int = 100_000,
                            actor: str = "local-research-operator") -> dict:
    state = status()
    if not state["rolling_window_preparation_available"]:
        raise RuntimeError("Research preparation is disabled or the configured PhysioNet directory is unavailable")
    if not (1 <= window_hours <= 72 and 1 <= horizon_hours <= 24 and 1 <= max_stays <= 50000 and 1 <= max_samples <= 500000):
        raise ValueError("Window, horizon, or stay limit is outside the supported range")
    source = Path(config.PHYSIONET2019_DATA_DIR).expanduser().resolve()
    files = sorted(source.rglob("*.psv"))[:max_stays]
    if not files:
        raise ValueError("No PhysioNet .psv stays found in the configured directory")
    created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    run_id = hashlib.sha256(f"{created_at}:{source}".encode()).hexdigest()[:20]
    output_dir = config.DATA_DIR / "research" / run_id
    output_dir.mkdir(parents=True, exist_ok=False, mode=0o700)
    feature_columns: list[str] | None = None
    sample_count = positive_count = stay_count = 0
    output_path = output_dir / "rolling_window_features.csv"
    try:
        with output_path.open("w", newline="", encoding="utf-8") as output:
            writer: csv.DictWriter | None = None
            for file in files:
                if file.stat().st_size > 10 * 1024 * 1024:
                    continue
                with file.open("r", newline="", encoding="utf-8") as handle:
                    reader = csv.DictReader(handle, delimiter="|")
                    if not reader.fieldnames or LABEL_COLUMN not in reader.fieldnames:
                        continue
                    rows = []
                    for row in reader:
                        if len(rows) >= 20000:
                            rows = []
                            break
                        rows.append(row)
                if len(rows) < 2:
                    continue
                columns = [name for name in reader.fieldnames if name != LABEL_COLUMN]
                if feature_columns is None:
                    feature_columns = columns
                    header = [ID_COLUMN, "hours_from_admission", "label_future_sepsislabel_within_horizon"]
                    for col in columns:
                        header.extend((f"{col}__last", f"{col}__count_{window_hours}h"))
                    header.append("history_hours")
                    writer = csv.DictWriter(output, fieldnames=header, extrasaction="ignore")
                    writer.writeheader()
                elif columns != feature_columns:
                    continue
                stay_key = hashlib.sha256(file.relative_to(source).as_posix().encode()).hexdigest()
                labels = []
                for row in rows:
                    try:
                        labels.append(int(float(row.get(LABEL_COLUMN, "0") or "0") > 0))
                    except ValueError:
                        labels.append(0)
                first_positive = next((i for i, value in enumerate(labels) if value == 1), len(rows))
                # Exclude current-positive rows. The target is explicitly future *provided
                # SepsisLabel*, not clinical onset; source labels themselves use a lead interval.
                for index in range(0, min(first_positive, len(rows) - horizon_hours)):
                    future_label = int(any(labels[index + 1:index + 1 + horizon_hours]))
                    features = _causal_row(rows, index, feature_columns, window_hours)
                    writer.writerow({ID_COLUMN: stay_key, "hours_from_admission": index + 1,
                                     "label_future_sepsislabel_within_horizon": future_label, **features})
                    sample_count += 1
                    positive_count += future_label
                    if sample_count >= max_samples:
                        break
                stay_count += 1
                if sample_count >= max_samples:
                    break
        if feature_columns is None or not sample_count:
            output_path.unlink(missing_ok=True)
            output_dir.rmdir()
            raise ValueError("No eligible causal rolling-window samples were found")
        manifest = {
            "run_id": run_id,
            "created_at": created_at,
            "prepared_by_local_label": actor[:120],
            "operator_attestation": "source, access rights, and license reviewed; offline non-clinical research only",
            "dataset": "operator-supplied PhysioNet 2019-format .psv data (source not verified)",
            "intended_dataset": "PhysioNet/Computing in Cardiology Challenge 2019; operator must verify source",
            "data_classification": "operator-provided research data; provenance not verified by this tool; not labeled synthetic",
            "license": "Operator must verify applicable license, attribution, and sharing obligations; official PhysioNet 2019 source lists ODbL.",
            "task": "offline causal rolling-window feature preparation only; no fitted model or inference",
            "label_definition": f"any supplied SepsisLabel == 1 within the next {horizon_hours} recorded hours; current positive rows excluded",
            "source_label_caveat": "The challenge SepsisLabel uses a lead interval before onset; this target is not clinical onset or a clinical diagnosis.",
            "source_provenance": "The configured directory is operator-supplied and not authenticated or checksummed by this tool.",
            "feature_window_hours": window_hours,
            "horizon_hours": horizon_hours,
            "sample_count": sample_count,
            "positive_label_count": positive_count,
            "stay_count": stay_count,
            "feature_count": len(feature_columns) * 2 + 1,
            "output_file": str(output_path.relative_to(config.DATA_DIR)),
            "patient_workspace_access": False,
            "probabilities_generated": False,
            "clinical_validation": False,
        }
        (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        output_path.chmod(0o600)
        (output_dir / "manifest.json").chmod(0o600)
        with storage.connect() as db:
            db.execute("INSERT INTO research_runs VALUES(?,?,?,?,?,?)",
                       (run_id, config.ORGANIZATION_ID, manifest["dataset"], "prepared_offline",
                        json.dumps(manifest), created_at))
            storage.audit(db, actor[:120], "research.rolling_window_prepared", run_id,
                          {"sample_count": sample_count, "stays": stay_count,
                           "operator_attestation_recorded": True,
                           "authenticated_independent_governance": False})
        return manifest
    except Exception:
        # Never leave a partial or manifest-free research export behind.
        shutil.rmtree(output_dir, ignore_errors=True)
        raise


def list_runs() -> list[dict]:
    with storage.connect() as db:
        rows = db.execute("SELECT details_json FROM research_runs WHERE organization_id=? ORDER BY created_at DESC",
                          (config.ORGANIZATION_ID,)).fetchall()
    return [json.loads(row["details_json"]) for row in rows]
