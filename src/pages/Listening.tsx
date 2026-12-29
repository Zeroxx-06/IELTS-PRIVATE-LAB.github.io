import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Headphones, ListChecks, RefreshCw } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { PageHeader } from "../components/ui/PageHeader";
import { Spinner } from "../components/ui/Spinner";
import {
  listMyListeningAttempts,
  listPublishedListeningTests,
} from "../lib/listening/api";
import { formatDuration } from "../lib/listening/scoring";
import { DEFAULT_DURATION_SECONDS } from "../lib/listening/constants";
import type {
  ListeningAttemptListEntry,
  ListeningTestRow,
} from "../types/listening";

/**
 * Listening home — Stage 5.
 *
 * Real database content only: published tests and the student's own attempt
 * history. No fake statistics anywhere.
 */
export default function Listening() {
  usePageTitle("Listening");
  const [tests, setTests] = useState<ListeningTestRow[] | null>(null);
  const [attempts, setAttempts] = useState<ListeningAttemptListEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);

  const load = useCallback(async () => {
    setReloading(true);
    setError(null);
    const [t, a] = await Promise.all([
      listPublishedListeningTests(),
      listMyListeningAttempts(),
    ]);
    if (!t.ok) {
      setError(t.error);
      setTests(null);
    } else {
      setTests(t.data);
    }
    if (!a.ok) {
      setError((prev) => prev ?? a.error);
      setAttempts(null);
    } else {
      setAttempts(a.data.items);
    }
    setReloading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const inProgress = (attempts ?? []).filter((a) => a.status === "in_progress");

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        title="Listening"
        description="Practice sessions and full simulated examinations built on your private question bank."
        actions={
          <Button variant="ghost" onClick={() => void load()} disabled={reloading}>
            <RefreshCw className={reloading ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error ? <ErrorState description={error} /> : null}

      {inProgress.length > 0 ? (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-text-primary">Continue where you left off</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {inProgress.map((attempt) => (
              <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-panel-secondary px-3 py-2">
                <span className="text-sm text-text-primary">
                  {attempt.test_title ?? "Listening test"}
                  <Badge className="ml-2" variant="neutral">in progress</Badge>
                </span>
                <Link to={`/listening/attempt/${attempt.id}/run`}>
                  <Button variant="secondary">Resume</Button>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section aria-labelledby="listening-tests-heading" className="flex flex-col gap-3">
        <h2 id="listening-tests-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-secondary">
          <Headphones className="h-4 w-4" aria-hidden="true" />
          Available tests
        </h2>
        {tests === null && !error ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : tests !== null && tests.length === 0 ? (
          <EmptyState
            icon={<Headphones className="h-5 w-5" aria-hidden="true" />}
            title="No listening tests published yet"
            description="When the owner publishes a listening test it appears here. Everything is loaded from your private question bank."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {(tests ?? []).map((test) => (
              <li key={test.id}>
                <Card className="flex h-full flex-col gap-2 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-text-primary">{test.title}</h3>
                    <Badge variant="neutral">
                      {test.test_type === "academic" ? "Academic" : "General Training"}
                    </Badge>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Listening content is shared between Academic and General Training.
                  </p>
                  {test.description ? (
                    <p className="text-sm text-text-secondary">{test.description}</p>
                  ) : null}
                  <p className="text-xs text-text-secondary">
                    Duration: {formatDuration(test.default_duration_seconds)} · approx.{" "}
                    {Math.round(test.default_duration_seconds / DEFAULT_DURATION_SECONDS * 40) || 40} marks scale
                  </p>
                  <div className="mt-auto pt-2">
                    <Link to={`/listening/${test.id}`}>
                      <Button>Test info &amp; start</Button>
                    </Link>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="listening-attempts-heading" className="flex flex-col gap-3">
        <h2 id="listening-attempts-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-secondary">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          Your previous attempts
        </h2>
        {attempts === null && !error ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : attempts !== null && attempts.length === 0 ? (
          <EmptyState
            icon={<ListChecks className="h-5 w-5" aria-hidden="true" />}
            title="No completed tests yet"
            description="Start your first listening session above. Every attempt is saved and scored on the server."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-96 border-collapse text-sm">
              <thead>
                <tr className="bg-panel-secondary text-left text-xs uppercase tracking-wide text-text-secondary">
                  <th scope="col" className="px-3 py-2">Test</th>
                  <th scope="col" className="px-3 py-2">Mode</th>
                  <th scope="col" className="px-3 py-2">Started</th>
                  <th scope="col" className="px-3 py-2">Status</th>
                  <th scope="col" className="px-3 py-2">Score</th>
                  <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(attempts ?? []).map((attempt) => (
                  <tr key={attempt.id} className="border-t border-border">
                    <td className="px-3 py-2 text-text-primary">{attempt.test_title ?? "—"}</td>
                    <td className="px-3 py-2 text-text-secondary">{attempt.mode}</td>
                    <td className="px-3 py-2 text-text-secondary">
                      {new Date(attempt.started_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={attempt.status === "submitted" ? "success" : attempt.status === "in_progress" ? "neutral" : "warning"}>
                        {attempt.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-text-primary">
                      {attempt.status === "submitted" && attempt.raw_score != null
                        ? `${attempt.raw_score}/${attempt.total_marks ?? "?"}`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        to={`/listening/attempt/${attempt.id}${attempt.status === "in_progress" ? "/run" : ""}`}
                        className="text-xs font-medium text-accent underline-offset-2 hover:underline"
                      >
                        {attempt.status === "in_progress" ? "Resume" : "Results"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
