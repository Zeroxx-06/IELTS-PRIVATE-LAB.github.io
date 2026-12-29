/**
 * Passage management — Stage 4.
 *
 * Shared Reading/Listening content: create drafts, edit, publish, archive
 * and delete drafts. Passages are linked to questions from the question
 * editor; students see published passages only.
 */

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Archive, FileText, PlusCircle, Send, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { EmptyState } from "../../components/ui/EmptyState";
import { ErrorState } from "../../components/ui/ErrorState";
import { Skeleton } from "../../components/ui/Skeleton";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import { useToast } from "../../components/ui/useToast";
import {
  deleteDraftPassage,
  listPassages,
  setPassageStatus,
  type PagedPassages,
} from "../../lib/question-bank/api";
import {
  MODULES_PASSAGE,
  MODULE_LABELS,
  STATUS_BADGE_VARIANT,
  STATUS_LABELS,
  TEST_TYPES,
  TEST_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import { PassageFormModal } from "../../components/question-bank/PassageFormModal";
import type { ContentStatus, PassageRow } from "../../types/questionBank";

type PendingAction = {
  passage: PassageRow;
  kind: "status" | "delete";
  nextStatus?: ContentStatus;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function PassagesPage() {
  usePageTitle("Passages");
  const { showToast } = useToast();

  const [list, setList] = useState<PagedPassages | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [module, setModule] = useState<"" | "listening" | "reading">("");
  const [testType, setTestType] = useState<"" | "academic" | "general_training">("");
  const [status, setStatus] = useState<"" | ContentStatus>("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PassageRow | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await listPassages({
      page,
      search: debouncedSearch,
      module: module === "" ? null : module,
      testType: testType === "" ? null : testType,
      status: status === "" ? null : status,
    });
    if (result.ok) {
      setList(result.data);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, [page, debouncedSearch, module, testType, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async () => {
    if (!pendingAction) {
      return;
    }
    setActionLoading(true);
    const result =
      pendingAction.kind === "delete"
        ? await deleteDraftPassage(pendingAction.passage.id)
        : await setPassageStatus(pendingAction.passage.id, pendingAction.nextStatus as ContentStatus);
    setActionLoading(false);
    setPendingAction(null);
    if (!result.ok) {
      showToast({ kind: "error", title: "Could not update the passage", description: result.error });
      return;
    }
    showToast({
      kind: "success",
      title: pendingAction.kind === "delete" ? "Passage draft deleted" : "Passage updated",
      description: pendingAction.passage.title,
    });
    void load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Passages"
        description="Shared Reading and Listening content that questions can reference. Published passages are visible to approved students."
        actions={
          <Link to="/admin/question-bank">
            <Button variant="ghost" leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}>
              Question bank
            </Button>
          </Link>
        }
      />

      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Input
                type="search"
                label="Search"
                placeholder="Search passage titles…"
                aria-label="Search passages"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Select
              label="Module"
              value={module}
              onChange={(event) => {
                setModule(event.target.value as typeof module);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">All modules</option>
              {MODULES_PASSAGE.map((entry) => (
                <option key={entry} value={entry}>
                  {MODULE_LABELS[entry]}
                </option>
              ))}
            </Select>
            <Select
              label="Test type"
              value={testType}
              onChange={(event) => {
                setTestType(event.target.value as typeof testType);
                setPage(1);
              }}
              className="w-52"
            >
              <option value="">All test types</option>
              {TEST_TYPES.map((entry) => (
                <option key={entry} value={entry}>
                  {TEST_TYPE_LABELS[entry]}
                </option>
              ))}
            </Select>
            <Select
              label="Status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as typeof status);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All statuses</option>
              {(Object.keys(STATUS_LABELS) as ContentStatus[]).map((entry) => (
                <option key={entry} value={entry}>
                  {STATUS_LABELS[entry]}
                </option>
              ))}
            </Select>
            <Button
              variant="accent"
              leftIcon={<PlusCircle className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              New passage
            </Button>
          </div>

          <div className="mt-5">
            {loading && list === null ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className="h-14 w-full" label="Loading passages" />
                ))}
              </div>
            ) : error ? (
              <ErrorState description={error} onRetry={() => void load()} />
            ) : list && list.items.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title={list.total === 0 ? "No passages yet" : "No passages match these filters"}
                description={
                  list.total === 0
                    ? "Create your first passage — reading questions can reference it, and future listening sections will too."
                    : "Try different filters or clear them."
                }
                action={
                  list.total === 0 ? (
                    <Button
                      variant="accent"
                      leftIcon={<PlusCircle className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                      }}
                    >
                      New passage
                    </Button>
                  ) : undefined
                }
              />
            ) : list ? (
              <div className="space-y-3">
                <ul className="divide-y divide-border/60">
                  {list.items.map((passage) => (
                    <li
                      key={passage.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {passage.title}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {MODULE_LABELS[passage.module]} · {TEST_TYPE_LABELS[passage.test_type]} ·
                          v{passage.version} · updated {formatDate(passage.updated_at)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={STATUS_BADGE_VARIANT[passage.status]}>
                          {STATUS_LABELS[passage.status]}
                        </Badge>
                        {passage.status === "draft" ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                setPendingAction({
                                  passage,
                                  kind: "status",
                                  nextStatus: "published",
                                  title: `Publish “${passage.title}”?`,
                                  message:
                                    "The passage becomes visible to approved students and a version snapshot is stored.",
                                  confirmLabel: "Publish passage",
                                })
                              }
                            >
                              Publish
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                setPendingAction({
                                  passage,
                                  kind: "delete",
                                  title: `Delete the draft “${passage.title}”?`,
                                  message:
                                    "The draft will be removed. Questions referencing it stay intact but lose the link. Drafts are the only deletable passages.",
                                  confirmLabel: "Delete draft",
                                  danger: true,
                                })
                              }
                            >
                              Delete
                            </Button>
                          </>
                        ) : null}
                        {passage.status === "published" ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                setPendingAction({
                                  passage,
                                  kind: "status",
                                  nextStatus: "draft",
                                  title: `Move “${passage.title}” back to draft?`,
                                  message:
                                    "Students will no longer see the passage. Its published versions stay in the history.",
                                  confirmLabel: "Unpublish passage",
                                })
                              }
                            >
                              Unpublish
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                setPendingAction({
                                  passage,
                                  kind: "status",
                                  nextStatus: "archived",
                                  title: `Archive “${passage.title}”?`,
                                  message:
                                    "Archived content disappears from students and can be re-published later.",
                                  confirmLabel: "Archive passage",
                                })
                              }
                            >
                              Archive
                            </Button>
                          </>
                        ) : null}
                        {passage.status === "archived" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              setPendingAction({
                                passage,
                                kind: "status",
                                nextStatus: "published",
                                title: `Re-publish “${passage.title}”?`,
                                message:
                                  "The passage becomes visible to approved students again and a new version snapshot is stored.",
                                confirmLabel: "Publish passage",
                              })
                            }
                          >
                            Publish again
                          </Button>
                        ) : null}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditing(passage);
                            setFormOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <p className="text-xs text-text-secondary">
                    {list.total} passage{list.total === 1 ? "" : "s"} · page {list.page} of{" "}
                    {list.totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={list.page <= 1}
                      onClick={() => setPage(list.page - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={list.page >= list.totalPages}
                      onClick={() => setPage(list.page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <PassageFormModal
        open={formOpen}
        passage={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void load()}
      />

      <ConfirmationDialog
        open={pendingAction !== null}
        title={pendingAction?.title ?? ""}
        message={pendingAction?.message ?? ""}
        confirmLabel={pendingAction?.confirmLabel ?? "Confirm"}
        danger={pendingAction?.danger}
        loading={actionLoading}
        onConfirm={() => void handleStatusChange()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
