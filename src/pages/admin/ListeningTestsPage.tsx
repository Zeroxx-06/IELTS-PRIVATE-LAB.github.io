import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, Copy, FilePlus2, ListChecks, Play } from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Input } from "../../components/ui/Input";
import { EmptyState } from "../../components/ui/EmptyState";
import { ErrorState } from "../../components/ui/ErrorState";
import { Spinner } from "../../components/ui/Spinner";
import { useToast } from "../../components/ui/useToast";
import type { ToastInput } from "../../components/ui/useToast";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import {
  createListeningTest,
  deleteDraftListeningTest,
  duplicateListeningTest,
  listListeningTests,
  setListeningTestStatus,
  validateListeningTest,
} from "../../lib/listening/api";
import { formatDuration } from "../../lib/listening/scoring";
import { DEFAULT_DURATION_SECONDS } from "../../lib/listening/constants";
import type { ListeningTestRow } from "../../types/listening";

/**
 * Listening tests management — Stage 5 admin area.
 *
 * Integrates with the Stage 4 CMS: same design system, same role gate
 * (RequireRole in the router), same honest-error patterns. Publishing goes
 * through the validation-gated RPC — the UI never fakes a success.
 */
export default function ListeningTestsPage() {
  usePageTitle("Listening tests — manage");
  const [tests, setTests] = useState<ListeningTestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<ListeningTestRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ListeningTestRow | null>(null);

  const { showToast } = useToast();
  const notify = (kind: ToastInput["kind"], message: string) =>
    showToast({ kind, title: kind === "error" ? "Action failed" : "Listening tests", description: message });

  const load = useCallback(async () => {
    setTests(null);
    setError(null);
    const res = await listListeningTests({ search });
    if (res.ok) setTests(res.data.items);
    else setError(res.error);
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate() {
    const title = newTitle.trim();
    if (title === "") return;
    setCreating(true);
    const res = await createListeningTest({ title, default_duration_seconds: DEFAULT_DURATION_SECONDS });
    setCreating(false);
    if (!res.ok) {
      notify("error", res.error);
      return;
    }
    setNewTitle("");
    notify("success", "Draft test created — open it to add parts, questions and audio.");
    await load();
  }

  async function handleStatus(test: ListeningTestRow, status: "draft" | "published" | "archived") {
    setBusyId(test.id);
    const res = await setListeningTestStatus(test.id, status);
    setBusyId(null);
    if (!res.ok) {
      notify("error", res.error);
      return;
    }
    if (!res.data.ok) {
      const first = res.data.issues.find((i) => i.severity === "error");
      notify(
        "error",
        `Cannot publish: ${first?.message ?? "validation failed"}. Open the builder to fix the issues.`,
      );
      return;
    }
    notify("success", status === "published" ? "Test published." : "Status updated.");
    await load();
  }

  async function handleValidatePreview(test: ListeningTestRow) {
    setBusyId(test.id);
    const res = await validateListeningTest(test.id);
    setBusyId(null);
    if (!res.ok) {
      notify("error", res.error);
      return;
    }
    const errors = res.data.issues.filter((i) => i.severity === "error");
    const warnings = res.data.issues.filter((i) => i.severity === "warning");
    notify(
      errors.length > 0 ? "error" : "success",
      errors.length > 0
        ? `${errors.length} blocking issue(s): ${errors[0].message}`
        : warnings.length > 0
          ? `Ready to publish, with ${warnings.length} warning(s): ${warnings[0].message}`
          : "Ready to publish — no issues found.",
    );
  }

  async function handleDuplicate(test: ListeningTestRow) {
    setBusyId(test.id);
    const res = await duplicateListeningTest(test.id);
    setBusyId(null);
    if (!res.ok) {
      notify("error", res.error);
      return;
    }
    notify("success", "Copied as a new draft.");
    await load();
  }

  async function handleArchive(test: ListeningTestRow) {
    await handleStatus(test, "archived");
    setConfirmArchive(null);
  }

  async function handleDeleteDraft(test: ListeningTestRow) {
    setBusyId(test.id);
    const res = await deleteDraftListeningTest(test.id);
    setBusyId(null);
    setConfirmDelete(null);
    if (!res.ok) {
      notify("error", res.error);
      return;
    }
    notify("success", "Draft deleted.");
    await load();
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeaderBlock />

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-text-primary">Create a new listening test</h2>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            label="Test title"
            placeholder="e.g. Listening Practice 1 — Full test"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newTitle.trim() !== "") void handleCreate();
            }}
          />
          <div className="flex items-end">
            <Button onClick={() => void handleCreate()} loading={creating} disabled={newTitle.trim() === ""}>
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              Create draft
            </Button>
          </div>
        </div>
        <p className="mt-2 text-xs text-text-secondary">
          New tests start as drafts with a 30-minute default duration. Only a
          validated, complete test can be published.
        </p>
      </Card>

      <div className="flex items-end gap-2">
        <div className="w-full max-w-sm">
          <Input
            label="Search tests"
            placeholder="Search by title…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            helperText="Search runs on the database side."
          />
        </div>
        <Button variant="ghost" onClick={() => void load()}>
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error ? <ErrorState description={error} /> : null}

      {tests === null && !error ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : tests !== null && tests.length === 0 ? (
        <EmptyState
          icon={<FilePlus2 className="h-5 w-5" aria-hidden="true" />}
          title="No listening tests yet"
          description="Create your first draft above, then assemble parts, questions and audio in the builder."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {(tests ?? []).map((test) => (
            <li key={test.id}>
              <Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/admin/listening/${test.id}`}
                        className="text-base font-semibold text-text-primary underline-offset-2 hover:underline"
                      >
                        {test.title}
                      </Link>
                      <Badge
                        variant={
                          test.status === "published"
                            ? "success"
                            : test.status === "draft"
                              ? "neutral"
                              : "warning"
                        }
                      >
                        {test.status}
                      </Badge>
                      <Badge variant="accent">
                        {test.test_type === "academic" ? "Academic" : "General Training"}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {formatDuration(test.default_duration_seconds)} · review{" "}
                      {test.config.review_policy ?? "after_submission"} · created{" "}
                      {new Date(test.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/admin/listening/${test.id}`}>
                      <Button variant="secondary">Open builder</Button>
                    </Link>
                    {test.status !== "published" ? (
                      <Button
                        variant="ghost"
                        loading={busyId === test.id}
                        onClick={() => void handleValidatePreview(test)}
                        aria-label={`Validate ${test.title}`}
                      >
                        <ListChecks className="h-4 w-4" aria-hidden="true" />
                        Validate
                      </Button>
                    ) : null}
                    {test.status !== "published" ? (
                      <Button
                        variant="ghost"
                        loading={busyId === test.id}
                        onClick={() => void handleStatus(test, "published")}
                        aria-label={`Publish ${test.title}`}
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        Publish
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        loading={busyId === test.id}
                        onClick={() => void handleStatus(test, "draft")}
                        aria-label={`Unpublish ${test.title}`}
                      >
                        Unpublish
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      loading={busyId === test.id}
                      onClick={() => void handleDuplicate(test)}
                      aria-label={`Duplicate ${test.title}`}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Duplicate
                    </Button>
                    {test.status !== "archived" ? (
                      <Button
                        variant="ghost"
                        onClick={() => setConfirmArchive(test)}
                        aria-label={`Archive ${test.title}`}
                      >
                        <Archive className="h-4 w-4" aria-hidden="true" />
                        Archive
                      </Button>
                    ) : null}
                    {test.status === "draft" ? (
                      <Button
                        variant="ghost"
                        onClick={() => setConfirmDelete(test)}
                        aria-label={`Delete draft ${test.title}`}
                        className="text-error"
                      >
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmationDialog
        open={confirmArchive !== null}
        danger
        title="Archive this test?"
        message="Students stop seeing archived tests immediately. Existing attempts and results are preserved. You can unpublish back to draft later."
        confirmLabel="Archive"
        onConfirm={() => {
          if (confirmArchive) void handleArchive(confirmArchive);
        }}
        onCancel={() => setConfirmArchive(null)}
      />
      <ConfirmationDialog
        open={confirmDelete !== null}
        danger
        title="Delete this draft?"
        message="The draft test, its parts and its question assembly are removed. Questions stay in the question bank. This cannot be undone."
        confirmLabel="Delete draft"
        onConfirm={() => {
          if (confirmDelete) void handleDeleteDraft(confirmDelete);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

function PageHeaderBlock() {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
        Listening tests
      </h1>
      <p className="text-sm text-text-secondary">
        Build listening examinations from the Stage 4 question bank: parts,
        audio, question numbering, validation and publication.
      </p>
    </div>
  );
}
