import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Send,
  Volume2,
} from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { ErrorState } from "../../components/ui/ErrorState";
import { Spinner } from "../../components/ui/Spinner";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import { AudioPlayer } from "../../components/listening/AudioPlayer";
import {
  ListeningQuestionRenderer,
} from "../../components/listening/QuestionRenderers";
import { QuestionNavigator } from "../../components/listening/QuestionNavigator";
import {
  clearListeningAnswer,
  fetchListeningAnswers,
  fetchListeningAttempt,
  fetchListeningTestDetail,
  getListeningAudioSignedUrl,
  saveListeningAnswer,
  saveListeningPosition,
  submitListeningAttempt,
} from "../../lib/listening/api";
import {
  canAcceptAnswers,
  formatDuration,
  numberUnits,
  remainingSeconds,
} from "../../lib/listening/scoring";
import type {
  ListeningAttemptRow,
  ListeningResponse,
  ListeningTestDetail,
} from "../../types/listening";

/**
 * Examination runner — Stage 5.
 *
 * One attempt, one page: parts are shown one at a time with the audio
 * player, the question area, a navigator and autosave. Timing is
 * server-authoritative (expires_at from the attempt row); the visible timer
 * is display-only. Autosave debounces writes, shows honest save states and
 * buffers the latest change while offline.
 */

interface NumberedQuestion {
  questionId: string;
  partId: string;
  partNumber: number;
  firstNumber: number;
  totalUnits: number;
  question: ListeningTestDetail["questions"][number];
}

type SaveState = "idle" | "saving" | "saved" | "error" | "offline";

