import shutil
import asyncio
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from app.models.render import RenderPlan
from app.services.media_analysis import ffmpeg_executable


class FFmpegRenderAdapter:
    """Renderer boundary. Rights preflight must pass before a plan reaches this adapter."""

    def __init__(self, executable: Optional[str] = None) -> None:
        configured = executable or ffmpeg_executable()
        self.executable = shutil.which(configured) or (configured if Path(configured).is_file() else None)

    @property
    def available(self) -> bool:
        return bool(self.executable)

    async def render(self, plan: RenderPlan) -> Path:
        if not self.available:
            raise RuntimeError("FFmpeg is not configured")
        if not plan.segments:
            raise ValueError("Add at least one cleared video clip to the story before rendering.")
        plan.output_path.parent.mkdir(parents=True, exist_ok=True)
        command = [self.executable, "-hide_banner", "-loglevel", "error", "-y"]
        for segment in plan.segments:
            command += ["-ss", f"{segment.start_seconds:.3f}", "-to", f"{segment.end_seconds:.3f}", "-i", str(segment.source_path)]
        if plan.subtitle_path and plan.subtitle_path.is_file():
            command += ["-i", str(plan.subtitle_path)]
        filters = []
        for index in range(len(plan.segments)):
            filters.append(f"[{index}:v:0]scale={plan.width}:{plan.height}:force_original_aspect_ratio=increase,crop={plan.width}:{plan.height},fps={plan.frame_rate},setsar=1,setpts=PTS-STARTPTS[v{index}]")
            filters.append(f"[{index}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS, loudnorm[a{index}]")
        joined = "".join(f"[v{i}][a{i}]" for i in range(len(plan.segments)))
        filters.append(f"{joined}concat=n={len(plan.segments)}:v=1:a=1[outv][outa]")
        command += ["-filter_complex", ";".join(filters), "-map", "[outv]", "-map", "[outa]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-c:a", "aac", "-b:a", "128k"]
        if plan.subtitle_path and plan.subtitle_path.is_file():
            command += ["-map", f"{len(plan.segments)}:s:0", "-c:s", "mov_text"]
        command += ["-movflags", "+faststart", str(plan.output_path)]
        try:
            result = await asyncio.to_thread(subprocess.run, command, capture_output=True, text=True, timeout=60 * 60)
        except (OSError, subprocess.TimeoutExpired) as exc:
            plan.output_path.unlink(missing_ok=True)
            raise RuntimeError("FFmpeg render could not complete. Check the local video files and available disk space.") from exc
        if result.returncode != 0 or not plan.output_path.is_file():
            plan.output_path.unlink(missing_ok=True)
            detail = (result.stderr or "").strip()[-700:]
            raise RuntimeError("FFmpeg could not render this sequence. " + (detail or "Check that each clip has a readable audio and video stream."))
        return plan.output_path


ffmpeg_renderer = FFmpegRenderAdapter()
