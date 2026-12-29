import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "../ui/Button";
import { cn } from "../../utils/cn";

/**
 * Listening audio player — Stage 5.
 *
 * Practice mode: pause/resume, replay, optional playback speed.
 * Exam-simulation mode: controlled playback with a configurable replay
 * budget (the test config snapshot decides; the client can never raise it —
 * the config came from the server with the attempt).
 *
 * Playback states are honest: loading / error / unsupported are distinct
 * and the play button never pretends audio is playing when it is not.
 */

export interface AudioPlayerProps {
  src: string | null;
  mode: "practice" | "exam";
  replayLimit: number | null;
  speedAllowed: boolean;
  onReplayLimitReached?: () => void;
  className?: string;
}

type PlayerStatus = "idle" | "loading" | "ready" | "error";

export function AudioPlayer({
  src,
  mode,
  replayLimit,
  speedAllowed,
  onReplayLimitReached,
  className,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [replaysUsed, setReplaysUsed] = useState(0);
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const startedOnce = useRef(false);

  // Reset when the source changes (part navigation).
  useEffect(() => {
    setStatus(src ? "loading" : "idle");
    setPlaying(false);
    setProgress(0);
    setDuration(null);
    setMessage(null);
    startedOnce.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [src]);

  const replayLimitReached =
    replayLimit !== null && replaysUsed >= replayLimit && startedOnce.current;

  async function handlePlay() {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (startedOnce.current && replayLimitReached) {
      setMessage(
        mode === "exam"
          ? "The replay limit for this examination has been reached."
          : "The replay limit for this practice session has been reached.",
      );
      onReplayLimitReached?.();
      return;
    }
    try {
      setMessage(null);
      await audio.play();
      setPlaying(true);
      if (startedOnce.current) {
        setReplaysUsed((n) => n + 1);
      }
      startedOnce.current = true;
    } catch {
      // Autoplay restrictions / interrupted playback surface honestly.
      setPlaying(false);
      setMessage("Playback could not start. Tap play again or check your connection.");
    }
  }

  function handlePause() {
    setPlaying(false);
    audioRef.current?.pause();
  }

  function handleTimeUpdate() {
    const audio = audioRef.current;
    if (audio && audio.duration > 0) {
      setProgress(Math.min((audio.currentTime / audio.duration) * 100, 100));
    }
  }

  function handleRate(next: number) {
    setRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }

  const canReplay = !replayLimitReached && startedOnce.current;
  const showSpeed = speedAllowed && mode === "practice";

  return (
    <section
      aria-label="Listening audio"
      className={cn(
        "rounded-lg border border-border bg-panel-secondary p-4",
        className,
      )}
    >
      <audio
        ref={audioRef}
        src={src ?? undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) ? d : null);
          setStatus("ready");
        }}
        onCanPlay={() => setStatus((s) => (s === "loading" ? "ready" : s))}
        onError={() => {
          setStatus("error");
          setPlaying(false);
          setMessage(
            "This audio file could not be loaded. It may be an unsupported format or a network problem.",
          );
        }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={playing ? "secondary" : "primary"}
          onClick={playing ? handlePause : handlePlay}
          disabled={!src || status === "error" || (playing ? false : replayLimitReached && startedOnce.current)}
          aria-label={playing ? "Pause audio" : "Play audio"}
        >
          {status === "loading" && !playing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : playing ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {playing ? "Pause" : startedOnce.current ? "Replay" : "Play"}
        </Button>
        {status === "loading" && !playing ? (
          <span className="text-xs text-text-secondary" role="status">
            Loading audio…
          </span>
        ) : null}

        {canReplay ? (
          <Button
            type="button"
            variant="ghost"
            onClick={handlePlay}
            disabled={!src || replayLimitReached}
            aria-label="Replay from the beginning"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Replay ({Math.max((replayLimit ?? 0) - replaysUsed, 0)} left)
          </Button>
        ) : null}
        {startedOnce.current && !canReplay && replayLimit != null ? (
          <span className="text-xs text-text-secondary" role="status">
            Replay limit reached ({replayLimit})
          </span>
        ) : null}

        {showSpeed ? (
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            Speed
            <select
              value={rate}
              onChange={(e) => handleRate(Number(e.target.value))}
              className="rounded-md border border-border bg-panel px-2 py-1 text-xs text-text-primary"
              aria-label="Playback speed"
            >
              <option value={0.75}>0.75×</option>
              <option value={1}>1×</option>
              <option value={1.25}>1.25×</option>
            </select>
          </label>
        ) : null}

        <span className="ml-auto text-xs text-text-secondary" aria-live="off">
          {duration ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}` : "—"}
        </span>
      </div>

      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-panel"
        role="progressbar"
        aria-label="Audio progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200"
          style={{ width: `${progress}%` }}
        />
      </div>

      {message ? (
        <p className="mt-3 flex items-start gap-2 text-xs text-warning" role="status">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
          {message}
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-3 text-xs text-error" role="alert">
          The audio stream is unavailable right now. Use the audio status in the
          header to retry after the connection recovers.
        </p>
      ) : null}
    </section>
  );
}