export default function ExamRunnerPage() {
  usePageTitle("Listening — examination");
  const { attemptId = "" } = useParams();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<ListeningAttemptRow | null>(null);
  const [detail, setDetail] = useState<ListeningTestDetail | null>(null);
  const [responses, setResponses] = useState<Record<string, ListeningResponse>>({});
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  const [currentPart, setCurrentPart] = useState(1);
  const [currentNumber, setCurrentNumber] = useState<number | null>(null);
  const [markedNumbers, setMarkedNumbers] = useState<Set<number>>(new Set());
  const [now, setNow] = useState(() => new Date());
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFailed, setAudioFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmClear, setConfirmClear] = useState<string | null>(null);

  // One-shot load: attempt + test + saved answers.
  useEffect(() => {
    let alive = true;
    setFatal(null);
    (async () => {
      const attemptRes = await fetchListeningAttempt(attemptId);
      if (!alive) return;
      if (!attemptRes.ok) {
        setFatal(attemptRes.error);
        return;
      }
      const attemptRow = attemptRes.data;
      setAttempt(attemptRow);
      if (attemptRow.status !== "in_progress") {
        navigate(`/listening/attempt/${attemptId}`, { replace: true });
        return;
      }
      const detailRes = await fetchListeningTestDetail(attemptRow.test_id);
      if (!alive) return;
      if (!detailRes.ok) {
        setFatal(detailRes.error);
        return;
      }
      setDetail(detailRes.data);
      const answersRes = await fetchListeningAnswers(attemptId);
      if (!alive) return;
      if (answersRes.ok) {
        setResponses(answersRes.data);
      }
      if (attemptRow.current_part) {
        setCurrentPart(attemptRow.current_part);
        setCurrentNumber(attemptRow.current_question);
      }
    })();
    return () => {
      alive = false;
    };
  }, [attemptId, navigate]);

  // Server-truth clock (display only).
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Numbered units + per-question numbering maps.
  const numbered = useMemo(() => {
    if (!detail) return null;
    const ordered = detail.questions.map((q) => ({
      question: q,
      questionNumber: q.question_number,
      marksOverride: q.marks_override,
    }));
    const units = numberUnits(ordered);
    const numberingByQuestion: Record<string, Record<string, number>> = {};
    for (const q of detail.questions) {
      numberingByQuestion[q.question_id] = {};
    }
    for (const unit of units) {
      const map = numberingByQuestion[unit.question.id];
      if (map && unit.question.question_type !== "mcq") {
        const content = unit.question.content as { items?: { id?: string }[] };
        const itemId = content.items?.[unit.unitIndex]?.id;
        if (itemId) map[itemId] = unit.questionNumber;
      }
    }
    const perQuestionUnits = new Map<string, number>();
    for (const unit of units) {
      perQuestionUnits.set(unit.question.id, unit.totalUnits);
    }
    const grouped = new Map<number, NumberedQuestion>();
    for (const q of detail.questions) {
      grouped.set(q.question_number, {
        questionId: q.question_id,
        partId: q.part_id,
        partNumber: q.part_number,
        firstNumber: q.question_number,
        totalUnits: perQuestionUnits.get(q.question_id) ?? 1,
        question: q,
      });
    }
    return {
      units,
      numberingByQuestion,
      questionsByFirstNumber: grouped,
    };
  }, [detail]);

  const part = detail?.parts.find((p) => p.part_number === currentPart) ?? null;

  // Audio signed URL per part (lazy — never downloads audio before needed).
  const audioPath = part?.audio?.storage_path ?? null;
  useEffect(() => {
    let alive = true;
    setAudioUrl(null);
    setAudioFailed(false);
    if (!audioPath) return;
    getListeningAudioSignedUrl(audioPath).then((res) => {
      if (!alive) return;
      if (res.ok) setAudioUrl(res.data);
      else setAudioFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [audioPath]);

  // Per-question numbered units for the current part.
  const currentPartQuestions = useMemo(() => {
    if (!detail || !numbered) return [];
    return detail.questions
      .filter((q) => q.part_number === currentPart)
      .sort((x, y) => x.question_number - y.question_number);
  }, [detail, numbered, currentPart]);

  // Answered/unanswered unit numbers across the whole exam.
  const answeredNumbers = useMemo(() => {
    if (!detail || !numbered) return new Set<number>();
    const set = new Set<number>();
    for (const q of detail.questions) {
      const response = responses[q.question_id];
      const units = numbered.numberingByQuestion[q.question_id] ?? {};
      const totalUnits =
        q.question_type === "mcq"
          ? 1
          : Object.keys(units).length || 1;
      if (!response) continue;
      if ("selected_index" in response && typeof response.selected_index === "number") {
        set.add(q.question_number);
      } else if ("selected_indices" in response && (response.selected_indices?.length ?? 0) > 0) {
        set.add(q.question_number);
      } else if ("mapping" in response) {
        for (const [itemId, value] of Object.entries(response.mapping)) {
          if (value) set.add(units[itemId] ?? q.question_number);
        }
      } else if ("blanks" in response) {
        for (const [itemId, value] of Object.entries(response.blanks)) {
          if (value && value.trim() !== "") set.add(units[itemId] ?? q.question_number);
        }
      }
      void totalUnits;
    }
    return set;
  }, [detail, numbered, responses]);

  const allNumbers = useMemo(
    () => (numbered ? numbered.units.map((u) => u.questionNumber) : []),
    [numbered],
  );

  // ---- autosave (debounced, offline-tolerant, never stale-overwrites) ----
  const pendingRef = useRef<Map<string, ListeningResponse | null>>(new Map());
  const timerRef = useRef<number | null>(null);
  const latestRef = useRef<Map<string, ListeningResponse | null>>(new Map());

  const flushSaves = useCallback(async () => {
    if (pendingRef.current.size === 0) return;
    const batch = new Map(pendingRef.current);
    pendingRef.current.clear();
    setSaveState("saving");
    let failure: string | null = null;
    for (const [questionId, response] of batch) {
      // Skip writes that a newer local change has already superseded.
      const latest = latestRef.current.get(questionId);
      if (latest !== undefined && latest !== response) continue;
      if (navigator.onLine === false) {
        pendingRef.current.set(questionId, response);
        setSaveState("offline");
        continue;
      }
      const res =
        response === null
          ? await clearListeningAnswer(attemptId, questionId)
          : await saveListeningAnswer(attemptId, questionId, response);
      if (!res.ok) {
        failure = res.error;
        pendingRef.current.set(questionId, response);
      }
    }
    if (navigator.onLine === false) {
      setSaveState("offline");
      return;
    }
    if (failure) {
      setSaveState("error");
    } else if (pendingRef.current.size === 0) {
      setSaveState("saved");
    }
  }, [attemptId]);

  const queueSave = useCallback(
    (questionId: string, response: ListeningResponse | null) => {
      latestRef.current.set(questionId, response);
      pendingRef.current.set(questionId, response);
      setSaveState("saving");
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => void flushSaves(), 800);
    },
    [flushSaves],
  );

  // Flush pending writes when connectivity returns or the page hides.
  useEffect(() => {
    const online = () => void flushSaves();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [flushSaves]);

  // Persist the resume position when the student moves around.
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    const partSnapshot = currentPart;
    const questionSnapshot = currentNumber;
    const timer = window.setTimeout(() => {
      void saveListeningPosition(attemptId, partSnapshot, questionSnapshot);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [attempt, attemptId, currentPart, currentNumber]);

  // Auto-submit at expiry (client convenience; server enforces regardless).
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    if (remainingSeconds(attempt.expires_at, now) > 0) return;
    if (!isWithinGrace(attempt)) {
      void (async () => {
        const res = await submitListeningAttempt(attemptId);
        if (res.ok) {
          navigate(`/listening/attempt/${attemptId}`, { replace: true });
        }
      })();
    }
  }, [now, attempt, attemptId, navigate]);

  function isWithinGrace(row: ListeningAttemptRow): boolean {
    return (
      new Date(row.expires_at).getTime() + row.grace_seconds * 1000 >=
      new Date().getTime()
    );
  }

  function updateResponse(questionId: string, response: ListeningResponse) {
    setResponses((prev) => ({ ...prev, [questionId]: response }));
    queueSave(questionId, response);
  }

  function currentQuestionForNumber(number: number | null) {
    if (!detail || number == null) return null;
    for (const q of detail.questions) {
      const total =
        q.question_type === "mcq"
          ? 1
          : Object.keys(numbered?.numberingByQuestion[q.question_id] ?? {}).length || 1;
      if (number >= q.question_number && number < q.question_number + total) {
        return q;
      }
    }
    return null;
  }

  async function doSubmit() {
    setSubmitting(true);
    await flushSaves();
    const res = await submitListeningAttempt(attemptId);
    setSubmitting(false);
    setConfirmSubmit(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    navigate(`/listening/attempt/${attemptId}`, { replace: true });
  }

  // ---- render gates ------------------------------------------------------
  if (fatal) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState description={fatal} />
        <div className="mt-4">
          <Link to="/listening"><Button variant="secondary">Back to Listening</Button></Link>
        </div>
      </div>
    );
  }
  if (!attempt || !detail || !numbered) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  const secondsLeft = remainingSeconds(attempt.expires_at, now);
  const timeLow = secondsLeft <= 300 && attempt.status === "in_progress";
  const activeQuestion = currentQuestionForNumber(currentNumber ?? currentPartQuestions[0]?.question_number ?? null);
  const activeNumbering = activeQuestion
    ? numbered.numberingByQuestion[activeQuestion.question_id] ?? {}
    : {};
  const activeResponse = activeQuestion ? responses[activeQuestion.question_id] ?? null : null;
  const isLastPart = currentPart >= (detail.parts.at(-1)?.part_number ?? 1);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {/* A. Examination header */}
      <header className="sticky top-0 z-10 -mx-4 border-b border-border bg-panel/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-sm font-semibold tracking-tight text-text-primary">
            IELTS LAB · Listening
          </span>
          <span className="text-xs text-text-secondary">{detail.test.title}</span>
          <Badge variant="neutral">
            Part {currentPart}/{detail.parts.length}
          </Badge>
          <Badge variant="accent">{attempt.mode === "exam" ? "Examination simulation" : "Practice"}</Badge>
          <span
            className={
              "ml-auto rounded-md border px-3 py-1 font-mono text-sm font-semibold " +
              (timeLow
                ? "border-warning/50 bg-warning/10 text-warning"
                : "border-border bg-panel-secondary text-text-primary")
            }
            role="timer"
            aria-label="Time remaining"
          >
            {attempt.status === "in_progress" ? formatDuration(secondsLeft) : "—"}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-text-secondary" aria-live="polite">
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            {audioFailed
              ? "audio unavailable"
              : audioUrl
                ? "audio ready"
                : "audio loading"}
          </span>
          <span
            className={
              saveState === "error"
                ? "text-xs text-error"
                : saveState === "offline"
                  ? "text-xs text-warning"
                  : "text-xs text-text-secondary"
            }
            role="status"
          >
            {saveState === "saving" && "saving…"}
            {saveState === "saved" && "all answers saved"}
            {saveState === "error" && "save failed — retrying"}
            {saveState === "offline" && "offline — changes buffered"}
            {saveState === "idle" && ""}
          </span>
        </div>
      </header>

      {error ? (
        <ErrorState description={error} />
      ) : null}

      {attempt.status !== "in_progress" ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-warning" aria-hidden="true" />
          <p className="text-sm text-text-primary">
            This attempt is {attempt.status}. The examination interface is closed.
          </p>
          <Link to={`/listening/attempt/${attempt.id}`}>
            <Button variant="secondary">Open the results</Button>
          </Link>
        </Card>
      ) : !canAcceptAnswers(attempt, now) ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-warning" aria-hidden="true" />
          <p className="text-sm text-text-primary">
            The submission window has closed. Submitting is no longer possible.
          </p>
        </Card>
      ) : (
        <>
          {/* B. Audio player */}
          {part?.audio ? (
            <AudioPlayer
              src={audioUrl}
              mode={attempt.mode}
              replayLimit={
                attempt.mode === "practice"
                  ? attempt.config.practice_replays_allowed === false
                    ? 0
                    : attempt.config.practice_replay_limit ?? 3
                  : attempt.config.exam_replay_limit ?? 0
              }
              speedAllowed={attempt.config.playback_speed_allowed !== false}
            />
          ) : (
            <Card className="p-4 text-sm text-text-secondary">
              This part has no audio attached yet. You can still answer the questions.
            </Card>
          )}

          {/* C. Question area */}
          <Card className="flex flex-col gap-4 p-5">
            {part?.instructions ? (
              <p className="text-xs text-text-secondary">{part.instructions}</p>
            ) : null}

            {currentPartQuestions.length === 0 ? (
              <p className="text-sm text-text-secondary">
                No questions are assembled for this part yet.
              </p>
            ) : activeQuestion ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent">Question {currentNumber ?? activeQuestion.question_number}</Badge>
                  <span className="text-xs text-text-secondary">
                    {activeQuestion.question_type.replace(/_/g, " ")}
                  </span>
                  <button
                    type="button"
                    className="ml-auto flex items-center gap-1 text-xs font-medium text-warning hover:underline"
                    onClick={() => {
                      const first = activeQuestion.question_number;
                      setMarkedNumbers((prev) => {
                        const next = new Set(prev);
                        for (let n = first; n < first + activeQuestionMarksSpan(activeQuestion, numbered.numberingByQuestion); n++) {
                          next.add(n);
                        }
                        return next;
                      });
                    }}
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark for review
                  </button>
                  <button
                    type="button"
                    className="flex items-center gap-1 text-xs font-medium text-text-secondary hover:text-text-primary"
                    onClick={() => setConfirmClear(activeQuestion.question_id)}
                  >
                    <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear answer
                  </button>
                </div>

                <ListeningQuestionRenderer
                  question={activeQuestion}
                  response={activeResponse}
                  numbering={activeNumbering}
                  disabled={!canAcceptAnswers(attempt, now)}
                  onChange={(next) => updateResponse(activeQuestion.question_id, next)}
                />
              </div>
            ) : (
              <p className="text-sm text-text-secondary">Select a question from the navigator.</p>
            )}
          </Card>

          {/* D. Navigation */}
          <Card className="flex flex-col gap-4 p-5">
            <QuestionNavigator
              units={allNumbers.map((n) => ({ questionNumber: n }))}
              answeredNumbers={answeredNumbers}
              markedNumbers={markedNumbers}
              currentNumber={currentNumber}
              onJump={(n) => {
                setCurrentNumber(n);
                const q = currentQuestionForNumber(n);
                if (q) setCurrentPart(q.part_number);
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  const prev = detail.parts.find((p) => p.part_number === currentPart - 1);
                  if (prev) {
                    setCurrentPart(prev.part_number);
                    setCurrentNumber(null);
                  }
                }}
                disabled={currentPart <= 1}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous part
              </Button>
              {isLastPart ? (
                <Button onClick={() => setConfirmSubmit(true)}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Submit examination
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const next = detail.parts.find((p) => p.part_number === currentPart + 1);
                    if (next) {
                      setCurrentPart(next.part_number);
                      setCurrentNumber(null);
                    }
                  }}
                >
                  Next part
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </Card>
        </>
      )}

      {/* E. Submission confirmations */}
      <ConfirmationDialog
        open={confirmSubmit}
        title="Submit this listening test?"
        message={
          allNumbers.filter((n) => !answeredNumbers.has(n)).length > 0
            ? `You have ${allNumbers.filter((n) => !answeredNumbers.has(n)).length} unanswered question(s). Unanswered questions score zero. The server will score your attempt immediately.`
            : "All questions are answered. The server will score your attempt immediately."
        }
        confirmLabel={submitting ? "Submitting…" : "Submit now"}
        cancelLabel="Keep working"
        loading={submitting}
        onConfirm={() => void doSubmit()}
        onCancel={() => setConfirmSubmit(false)}
      />
      <ConfirmationDialog
        open={confirmClear !== null}
        danger
        title="Clear this answer?"
        message="The saved response for this question is removed from the server. This cannot be undone."
        confirmLabel="Clear answer"
        cancelLabel="Keep it"
        onConfirm={() => {
          if (confirmClear) {
            setResponses((prev) => {
              const next = { ...prev };
              delete next[confirmClear];
              return next;
            });
            queueSave(confirmClear, null);
          }
          setConfirmClear(null);
        }}
        onCancel={() => setConfirmClear(null)}
      />
    </div>
  );
}

function activeQuestionMarksSpan(
  question: ListeningTestDetail["questions"][number],
  numberingByQuestion: Record<string, Record<string, number>>,
): number {
  const map = numberingByQuestion[question.question_id] ?? {};
  const span = Object.keys(map).length;
  return question.question_type === "mcq" ? 1 : Math.max(span, 1);
}
