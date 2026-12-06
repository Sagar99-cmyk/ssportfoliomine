"""
Local Whisper transcription service for the portfolio JARVIS.

Design goals (8 GB RAM / Intel Iris Xe class hardware):
  - faster-whisper + CTranslate2 int8 on CPU: no torch, no GPU, ~75 MB model.
  - One lazily-loaded model per process; no per-request allocation.
  - Pushes raw audio into a temp file only once, deletes it immediately after.
  - VAD filtering so trailing silence is never decoded.

Run:
  pip install -r python/requirements.txt
  python python/whisper_service.py            # http://127.0.0.1:5050

Environment:
  WHISPER_MODEL=tiny|base|small   (default: base)
  WHISPER_PORT=5050
  WHISPER_LANGUAGE=               (empty = auto detect)
"""

from __future__ import annotations

import os
import tempfile
import time
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

try:  # imported lazily so /health still answers if the wheel is missing
    from faster_whisper import WhisperModel
except Exception as exc:  # pragma: no cover - import guard
    WhisperModel = None  # type: ignore[assignment]
    IMPORT_ERROR = str(exc)
else:
    IMPORT_ERROR = ""

MODEL_NAME = os.environ.get("WHISPER_MODEL", "base")
PORT = int(os.environ.get("WHISPER_PORT", "5050"))
DEFAULT_LANGUAGE = os.environ.get("WHISPER_LANGUAGE", "").strip() or None
MAX_BYTES = 15 * 1024 * 1024

app = FastAPI(title="Portfolio Whisper", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

_model: Optional["WhisperModel"] = None  # type: ignore[name-defined]


def get_model() -> "WhisperModel":  # type: ignore[name-defined]
    """Load once, reuse forever (first call downloads the model)."""
    global _model
    if WhisperModel is None:
        raise HTTPException(status_code=503, detail=f"faster-whisper not installed: {IMPORT_ERROR}")
    if _model is None:
        _model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", num_workers=1)
    return _model


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "engine": "faster-whisper",
        "model": MODEL_NAME,
        "loaded": _model is not None,
        "installed": WhisperModel is not None,
    }


@app.post("/transcribe")
async def transcribe(request: Request) -> dict:
    audio = await request.body()
    if not audio:
        raise HTTPException(status_code=400, detail="Empty audio body.")
    if len(audio) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Audio exceeds 15 MB.")

    language = (request.query_params.get("language") or DEFAULT_LANGUAGE or "").strip() or None
    if language:
        # Accept both "en" and "en-IN"; faster-whisper only knows bare codes.
        language = language.split("-")[0].lower()[:2] or None

    started = time.time()
    info = None
    handle = tempfile.NamedTemporaryFile(suffix=".webm", delete=False)
    try:
        handle.write(audio)
        handle.flush()
        handle.close()

        model = get_model()
        segments, info = model.transcribe(
            handle.name,
            language=language,
            beam_size=1,
            best_of=1,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500},
            condition_on_previous_text=False,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
    finally:
        try:
            os.unlink(handle.name)
        except OSError:
            pass

    return {
        "text": text,
        "language": getattr(info, "language", None) or language,
        "engine": "faster-whisper",
        "model": MODEL_NAME,
        "durationMs": int((time.time() - started) * 1000),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="info")
