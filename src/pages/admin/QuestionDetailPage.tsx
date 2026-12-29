/**
 * Question details — Stage 4.
 *
 * Shows every stored field of a question record: the real metadata, the
 * type-specific content, the owner-only answer key, who created and last
 * modified the record, and the immutable publication history. Publication
 * actions require confirmation; drafts can be deleted (published history
 * can never be destroyed).
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  History,
  Pencil,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { ErrorState } from "../../components/ui/ErrorState";
import { Skeleton } from "../../components/ui/Skeleton";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import { useToast } from "../../components/ui/useToast";
import {
  deleteDraftQuestion,
  fetchQuestion,
  setQuestionStatus,
  type QuestionDetail,
} from "../../lib/question-bank/api";
import {
  DIFFICULTY_LABELS,
  MODULE_LABELS,
  STATUS_BADGE_VARIANT,
  STATUS_LABELS,
  TEST_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import {
  QuestionContentView,
  questionTypeLabel,
} from "../../components/question-bank/QuestionContentView";
import type { ContentStatus } from "../../types/questionBank";

type PendingAction = {
  kind: "status" | "delete";
  nextStatus?: ContentStatus;
  label: string;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
};

function shortId(id: string | null): string {
  if (!id) {
    return "—";
  }
  return `${id.slice(0, 8)}…`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function QuestionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  usePageTitle("Question details");

  const [detail, setDetail] = useState<QuestionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const result = await fetchQuestion(id as string);
    if (result.ok) {
      setDetail(result.data);
    } else {
      setLoadError(result.error);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const runStatusChange = async (nextStatus: ContentStatus) => {
    setActionLoading(true);
    const result = await setQuestionStatus(id as string, nextStatus);
    setActionLoading(false);
    setPendingAction(null);
    if (!result.ok) {
      showToast({ kind: "error", title: "Could not update the status", description: result.error });
      return;
    }
    showToast({
      kind: "success",
      title: STATUS_LABELS[result.data.status],
      description:
        result.data.status === "published"
          ? `Version ${result.data.version} snapshot stored.`
          : `The question is now ${STATUS_LABELS[result.data.status].toLowerCase()}.`,
    });
    void load();
  };

  const runDelete = async () => {
    setActionLoading(true);
    const result = await deleteDraftQuestion(id as string);
    setActionLoading(false);
    setPendingAction(null);
    if (!result.ok) {
      showToast({ kind: "error", title: "Could not delete the draft", description: result.error });
      return;
    }
    showToast({ kind: "success", title: "Draft deleted", description: "Only drafts can be deleted — published history is permanent." });
    navigate("/admin/question-bank");
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Question details" />
        <Card>
          <CardContent className="space-y-4 pt-5">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" label="Loading question" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <div className="space-y-6">
        <PageHeader title="Question details" />
        <ErrorState
          description={loadError ?? "This question could not be loaded."}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  const { question, answer, versions } = detail;

  return (
    <div className="space-y-6">
      <PageHeader
        title={question.title}
        description={`${MODULE_LABELS[question.module]} · ${questionTypeLabel(question.question_type)} · ${TEST_TYPE_LABELS[question.test_type]}`}
        actions={
          <>
            <Link to="/admin/question-bank">
              <Button variant="ghost">Back to the bank</Button>
            </Link>
            <Link to={`/admin/question-bank/${question.id}/edit`}>
              <Button variant="secondary" leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}>
                Edit
              </Button>
            </Link>
            {question.status === "draft" ? (
              <>
                <Button
                  variant="accent"
                  leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    setPendingAction({
                      kind: "status",
                      nextStatus: "published",
                      label: "Publish",
                      confirmLabel: "Publish this question?",
                      title: "Publish this question?",
                      message:
                        "The question becomes visible to approved students and a version snapshot is stored. The database refuses to publish without an answer key.",
                    })
                  }
                >
                  Publish
                </Button>
                <Button
                  variant="danger"
                  leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    setPendingAction({
                      kind: "delete",
                      label: "Delete draft",
                      confirmLabel: "Delete this draft?",
                      title: "Delete this draft?",
                      message:
                        "The draft and its answer key will be removed. Drafts are the only deletable records — published history can never be destroyed.",
                      danger: true,
                    })
                  }
                >
                  Delete draft
                </Button>
              </>
            ) : null}
            {question.status === "published" ? (
              <>
                <Button
                  variant="secondary"
                  leftIcon={<Undo2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    setPendingAction({
                      kind: "status",
                      nextStatus: "draft",
                      label: "Unpublish",
                      confirmLabel: "Move back to draft?",
                      title: "Move this question back to draft?",
                      message:
                        "Students will no longer see the question. Its published version history is preserved and it can be published again later.",
                    })
                  }
                >
                  Unpublish
                </Button>
                <Button
                  variant="ghost"
                  leftIcon={<Archive className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    setPendingAction({
                      kind: "status",
                      nextStatus: "archived",
                      label: "Archive",
                      confirmLabel: "Archive this question?",
                      title: "Archive this question?",
                      message:
                        "Archived content disappears from students. The published versions stay in the history and can be re-published later.",
                    })
                  }
                >
                  Archive
                </Button>
              </>
            ) : null}
            {question.status === "archived" ? (
              <Button
                variant="accent"
                leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
                onClick={() =>
                  setPendingAction({
                    kind: "status",
                    nextStatus: "published",
                    label: "Publish",
                    confirmLabel: "Re-publish this question?",
                    title: "Re-publish this question?",
                    message:
                      "The question becomes visible to approved students again and a new version snapshot is stored.",
                  })
                }
              >
                Publish again
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_BADGE_VARIANT[question.status]}>
          {STATUS_LABELS[question.status]}
        </Badge>
        <Badge variant="neutral">Version {question.version}</Badge>
        <Badge variant="neutral">{DIFFICULTY_LABELS[question.difficulty]}</Badge>
        {question.section_number !== null ? (
          <Badge variant="neutral">Section {question.section_number}</Badge>
        ) : null}
        {question.estimated_duration_seconds !== null ? (
          <Badge variant="neutral">
            {Math.round(question.estimated_duration_seconds / 60)} min
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Content</CardTitle>
            <CardDescription>
              Exactly what the database stores — the answer key below is
              readable by owner/admin accounts only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {question.instructions ? (
              <p className="mb-4 rounded-md border border-border bg-panel-secondary px-3 py-2 text-sm text-text-secondary">
                <span className="font-semibold text-text-primary">Instructions: </span>
                {question.instructions}
              </p>
            ) : null}
            <QuestionContentView
              questionType={question.question_type}
              content={question.content}
              answer={answer?.answer ?? null}
            />
            {answer?.explanation ? (
              <div className="mt-4 rounded-md border border-border bg-panel-secondary px-3 py-2 text-sm text-text-secondary">
                <span className="font-semibold text-text-primary">Explanation: </span>
                {answer.explanation}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Record details</CardTitle>
            <CardDescription>Real facts from the database.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <DetailRow label="Status">
                <Badge variant={STATUS_BADGE_VARIANT[question.status]}>
                  {STATUS_LABELS[question.status]}
                </Badge>
              </DetailRow>
              <DetailRow label="Module">{MODULE_LABELS[question.module]}</DetailRow>
              <DetailRow label="Test type">{TEST_TYPE_LABELS[question.test_type]}</DetailRow>
              <DetailRow label="Question type">
                {questionTypeLabel(question.question_type)}
              </DetailRow>
              <DetailRow label="Version">{question.version}</DetailRow>
              <DetailRow label="Created">{formatDateTime(question.created_at)}</DetailRow>
              <DetailRow label="Created by">{shortId(question.created_by)}</DetailRow>
              <DetailRow label="Last modified">{formatDateTime(question.updated_at)}</DetailRow>
              <DetailRow label="Modified by">{shortId(question.updated_by)}</DetailRow>
              <DetailRow label="Passage">
                {question.passage_id ? (
                  <span className="break-all">{shortId(question.passage_id)}</span>
                ) : (
                  "—"
                )}
              </DetailRow>
              <DetailRow label="Group">
                {question.group_id ? (
                  <span className="break-all">{shortId(question.group_id)}</span>
                ) : (
                  "—"
                )}
              </DetailRow>
            </dl>
            <p className="mt-3 text-xs text-text-muted">
              Account identifiers are shown in short form; role and identity
              always come from the sealed access list.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <History className="h-4 w-4" aria-hidden="true" />
              Publication history
            </span>
          </CardTitle>
          <CardDescription>
            Every publication and published edit created an immutable snapshot.
            Future examination stages reference these exact versions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-sm text-text-secondary">
              Not published yet — the history starts when this draft is first
              published.
            </p>
          ) : (
            <ol className="space-y-2">
              {versions.map((version) => (
                <li
                  key={version.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-panel-secondary px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary">
                      Version {version.version} — {version.title}
                    </p>
                    <p className="text-xs text-text-muted">
                      Published {formatDateTime(version.published_at)} · by {shortId(version.published_by)}
                    </p>
                  </div>
                  <Badge variant="neutral">
                    {version.answer !== null && version.answer !== undefined
                      ? "answer key stored"
                      : "no key (writing/speaking)"}
                  </Badge>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={pendingAction !== null}
        title={pendingAction?.title ?? ""}
        message={pendingAction?.message ?? ""}
        confirmLabel={pendingAction?.confirmLabel ?? "Confirm"}
        danger={pendingAction?.danger}
        loading={actionLoading}
        onConfirm={() => {
          if (!pendingAction) {
            return;
          }
          if (pendingAction.kind === "delete") {
            void runDelete();
          } else {
            void runStatusChange(pendingAction.nextStatus as ContentStatus);
          }
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-text-secondary">{label}</dt>
      <dd className="min-w-0 text-right text-text-primary">{children}</dd>
    </div>
  );
}
