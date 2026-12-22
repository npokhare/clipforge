import asyncio
import base64
import json
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.core.config import settings
from app.models.media_analysis import (ClipCandidate, ClipCandidateBatch, TranscriptSegment, CLIP_CANDIDATE_SCHEMA,
    VisualMoment, VisualMomentBatch, VISUAL_MOMENT_SCHEMA)

MAX_TRANSCRIPTION_FILE_BYTES = 24 * 1024 * 1024
TRANSCRIPTION_CHUNK_SECONDS = 15 * 60
MAX_VISUAL_FRAMES = 12


class MediaAnalysisError(Exception):
    pass


def ffmpeg_executable() -> str:
    if settings.ffmpeg_path:
        return str(settings.ffmpeg_path)
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError) as exc:
        raise MediaAnalysisError("Local FFmpeg is unavailable. Reinstall ClipForge's media dependencies.") from exc


def video_duration_seconds(path: Path) -> float:
    executable = ffmpeg_executable()
    try:
        result = subprocess.run([executable, "-hide_banner", "-i", str(path)], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MediaAnalysisError("Could not inspect this video. Check that the file is a supported video format.") from exc
    output = result.stderr or result.stdout
    match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", output)
    if not match:
        raise MediaAnalysisError("ClipForge could not read the video's duration or audio stream.")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def _extract_audio(path: Path, offset: float, duration: float, output_path: Path) -> None:
    command = [ffmpeg_executable(), "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{offset:.3f}",
        "-i", str(path), "-t", f"{duration:.3f}", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k",
        "-f", "mp3", str(output_path)]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=max(180, int(duration * 2)))
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MediaAnalysisError("Could not extract audio from this video.") from exc
    if result.returncode != 0 or not output_path.exists() or output_path.stat().st_size == 0:
        raise MediaAnalysisError("This video does not contain audio that ClipForge can transcribe.")
    if output_path.stat().st_size > MAX_TRANSCRIPTION_FILE_BYTES:
        raise MediaAnalysisError("Extracted audio exceeds the transcription service's 25 MB request limit.")


