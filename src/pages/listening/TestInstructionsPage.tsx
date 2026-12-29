import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Clock, FileText, GraduationCap, Play } from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { ErrorState } from "../../components/ui/ErrorState";
import { Spinner } from "../../components/ui/Spinner";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import {
  fetchListeningTestDetail,
  startListeningAttempt,
} from "../../lib/listening/api";
import { unitCount } from "../../lib/listening/scoring";
import { formatDuration } from "../../lib/listening/scoring";
import type {
  ListeningMode,
  ListeningTestDetail,
} from "../../types/listening";

/**
 * Test instructions screen — Stage 5.
 *
 * Shows the real test structure (parts, audio, question numbering) before
 * the student commits, then starts a practice session or a simulated
 * examination. The attempt is created server-side; the client cannot
 * influence timing.
 */
export default function TestInstructionsPage() {
  usePageTitle("Listening — test instructions");
  const { testId = "" } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ListeningTestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<ListeningMode | null>(null);
  const [confirmMode, setConfirmMode] = useState<ListeningMode | null>(null);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    fetchListeningTestDetail(testId).then((res) => {
      if (!alive) return;
      if (res.ok) setDetail(res.data);
      else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [testId]);

  async function begin(mode: ListeningMode) {
    setStarting(mode);
    const res = await startListeningAttempt(testId, mode);
    setStarting(null);
    if (!res.ok) {
      setError(res.error);
      setConfirmMode(null);
      return;
    }
    navigate(`/listening/attempt/${res.data.id}/run`);
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState description={error} />
        <div className="mt-4">
          <Link to="/listening"><Button variant="secondary">Back to Listening</Button></Link>
        </div>
      </div>
    );
  }
  if (!detail) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  const { test, parts, questions } = detail;
  const totalUnits = questions.reduce(
    (sum, q) => sum + unitCount(q.question_type, q.content),
    0,
  );
  const reviewPolicy = test.config.review_policy ?? "after_submission";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link to="/listening" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Listening
      </Link>

      <PageHeaderBlock test={test} />

      <Card className="p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
          Examination instructions
        </h2>
        <ul className="mt-3 flex flex-col gap-2 text-sm text-text-secondary">
          <li>
            This test has {parts.length} part{parts.length === 1 ? "" : "s"} and{" "}
            <strong className="text-text-primary">{totalUnits}</strong> numbered questions.
          </li>
          <li>
            Duration: <strong className="text-text-primary">{formatDuration(test.default_duration_seconds)}</strong>.
            The timer is kept by the server — refreshing the page never resets it.
          </li>
          <li>
            Answers save automatically as you type. You can mark questions for
            review and revisit them at any point before submitting.
          </li>
          <li>
            In examination simulation mode audio replay follows the test
            configuration
            {test.config.exam_replay_limit != null
              ? ` (up to ${test.config.exam_replay_limit} replays per part)`
              : " (typically no replay)"}.
          </li>
          <li>
            Answer review{" "}
            {reviewPolicy === "admin_only"
              ? "is available to the owner/admin after submission."
              : "becomes available right after you submit."}
          </li>
        </ul>
      </Card>

      <section aria-labelledby="parts-heading" className="flex flex-col gap-3">
        <h2 id="parts-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-secondary">
          <FileText className="h-4 w-4" aria-hidden="true" />
          Test structure
        </h2>
        <ol className="flex flex-col gap-2">
          {parts.map((part) => {
            const partQuestions = questions.filter((q) => q.part_id === part.id);
            const first = partQuestions[0]?.question_number;
            const lastNumber = partQuestions.reduce((acc, q) => {
              const units = unitCount(q.question_type, q.content);
              return Math.max(acc, q.question_number + units - 1);
            }, 0);
            return (
              <li key={part.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-text-primary">
                      Part {part.part_number}: {part.title}
                    </h3>
                    <Badge variant={part.audio ? "success" : "warning"}>
                      {part.audio ? "audio attached" : "no audio yet"}
                    </Badge>
                  </div>
                  {part.instructions ? (
                    <p className="mt-1 text-xs text-text-secondary">{part.instructions}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-text-secondary">
                    {partQuestions.length} question{partQuestions.length === 1 ? "" : "s"}
                    {first != null && lastNumber > 0
                      ? ` — Questions ${first}–${lastNumber}`
                      : " — no questions assembled yet"}
                    {part.audio?.duration_seconds != null
                      ? ` · audio ${Math.round(part.audio.duration_seconds)}s`
                      : ""}
                  </p>
                </Card>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row">
        <Button
          onClick={() => setConfirmMode("practice")}
          disabled={starting !== null}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Start practice session
        </Button>
        <Button
          variant="secondary"
          onClick={() => setConfirmMode("exam")}
          disabled={starting !== null}
        >
          <GraduationCap className="h-4 w-4" aria-hidden="true" />
          Start simulated examination
        </Button>
      </div>

      <ConfirmationDialog
        open={confirmMode !== null}
        title={confirmMode === "exam" ? "Start simulated examination?" : "Start practice session?"}
        message={
          confirmMode === "exam"
            ? `The server starts a ${formatDuration(test.default_duration_seconds)} timer immediately. Audio replay follows the examination rules. You can mark questions for review and submit when ready.`
            : `A ${formatDuration(test.default_duration_seconds)} window starts now, but practice mode allows pausing playback and replaying audio per the test configuration.`
        }
        confirmLabel={starting === confirmMode ? "Starting…" : "Start now"}
        cancelLabel="Not yet"
        onConfirm={() => {
          if (confirmMode) void begin(confirmMode);
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

function PageHeaderBlock({ test }: { test: ListeningTestDetail["test"] }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">{test.title}</h1>
        <Badge variant="accent">
          {test.test_type === "academic" ? "Academic" : "General Training"}
        </Badge>
      </div>
      {test.description ? (
        <p className="text-sm text-text-secondary">{test.description}</p>
      ) : null}
      <p className="flex items-center gap-2 text-xs text-text-secondary">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {formatDuration(test.default_duration_seconds)} · server-timed
      </p>
    </div>
  );
}
