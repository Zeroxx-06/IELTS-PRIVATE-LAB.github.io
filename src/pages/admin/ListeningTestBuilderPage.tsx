import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ImageUp,
  ListChecks,
  Music4,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { ErrorState } from "../../components/ui/ErrorState";
import { Spinner } from "../../components/ui/Spinner";
import { useToast } from "../../components/ui/useToast";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import {
  addQuestionToPart,
  createListeningPart,
  deleteListeningPart,
  fetchListeningTestDetail,
  getListeningAudioSignedUrl,
  updateListeningPart,
  updateListeningTest,
  uploadListeningAudio,
  validateListeningTest,
} from "../../lib/listening/api";
import { listQuestions } from "../../lib/question-bank/api";
import { DEFAULT_TEST_CONFIG, MAX_PARTS } from "../../lib/listening/constants";
import { unitCount } from "../../lib/listening/scoring";
import type {
  ListeningAudioAssetRow,
  ListeningPartDetail,
  ListeningTestDetail,
  ValidationIssue,
} from "../../types/listening";
import type { QuestionRow } from "../../types/questionBank";

/**
 * Listening test builder — Stage 5 admin.
 *
 * Assembles EXISTING Stage 4 question-bank records into parts, attaches
 * private-bucket audio, configures playback/scoring/review settings, and
 * validates for publication. The publish gate lives in PostgreSQL
 * (listening_set_test_status) — this UI surfaces its real verdicts.
 */