def _multipart_transcription(audio_path: Path) -> list[TranscriptSegment]:
    if not settings.openai_api_key:
        raise MediaAnalysisError("OpenAI transcription is not configured. Add OPENAI_API_KEY to backend/.env and restart ClipForge.")
    boundary = "----ClipForge" + __import__("secrets").token_hex(16)
    audio = audio_path.read_bytes()
    fields = [
        ("model", b"whisper-1"),
        ("response_format", b"verbose_json"),
        ("timestamp_granularities[]", b"segment"),
    ]
    pieces = []
    for name, value in fields:
        pieces.extend([f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n".encode(), value, b"\r\n"])
    pieces.extend([f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.mp3\"\r\nContent-Type: audio/mpeg\r\n\r\n".encode(), audio, b"\r\n"])
    pieces.append(f"--{boundary}--\r\n".encode())
    request = Request("https://api.openai.com/v1/audio/transcriptions", data=b"".join(pieces),
        headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST")
    try:
        with urlopen(request, timeout=180) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code == 401:
            raise MediaAnalysisError("OpenAI rejected the API key. Check OPENAI_API_KEY in backend/.env.") from exc
        if exc.code == 429:
            raise MediaAnalysisError("OpenAI usage quota or rate limit reached. Check your account and retry.") from exc
        raise MediaAnalysisError(f"OpenAI transcription failed with HTTP {exc.code}.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise MediaAnalysisError("Could not reach OpenAI for transcription. Check the network and retry.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise MediaAnalysisError("OpenAI returned an unreadable transcription response.") from exc
    segments = []
    for item in payload.get("segments", []):
        try:
            start, end = float(item["start"]), float(item["end"])
            text = str(item.get("text", "")).strip()
            if text and end > start:
                segments.append(TranscriptSegment(start=start, end=end, text=text))
        except (KeyError, TypeError, ValueError):
            continue
    if not segments and payload.get("text", "").strip():
        raise MediaAnalysisError("Transcription returned text without usable timestamps; no clips were created.")
    return segments


def _find_output_text(payload: dict) -> str:
    parts = []
    for item in payload.get("output", []):
        if item.get("type") == "message":
            for content in item.get("content", []):
                if content.get("type") == "refusal":
                    raise MediaAnalysisError("OpenAI declined to analyze this transcript.")
                if content.get("type") == "output_text":
                    parts.append(content.get("text", ""))
    if not parts or payload.get("status") != "completed":
        raise MediaAnalysisError("OpenAI returned an incomplete clip analysis.")
    return "".join(parts)


def _score_transcript_chunk(segments: list[TranscriptSegment]) -> list[ClipCandidate]:
    if not segments:
        return []
    transcript = [{"start": round(segment.start, 2), "end": round(segment.end, 2), "text": segment.text} for segment in segments]
    instructions = (
        "You are a reaction-video clip analyst. From this timestamped transcript, suggest up to 5 distinct, "
        "watchable moments for a personal reaction compilation. Favor clear funny, surprising, emotional, "
        "controversial, high-energy, or insightful spoken moments. Use only the supplied words and timestamps; "
        "do not infer facial expressions, visuals, events, or reactions absent from the transcript. Do not invent "
        "quotes. Candidate start/end times must closely match supplied segment timestamps, include enough context, "
        "and be between 5 and 45 seconds. Skip weak or repetitive moments rather than forcing candidates. "
        "Scores estimate transcript-based editing potential and are suggestions for human review, not facts."
    )
    body = {
        "model": settings.openai_model,
        "instructions": instructions,
        "input": json.dumps(transcript, ensure_ascii=False),
        "text": {"format": {"type": "json_schema", "name": "clipforge_audio_clip_candidates", "strict": True, "schema": CLIP_CANDIDATE_SCHEMA}},
        "max_output_tokens": 2200,
    }
    request = Request("https://api.openai.com/v1/responses", data=json.dumps(body).encode("utf-8"),
        headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"}, method="POST")
    try:
        with urlopen(request, timeout=150) as response:
            payload = json.loads(response.read().decode("utf-8"))
        batch = ClipCandidateBatch.model_validate_json(_find_output_text(payload))
    except MediaAnalysisError:
        raise
    except HTTPError as exc:
        if exc.code == 401:
            raise MediaAnalysisError("OpenAI rejected the API key. Check OPENAI_API_KEY in backend/.env.") from exc
        if exc.code == 429:
            raise MediaAnalysisError("OpenAI usage quota or rate limit reached. Check your account and retry.") from exc
        raise MediaAnalysisError(f"OpenAI clip analysis failed with HTTP {exc.code}.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise MediaAnalysisError("Could not reach OpenAI for clip analysis. Check the network and retry.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
        raise MediaAnalysisError("OpenAI returned clip candidates that did not match the expected schema.") from exc

    segment_text = _normalize(" ".join(segment.text for segment in segments))
    accepted = []
    for candidate in batch.candidates:
        start, end = candidate.start_seconds, candidate.end_seconds
        if end <= start or end - start < 5 or end - start > 45:
            continue
        if start < segments[0].start - 2 or end > segments[-1].end + 3:
            continue
        if _normalize(candidate.transcript) not in segment_text:
            continue
        accepted.append(candidate)
    return accepted


def _normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.casefold()))


def _extract_visual_frames(path: Path, duration_seconds: float, output_directory: Path) -> list[tuple[float, Path]]:
    interval = max(1.0, duration_seconds / MAX_VISUAL_FRAMES)
    pattern = output_directory / "frame-%03d.jpg"
    command = [ffmpeg_executable(), "-hide_banner", "-loglevel", "error", "-skip_frame", "nokey", "-i", str(path),
        "-vf", f"fps=1/{interval:.4f},scale=384:-2", "-frames:v", str(MAX_VISUAL_FRAMES), "-q:v", "7", str(pattern)]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=max(600, int(duration_seconds * 3) + 300))
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MediaAnalysisError("Could not sample frames from this video.") from exc
    files = sorted(output_directory.glob("frame-*.jpg"))
    if result.returncode != 0 or not files:
        raise MediaAnalysisError("This video does not contain readable video frames.")
    return [(index * interval, frame) for index, frame in enumerate(files)]


def _analyze_frame_set(frames: list[tuple[float, Path]], duration_seconds: float, focus: str = "") -> list[VisualMoment]:
    if not settings.openai_api_key:
        raise MediaAnalysisError("OpenAI vision analysis is not configured.")
    content = []
    for timestamp, frame in frames:
        content.append({"type": "input_text", "text": f"Frame sampled at approximately {timestamp:.1f} seconds:"})
        image_data = base64.b64encode(frame.read_bytes()).decode("ascii")
        content.append({"type": "input_image", "image_url": f"data:image/jpeg;base64,{image_data}", "detail": "low"})
    body = {
        "model": settings.openai_vision_model,
        "instructions": ("Review these timestamped sample frames from a user-authorized personal video. Identify up to 8 visually "
            "clear moments that match the project's creative direction. " + ("Project direction: " + focus + ". " if focus else "") +
            "For travel footage, prioritize visually striking landscapes, changing locations, candid activity, and moments with strong natural atmosphere. "
            "Only describe visible evidence. Do not identify people or infer identity, protected traits, or private facts. "
            "Use a 5-45 second window centered near observed frame timestamps and within video duration. Return no weak guesses."),
        "input": [{"role": "user", "content": content}],
        "text": {"format": {"type": "json_schema", "name": "clipforge_visual_moments", "strict": True, "schema": VISUAL_MOMENT_SCHEMA}},
        "max_output_tokens": 3000,
    }
    request = Request("https://api.openai.com/v1/responses", data=json.dumps(body).encode("utf-8"),
        headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"}, method="POST")
    try:
        with urlopen(request, timeout=180) as response:
            payload = json.loads(response.read().decode("utf-8"))
        batch = VisualMomentBatch.model_validate_json(_find_output_text(payload))
    except MediaAnalysisError:
        raise
    except HTTPError as exc:
        raise MediaAnalysisError(f"OpenAI visual analysis failed with HTTP {exc.code}.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise MediaAnalysisError("Could not reach OpenAI for visual analysis.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
        raise MediaAnalysisError("OpenAI returned visual moments that did not match the expected schema.") from exc
    result = []
    for moment in batch.moments:
        start = max(0, min(moment.start_seconds, duration_seconds - 0.1))
        end = max(start + 0.1, min(moment.end_seconds, duration_seconds))
        if 5 <= end - start <= 45:
            result.append(moment.model_copy(update={"start_seconds": start, "end_seconds": end}))
    return result


async def analyze_video_visuals(path: Path, duration_seconds: float, focus: str = "") -> list[VisualMoment]:
    with tempfile.TemporaryDirectory(prefix="clipforge-frames-") as temp_dir:
        frame_directory = Path(temp_dir)
        frames = await asyncio.to_thread(_extract_visual_frames, path, duration_seconds, frame_directory)
        return await asyncio.to_thread(_analyze_frame_set, frames, duration_seconds, focus)


def _overlap_ratio(first: ClipCandidate, second: ClipCandidate) -> float:
    overlap = max(0.0, min(first.end_seconds, second.end_seconds) - max(first.start_seconds, second.start_seconds))
    shorter = min(first.end_seconds - first.start_seconds, second.end_seconds - second.start_seconds)
    return overlap / shorter if shorter > 0 else 0.0


async def analyze_video(path: Path, duration_seconds: float) -> tuple[list[TranscriptSegment], list[ClipCandidate]]:
    if not settings.openai_api_key:
        raise MediaAnalysisError("OpenAI is not configured. Add OPENAI_API_KEY to backend/.env and restart ClipForge.")
    transcript_segments: list[TranscriptSegment] = []
    candidates: list[ClipCandidate] = []
    with tempfile.TemporaryDirectory(prefix="clipforge-audio-") as temp_dir:
        temp_path = Path(temp_dir)
        for offset in range(0, max(1, int(duration_seconds)), TRANSCRIPTION_CHUNK_SECONDS):
            remaining = duration_seconds - offset
            if remaining <= 0:
                break
            audio_path = temp_path / f"audio-{offset}.mp3"
            chunk_duration = min(TRANSCRIPTION_CHUNK_SECONDS, remaining)
            await asyncio.to_thread(_extract_audio, path, offset, chunk_duration, audio_path)
            chunk_segments = await asyncio.to_thread(_multipart_transcription, audio_path)
            timed_segments = [TranscriptSegment(start=segment.start + offset, end=segment.end + offset, text=segment.text) for segment in chunk_segments]
            transcript_segments.extend(timed_segments)
            audio_path.unlink(missing_ok=True)
        # One compact curation call per source, instead of one Responses call for every audio chunk.
        candidates = await asyncio.to_thread(_score_transcript_chunk, transcript_segments)
    candidates.sort(key=lambda item: item.score, reverse=True)
    unique: list[ClipCandidate] = []
    for candidate in candidates:
        if all(_overlap_ratio(candidate, item) < 0.65 for item in unique):
            unique.append(candidate)
    return sorted(transcript_segments, key=lambda item: item.start), sorted(unique, key=lambda item: item.start_seconds)
