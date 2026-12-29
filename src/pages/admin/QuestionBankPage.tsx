/**
 * Question bank management — Stage 4.
 *
 * Owner/admin area. Every number on this page comes from the database
 * (qb_bank_stats RPC and the paginated qb_questions query) — nothing is
 * invented. Publication actions show a confirmation and report failures.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  BookOpenCheck,
  ClipboardList,
  FileStack,
  Layers,
  Pencil,
  PlusCircle,
  RotateCcw,
  Send,
  Undo2,
} from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { ErrorState } from "../../components/ui/ErrorState";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { ConfirmationDialog } from "../../components/ui/ConfirmationDialog";
import { StatCard } from "../../components/shared/StatCard";
import {
  fetchBankStats,
  listQuestions,
  setQuestionStatus,
  type PagedQuestions,
} from "../../lib/question-bank/api";
import {
  DIFFICULTY_LABELS,
  MODULE_LABELS,
  STATUS_BADGE_VARIANT,
  STATUS_LABELS,
  TEST_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import {
  EMPTY_QUESTION_FILTERS,
  QuestionFilters,
  type QuestionFilterValues,
} from "../../components/question-bank/QuestionFilters";
import { ImportExportModal } from "../../components/question-bank/ImportExportModal";
import { questionTypeLabel } from "../../components/question-bank/QuestionContentView";
import type {
  BankStats,
  ContentStatus,
  QuestionRow,
} from "../../types/questionBank";
import { useToast } from "../../components/ui/useToast";

type PendingAction = {
  question: QuestionRow;
  nextStatus: ContentStatus;
  label: string;
  confirmLabel: string;
  danger?: boolean;
};

const STATUS_TRANSITIONS: Record<
  ContentStatus,
  { next: ContentStatus; label: string; confirmLabel: string; icon: typeof Send }[]
> = {
  draft: [{ next: "published", label: "Publish", confirmLabel: "Publish this question?", icon: Send }],
  published: [
    { next: "draft", label: "Unpublish", confirmLabel: "Move this question back to draft?", icon: Undo2 },
    { next: "archived", label: "Archive", confirmLabel: "Archive this question?", icon: Archive },
  ],
  archived: [{ next: "published", label: "Publish", confirmLabel: "Re-publish this question?", icon: Send }],
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function QuestionBankPage() {
  usePageTitle("Question bank");
  const { showToast } = useToast();

  const [stats, setStats] = useState<BankStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const [filters, setFilters] = useState<QuestionFilterValues>(EMPTY_QUESTION_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<PagedQuestions | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    const result = await fetchBankStats();
    if (result.ok) {
      setStats(result.data);
    } else {
      setStatsError(result.error);
    }
    setStatsLoading(false);
  }, []);

  // Debounce the search term so typing does not hammer the database.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(filters.search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    const result = await listQuestions({
      page,
      search: debouncedSearch,
      module: filters.module === "" ? null : filters.module,
      testType: filters.testType === "" ? null : filters.testType,
      questionType: filters.questionType === "" ? null : filters.questionType,
      difficulty: filters.difficulty === "" ? null : filters.difficulty,
      status: filters.status === "" ? null : filters.status,
    });
    if (result.ok) {
      setList(result.data);
    } else {
      setListError(result.error);
    }
    setListLoading(false);
  }, [
    page,
    debouncedSearch,
    filters.module,
    filters.testType,
    filters.questionType,
    filters.difficulty,
    filters.status,
  ]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const refreshAll = useCallback(() => {
    void loadStats();
    void loadList();
  }, [loadStats, loadList]);

  const handleFiltersChange = (next: QuestionFilterValues) => {
    setFilters(next);
    if (next.search === filters.search) {
      setPage(1);
    }
  };

  const handleStatusChange = async () => {
    if (!pendingAction) {
      return;
    }
    setActionLoading(true);
    const result = await setQuestionStatus(
      pendingAction.question.id,
      pendingAction.nextStatus,
    );
    setActionLoading(false);
    if (!result.ok) {
      setPendingAction(null);
      showToast({ kind: "error", title: "Could not update the status", description: result.error });
      return;
    }
    setPendingAction(null);
    showToast({
      kind: "success",
      title: STATUS_LABELS[result.data.status],
      description:
        result.data.status === "published"
          ? `“${result.data.title}” is now live — version ${result.data.version} snapshot stored.`
          : `“${result.data.title}” is now ${STATUS_LABELS[result.data.status].toLowerCase()}.`,
    });
    refreshAll();
  };

  const statCards = useMemo(
    () => [
      { key: "total", label: "Total records", value: stats?.total ?? 0, icon: Layers },
      { key: "published", label: "Published", value: stats?.published ?? 0, icon: BookOpenCheck },
      { key: "draft", label: "Drafts", value: stats?.draft ?? 0, icon: Pencil },
      { key: "archived", label: "Archived", value: stats?.archived ?? 0, icon: FileStack },
    ],
    [stats],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Question bank"
        description="Create, organize, review and publish the examination content of this private platform. Content and answers are protected by the database."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setImportOpen(true)}
              leftIcon={<FileStack className="h-4 w-4" aria-hidden="true" />}
            >
              Import / export
            </Button>
            <Link to="/admin/question-bank/passages">
              <Button variant="secondary">Passages</Button>
            </Link>
            <Link to="/admin/question-bank/new">
              <Button
                variant="accent"
                leftIcon={<PlusCircle className="h-4 w-4" aria-hidden="true" />}
              >
                New question
              </Button>
            </Link>
          </>
        }
      />

      {/* Overview — real database counts */}
      <section aria-label="Question bank overview">
        {statsLoading && stats === null ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {["total", "published", "draft", "archived"].map((key) => (
              <Card key={key}>
                <CardContent className="pt-5">
                  <Skeleton className="h-10 w-10" />
                  <Skeleton className="mt-3 h-4 w-24" />
                  <Skeleton className="mt-2 h-8 w-16" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : statsError ? (
          <ErrorState description={statsError} onRetry={() => void loadStats()} />
        ) : stats ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statCards.map((card) => (
                <StatCard
                  key={card.key}
                  icon={card.icon}
                  label={card.label}
                  value={String(card.value)}
                  isDemo={false}
                />
              ))}
            </div>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-muted">
                  Content by module
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {(["listening", "reading", "writing", "speaking"] as const).map(
                    (module) => {
                      const moduleStats = stats.by_module[module];
                      return (
                        <div
                          key={module}
                          className="rounded-md border border-border bg-panel-secondary px-3.5 py-3"
                        >
                          <p className="text-sm font-medium text-text-primary">
                            {MODULE_LABELS[module]}
                          </p>
                          {moduleStats ? (
                            <p className="mt-1 text-xs text-text-secondary">
                              {moduleStats.total} record{moduleStats.total === 1 ? "" : "s"} ·{" "}
                              {moduleStats.published} published · {moduleStats.draft} draft
                              {moduleStats.draft === 1 ? "" : "s"} · {moduleStats.archived} archived
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-text-muted">
                              No content yet — create the first {MODULE_LABELS[module]} record.
                            </p>
                          )}
                        </div>
                      );
                    },
                  )}
                </div>
                <p className="mt-3 text-xs text-text-muted">
                  Passages: {stats.passages_total} ({stats.passages_published} published) ·
                  Question groups: {stats.groups_total}
                </p>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </section>

      {/* List */}
      <Card>
        <CardContent className="pt-4">
          <QuestionFilters values={filters} onChange={handleFiltersChange} />

          <div className="mt-4">
            {listLoading && list === null ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-14 w-full" label="Loading questions" />
                ))}
              </div>
            ) : listError ? (
              <ErrorState description={listError} onRetry={() => void loadList()} />
            ) : list && list.items.length === 0 ? (
              list.total === 0 && debouncedSearch === "" && filters.module === "" && filters.status === "" ? (
                <EmptyState
                  icon={<ClipboardList className="h-5 w-5" />}
                  title="The question bank is empty"
                  description="Create your first question or import a JSON file — every record starts as a draft that you publish when it is ready."
                  action={
                    <Link to="/admin/question-bank/new">
                      <Button variant="accent" leftIcon={<PlusCircle className="h-4 w-4" aria-hidden="true" />}>
                        New question
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  icon={<RotateCcw className="h-5 w-5" />}
                  title="No content matches these filters"
                  description="Try different filters or clear them to see the whole bank."
                  action={
                    <Button variant="secondary" onClick={() => handleFiltersChange({ ...EMPTY_QUESTION_FILTERS })}>
                      Clear filters
                    </Button>
                  }
                />
              )
            ) : list ? (
              <div className="space-y-3">
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase tracking-[0.12em] text-text-muted">
                        <th scope="col" className="py-2.5 pr-3 font-semibold">Title</th>
                        <th scope="col" className="py-2.5 pr-3 font-semibold">Module / type</th>
                        <th scope="col" className="py-2.5 pr-3 font-semibold">Difficulty</th>
                        <th scope="col" className="py-2.5 pr-3 font-semibold">Status</th>
                        <th scope="col" className="py-2.5 pr-3 font-semibold">Updated</th>
                        <th scope="col" className="py-2.5 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.items.map((question) => (
                        <tr key={question.id} className="border-b border-border/60 align-top">
                          <td className="py-3 pr-3">
                            <Link
                              to={`/admin/question-bank/${question.id}`}
                              className="font-medium text-text-primary underline-offset-2 hover:text-accent hover:underline"
                            >
                              {question.title}
                            </Link>
                            <p className="mt-0.5 text-xs text-text-muted">
                              v{question.version} · {TEST_TYPE_LABELS[question.test_type]}
                            </p>
                          </td>
                          <td className="py-3 pr-3 text-text-secondary">
                            {MODULE_LABELS[question.module]}
                            <p className="text-xs text-text-muted">
                              {questionTypeLabel(question.question_type)}
                            </p>
                          </td>
                          <td className="py-3 pr-3 text-text-secondary">
                            {DIFFICULTY_LABELS[question.difficulty]}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge variant={STATUS_BADGE_VARIANT[question.status]}>
                              {STATUS_LABELS[question.status]}
                            </Badge>
                          </td>
                          <td className="py-3 pr-3 text-text-secondary">
                            {formatDate(question.updated_at)}
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {STATUS_TRANSITIONS[question.status].map((transition) => {
                                const Icon = transition.icon;
                                return (
                                  <Button
                                    key={transition.next}
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      setPendingAction({
                                        question,
                                        nextStatus: transition.next,
                                        label: transition.label,
                                        confirmLabel: transition.confirmLabel,
                                      })
                                    }
                                    leftIcon={<Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                                  >
                                    {transition.label}
                                  </Button>
                                );
                              })}
                              <Link to={`/admin/question-bank/${question.id}/edit`}>
                                <Button variant="ghost" size="sm">
                                  Edit
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="space-y-3 md:hidden">
                  {list.items.map((question) => (
                    <li
                      key={question.id}
                      className="rounded-md border border-border bg-panel-secondary p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/admin/question-bank/${question.id}`}
                          className="min-w-0 font-medium text-text-primary underline-offset-2 hover:text-accent hover:underline"
                        >
                          {question.title}
                        </Link>
                        <Badge variant={STATUS_BADGE_VARIANT[question.status]}>
                          {STATUS_LABELS[question.status]}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        {MODULE_LABELS[question.module]} · {questionTypeLabel(question.question_type)} ·{" "}
                        {DIFFICULTY_LABELS[question.difficulty]} · v{question.version}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {STATUS_TRANSITIONS[question.status].map((transition) => {
                          const Icon = transition.icon;
                          return (
                            <Button
                              key={transition.next}
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setPendingAction({
                                  question,
                                  nextStatus: transition.next,
                                  label: transition.label,
                                  confirmLabel: transition.confirmLabel,
                                })
                              }
                              leftIcon={<Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                              {transition.label}
                            </Button>
                          );
                        })}
                        <Link to={`/admin/question-bank/${question.id}/edit`}>
                          <Button variant="ghost" size="sm">
                            Edit
                          </Button>
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <p className="text-xs text-text-secondary">
                    {list.total} record{list.total === 1 ? "" : "s"} · page {list.page} of{" "}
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

      <ConfirmationDialog
        open={pendingAction !== null}
        title={
          pendingAction
            ? `${pendingAction.label} “${pendingAction.question.title}”?`
            : ""
        }
        message={
          pendingAction
            ? pendingAction.nextStatus === "published"
              ? "The question becomes visible to approved students and a version snapshot is stored. The database refuses to publish without an answer key."
              : pendingAction.nextStatus === "archived"
                ? "Archived content disappears from students. The published versions stay in the history and can be re-published later."
                : "The question returns to draft; students can no longer see it. Its published history is preserved."
            : ""
        }
        confirmLabel={pendingAction?.label ?? "Confirm"}
        loading={actionLoading}
        danger={pendingAction?.nextStatus === "archived"}
        onConfirm={() => void handleStatusChange()}
        onCancel={() => setPendingAction(null)}
      />

      <ImportExportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={refreshAll}
      />
    </div>
  );
}