export default function ListeningTestBuilderPage() {
  usePageTitle("Listening test builder");
  const { testId = "" } = useParams();
  const { showToast } = useToast();

  const [detail, setDetail] = useState<ListeningTestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // settings form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("1800");
  const [reviewPolicy, setReviewPolicy] = useState("after_submission");
  const [examReplays, setExamReplays] = useState("0");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [punctuationSensitive, setPunctuationSensitive] = useState(false);

  // part form
  const [newPartTitle, setNewPartTitle] = useState("");
  const [confirmPartDelete, setConfirmPartDelete] = useState<ListeningPartDetail | null>(null);

  // question picker
  const [pickerOpen, setPickerOpen] = useState<string | null>(null);
  const [bankQuestions, setBankQuestions] = useState<QuestionRow[] | null>(null);
  const [bankSearch, setBankSearch] = useState("");
  const [nextNumberByPart, setNextNumberByPart] = useState<Record<string, string>>({});

  // audio upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [imageInputFor, setImageInputFor] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const audioUrls = useRef<Map<string, string>>(new Map());

  const load = useCallback(async () => {
    setDetail(null);
    setError(null);
    const res = await fetchListeningTestDetail(testId);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDetail(res.data);
    setTitle(res.data.test.title);
    setDescription(res.data.test.description ?? "");
    setDuration(String(res.data.test.default_duration_seconds));
    setReviewPolicy(res.data.test.config.review_policy ?? "after_submission");
    setExamReplays(String(res.data.test.config.exam_replay_limit ?? 0));
    setCaseSensitive(res.data.test.config.case_sensitive === true);
    setPunctuationSensitive(res.data.test.config.punctuation_sensitive === true);
    // next free question number per part
    const next: Record<string, string> = {};
    for (const part of res.data.parts) {
      const qs = res.data.questions.filter((q) => q.part_id === part.id);
      const maxEnd = qs.reduce((acc, q) => {
        const units = unitCount(q.question_type, q.content);
        return Math.max(acc, q.question_number + units - 1);
      }, 0);
      next[part.id] = String(maxEnd + 1);
    }
    setNextNumberByPart(next);
  }, [testId]);

  useEffect(() => {
    void load();
  }, [load]);

  const usedQuestionIds = useMemo(
    () => new Set((detail?.questions ?? []).map((q) => q.question_id)),
    [detail],
  );

  async function openPicker(partId: string) {
    setPickerOpen(partId);
    if (bankQuestions === null) {
      const res = await listQuestions({ page: 1, module: "listening", status: "published" });
      if (res.ok) {
        setBankQuestions(res.data.items);
      } else {
        showToast({ kind: "error", title: "Question bank", description: res.error });
      }
    }
  }

  async function handleSaveSettings() {
    setSavingSettings(true);
    const res = await updateListeningTest(testId, {
      title: title.trim() === "" ? undefined : title.trim(),
      description: description.trim() === "" ? null : description.trim(),
      default_duration_seconds: Number(duration) || undefined,
      config: {
        ...DEFAULT_TEST_CONFIG,
        review_policy: reviewPolicy,
        exam_replay_limit: Number(examReplays) || 0,
        case_sensitive: caseSensitive,
        punctuation_sensitive: punctuationSensitive,
      },
    });
    setSavingSettings(false);
    if (!res.ok) {
      showToast({ kind: "error", title: "Settings", description: res.error });
      return;
    }
    showToast({ kind: "success", title: "Settings saved", description: "The test settings are updated." });
    await load();
  }

  async function handleCreatePart() {
    if (!detail || newPartTitle.trim() === "") return;
    const nextNumber =
      detail.parts.reduce((max, p) => Math.max(max, p.part_number), 0) + 1;
    if (nextNumber > MAX_PARTS) {
      showToast({ kind: "error", title: "Parts", description: `A listening test has at most ${MAX_PARTS} parts.` });
      return;
    }
    setBusy(true);
    const res = await createListeningPart({
      test_id: testId,
      part_number: nextNumber,
      title: newPartTitle.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      showToast({ kind: "error", title: "Parts", description: res.error });
      return;
    }
    setNewPartTitle("");
    await load();
  }

  async function handleUploadAudio(partId: string, file: File | undefined) {
    if (!file || !detail) return;
    setUploadingFor(partId);
    const part = detail.parts.find((p) => p.id === partId);
    const path = `tests/${detail.test.id}/part-${part?.part_number ?? "x"}-${Date.now()}-${file.name}`;
    const res = await uploadListeningAudio({
      file,
      storagePath: path,
      title: part?.title ?? undefined,
    });
    setUploadingFor(null);
    if (!res.ok) {
      showToast({ kind: "error", title: "Audio upload", description: res.error });
      return;
    }
    const attach = await updateListeningPart(partId, { audio_asset_id: res.data.id });
    if (!attach.ok) {
      showToast({ kind: "error", title: "Audio upload", description: attach.error });
      return;
    }
    audioUrls.current.delete(partId);
    showToast({ kind: "success", title: "Audio attached", description: `${file.name} is assigned to Part ${part?.part_number}.` });
    await load();
  }

  async function handleUploadImage(questionId: string, file: File | undefined) {
    if (!file || !detail) return;
    setUploadingFor(questionId);
    const path = `tests/${detail.test.id}/maps/${Date.now()}-${file.name}`;
    const res = await uploadListeningAudio({
      file,
      storagePath: path,
      title: `Map for ${file.name}`,
    });
    setUploadingFor(null);
    if (!res.ok) {
      showToast({ kind: "error", title: "Image upload", description: res.error });
      return;
    }
    // store the reference in the question's content (image_ref)
    const question = detail.questions.find((q) => q.question_id === questionId);
    if (!question) return;
    const content = (question.content ?? {}) as unknown as Record<string, unknown>;
    const { error } = await import("../../lib/supabase/client").then(({ getSupabaseClient }) =>
      getSupabaseClient()
        .from("qb_questions")
        .update({ content: { ...content, image_ref: path } })
        .eq("id", questionId),
    );
    if (error) {
      showToast({ kind: "error", title: "Image upload", description: error.message });
      return;
    }
    showToast({ kind: "success", title: "Map attached", description: "The image reference is stored in the question." });
    await load();
  }

  async function handleValidate() {
    setBusy(true);
    const res = await validateListeningTest(testId);
    setBusy(false);
    if (!res.ok) {
      showToast({ kind: "error", title: "Validation", description: res.error });
      return;
    }
    setIssues(res.data.issues);
  }

  async function handlePublish() {
    setBusy(true);
    const { setListeningTestStatus } = await import("../../lib/listening/api");
    const res = await setListeningTestStatus(testId, "published");
    setBusy(false);
    if (!res.ok) {
      showToast({ kind: "error", title: "Publish", description: res.error });
      return;
    }
    if (!res.data.ok) {
      setIssues(res.data.issues);
      showToast({
        kind: "error",
        title: "Publish blocked",
        description: "Fix the validation errors below, then publish again.",
      });
      return;
    }
    showToast({ kind: "success", title: "Published", description: "Students can see this test now." });
    await load();
  }

  async function handleUnpublish() {
    setBusy(true);
    const { setListeningTestStatus } = await import("../../lib/listening/api");
    const res = await setListeningTestStatus(testId, "draft");
    setBusy(false);
    if (!res.ok) {
      showToast({ kind: "error", title: "Unpublish", description: res.error });
      return;
    }
    showToast({ kind: "success", title: "Unpublished", description: "The test is back to draft." });
    await load();
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState description={error} />
        <div className="mt-4">
          <Link to="/admin/listening"><Button variant="secondary">Back to Listening tests</Button></Link>
        </div>
      </div>
    );
  }
  if (!detail) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  const { test, parts, questions } = detail;
  const totalUnits = questions.reduce((sum, q) => sum + unitCount(q.question_type, q.content), 0);
  const published = test.status === "published";

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link to="/admin/listening" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Listening tests
      </Link>

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">{test.title}</h1>
        <Badge variant={published ? "success" : test.status === "draft" ? "neutral" : "warning"}>
          {test.status}
        </Badge>
        <Badge variant="accent">{totalUnits} questions</Badge>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={() => void handleValidate()} loading={busy}>
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            Validate
          </Button>
          {published ? (
            <Button variant="secondary" onClick={() => void handleUnpublish()} loading={busy}>
              Unpublish
            </Button>
          ) : (
            <Button onClick={() => void handlePublish()} loading={busy}>
              <ListChecks className="h-4 w-4" aria-hidden="true" />
              Publish
            </Button>
          )}
        </div>
      </div>

      {/* Settings */}
      <Card className="flex flex-col gap-4 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary">Test settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={published} />
          <Input
            label="Duration (seconds)"
            type="number"
            min={300}
            max={7200}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            disabled={published}
            helperText="300–7200 s (default 1800 = 30 minutes). Snapshotted per attempt at start."
          />
        </div>
        <Textarea
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={published}
          rows={2}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Answer review"
            value={reviewPolicy}
            onChange={(e) => setReviewPolicy(e.target.value)}
            disabled={published}
          >
            <option value="after_submission">Students see answers after submission</option>
            <option value="admin_only">Only owner/admin sees answers</option>
          </Select>
          <Input
            label="Examination replay limit (per part)"
            type="number"
            min={0}
            max={10}
            value={examReplays}
            onChange={(e) => setExamReplays(e.target.value)}
            disabled={published}
            helperText="0 = standard examination behaviour (no replay)."
          />
        </div>
        <fieldset className="flex flex-wrap gap-6 text-sm text-text-secondary" disabled={published}>
          <legend className="mb-2 text-sm font-medium text-text-primary">Scoring normalization</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-[#C9F36A]" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
            Case-sensitive answers
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-[#C9F36A]" checked={punctuationSensitive} onChange={(e) => setPunctuationSensitive(e.target.checked)} />
            Punctuation counts
          </label>
        </fieldset>
        <div>
          <Button variant="secondary" onClick={() => void handleSaveSettings()} loading={savingSettings} disabled={published}>
            Save settings
          </Button>
          {published ? (
            <p className="mt-2 text-xs text-text-secondary">
              Published tests are locked here — unpublish first to edit. Running
              attempts already carry their own duration snapshot.
            </p>
          ) : null}
        </div>
      </Card>

      {/* Validation panel */}
      {issues ? (
        <Card className="p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
            Validation {issues.length === 0 ? "— no issues" : `— ${issues.length} issue(s)`}
          </h2>
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            {issues.length === 0 ? (
              <li className="text-success">Ready to publish.</li>
            ) : (
              issues.map((issue, i) => (
                <li key={i} className={issue.severity === "error" ? "text-error" : "text-warning"}>
                  [{issue.severity}] {issue.message}
                </li>
              ))
            )}
          </ul>
        </Card>
      ) : null}

      {/* Parts */}
      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary">Parts &amp; questions</h2>
        {parts.map((part) => {
          const partQuestions = questions.filter((q) => q.part_id === part.id);
          return (
            <Card key={part.id} className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent">Part {part.part_number}</Badge>
                <h3 className="text-sm font-semibold text-text-primary">{part.title}</h3>
                <Badge variant={part.audio ? "success" : "warning"}>
                  {part.audio ? "audio attached" : "audio missing"}
                </Badge>
                <Button
                  variant="ghost"
                  className="ml-auto text-error"
                  onClick={() => setConfirmPartDelete(part)}
                  aria-label={`Delete Part ${part.part_number}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete part
                </Button>
              </div>

              {/* Audio */}
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-panel-secondary p-3">
                <Music4 className="h-4 w-4 text-text-secondary" aria-hidden="true" />
                {part.audio ? (
                  <PartAudioPreview asset={part.audio} />
                ) : (
                  <span className="text-xs text-text-secondary">No audio file assigned yet.</span>
                )}
                <label className="ml-auto">
                  <input
                    ref={uploadingFor === part.id ? fileInputRef : undefined}
                    type="file"
                    accept="audio/mpeg,audio/mp4,.mp3,.m4a"
                    className="sr-only"
                    onChange={(e) => void handleUploadAudio(part.id, e.target.files?.[0])}
                    disabled={uploadingFor !== null}
                  />
                  <span className="inline-flex">
                    <Button
                      variant="secondary"
                      loading={uploadingFor === part.id}
                      onClick={(e) => {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }}
                      aria-label={`Upload audio for Part ${part.part_number}`}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      {part.audio ? "Replace audio" : "Upload audio (MP3/M4A)"}
                    </Button>
                  </span>
                </label>
              </div>

              {/* Questions */}
              {partQuestions.length === 0 ? (
                <p className="text-xs text-text-secondary">No questions assembled yet.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {partQuestions.map((q) => {
                    const units = unitCount(q.question_type, q.content);
                    return (
                      <li key={q.question_id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
                        <span className="font-semibold text-accent">
                          Q{q.question_number}
                          {units > 1 ? `–${q.question_number + units - 1}` : ""}
                        </span>
                        <span className="flex-1 text-text-primary">{q.title}</span>
                        <Badge variant="neutral">{q.question_type.replace(/_/g, " ")}</Badge>
                        {q.content && (q.content as { image_ref?: string }).image_ref ? (
                          <Badge variant="neutral">map attached</Badge>
                        ) : q.question_type === "plan_map_labelling" ? (
                          <Button
                            variant="ghost"
                            loading={uploadingFor === q.question_id}
                            onClick={() => {
                              setImageInputFor(q.question_id);
                              imageInputRef.current?.click();
                            }}
                            aria-label={`Attach map image for ${q.title}`}
                          >
                            <ImageUp className="h-4 w-4" aria-hidden="true" />
                            Map image
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          className="text-error"
                          loading={busy}
                          onClick={() => {
                            void (async () => {
                              // find the assembly row id by (part, question)
                              const row = (detail as unknown as { _rows?: never }) ?? null;
                              void row;
                              const res = await import("../../lib/listening/api").then(({ fetchListeningTestDetail }) =>
                                fetchListeningTestDetail(testId),
                              );
                              void res;
                              await removeByQuestion(q.question_id, part.id);
                            })();
                          }}
                          aria-label={`Remove ${q.title} from Part ${part.part_number}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Remove
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Picker */}
              {pickerOpen === part.id ? (
                <div className="rounded-md border border-border p-3">
                  <Input
                    label="Filter the question bank (title search)"
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    helperText="Published listening questions only. Searching runs on the database."
                  />
                  <ul className="mt-2 flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                    {(bankQuestions ?? [])
                      .filter((q) => !usedQuestionIds.has(q.id))
                      .filter((q) => bankSearch.trim() === "" || q.title.toLowerCase().includes(bankSearch.trim().toLowerCase()))
                      .map((q) => (
                        <li key={q.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
                          <span className="flex-1 text-text-primary">{q.title}</span>
                          <Badge variant="neutral">{q.question_type.replace(/_/g, " ")}</Badge>
                          <Button
                            variant="secondary"
                            onClick={() =>
                              void (async () => {
                                const number = Number(nextNumberByPart[part.id] ?? "1");
                                const res = await addQuestionToPart({
                                  part_id: part.id,
                                  question_id: q.id,
                                  question_number: number,
                                });
                                if (!res.ok) {
                                  showToast({ kind: "error", title: "Add question", description: res.error });
                                  return;
                                }
                                setPickerOpen(null);
                                setBankSearch("");
                                await load();
                              })()
                            }
                            disabled={Number.isNaN(Number(nextNumberByPart[part.id]))}
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Add at Q{nextNumberByPart[part.id] ?? "?"}
                          </Button>
                        </li>
                      ))}
                    {bankQuestions !== null &&
                      bankQuestions.filter((q) => !usedQuestionIds.has(q.id)).length === 0 ? (
                      <li className="px-3 py-2 text-xs text-text-secondary">
                        No unused published listening questions match. Create questions in the question bank first.
                      </li>
                    ) : null}
                  </ul>
                  <div className="mt-2 flex justify-end">
                    <Button variant="ghost" onClick={() => setPickerOpen(null)}>Close</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => void openPicker(part.id)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add questions
                  </Button>
                  <div className="w-28">
                    <Input
                      label="Next number"
                      value={nextNumberByPart[part.id] ?? ""}
                      onChange={(e) => setNextNumberByPart((prev) => ({ ...prev, [part.id]: e.target.value }))}
                    />
                  </div>
                </div>
              )}
            </Card>
          );
        })}

        <Card className="p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label={`New part title (Part ${parts.length + 1} of up to ${MAX_PARTS})`}
                placeholder="e.g. Part 1 — Conversation in an everyday context"
                value={newPartTitle}
                onChange={(e) => setNewPartTitle(e.target.value)}
              />
            </div>
            <Button onClick={() => void handleCreatePart()} loading={busy} disabled={newPartTitle.trim() === ""}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add part
            </Button>
          </div>
        </Card>
      </section>

      {/* Hidden image input */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const qid = imageInputFor;
          setImageInputFor(null);
          void handleUploadImage(qid ?? "", e.target.files?.[0]);
        }}
      />

      <ConfirmationDialog
        open={confirmPartDelete !== null}
        danger
        title={`Delete Part ${confirmPartDelete?.part_number ?? ""}?`}
        message="The part and its question assembly entries are removed. Questions remain in the question bank."
        confirmLabel="Delete part"
        onConfirm={() => {
          if (confirmPartDelete) {
            void (async () => {
              const res = await deleteListeningPart(confirmPartDelete.id);
              setConfirmPartDelete(null);
              if (!res.ok) {
                showToast({ kind: "error", title: "Parts", description: res.error });
                return;
              }
              await load();
            })();
          }
        }}
        onCancel={() => setConfirmPartDelete(null)}
      />
    </div>
  );

  async function removeByQuestion(questionId: string, partId: string) {
    setBusy(true);
    try {
      // The assembly row id is needed; locate it through a lookup query.
      const { getSupabaseClient } = await import("../../lib/supabase/client");
      const { data, error } = await getSupabaseClient()
        .from("listening_part_questions")
        .select("id")
        .eq("part_id", partId)
        .eq("question_id", questionId)
        .maybeSingle();
      if (error || !data) {
        showToast({ kind: "error", title: "Remove question", description: error?.message ?? "Assembly row not found." });
        return;
      }
      const { removeQuestionFromPart } = await import("../../lib/listening/api");
      const res = await removeQuestionFromPart((data as { id: string }).id);
      if (!res.ok) {
        showToast({ kind: "error", title: "Remove question", description: res.error });
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  function PartAudioPreview({ asset }: { asset: ListeningAudioAssetRow }) {
    const [url, setUrl] = useState<string | null>(audioUrls.current.get(asset.id) ?? null);
    useEffect(() => {
      if (url) return;
      let alive = true;
      getListeningAudioSignedUrl(asset.storage_path, 7200).then((res) => {
        if (alive && res.ok) {
          audioUrls.current.set(asset.id, res.data);
          setUrl(res.data);
        }
      });
      return () => {
        alive = false;
      };
    }, [asset.id, asset.storage_path, url]);
    return (
      <span className="flex flex-1 flex-col gap-1 text-xs text-text-secondary">
        <span className="text-text-primary">{asset.file_name}</span>
        {url ? (
          <audio controls preload="none" src={url} className="h-8 max-w-xs" aria-label={`Preview ${asset.file_name}`} />
        ) : (
          <span>loading preview…</span>
        )}
      </span>
    );
  }
}
