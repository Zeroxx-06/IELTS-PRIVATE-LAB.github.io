import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Ban, CheckCircle2, EyeOff, XCircle } from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ErrorState } from "../../components/ui/ErrorState";
import { Spinner } from "../../components/ui/Spinner";
import { fetchAttemptReview } from "../../lib/listening/api";
import type { AttemptReview } from "../../types/listening";

/**
 * Results and review — Stage 5.
 *
 * Everything shown comes from the SECURITY DEFINER review RPC: the raw score,
 * part-wise performance, the band (only when a conversion table version is
 * configured) and per-unit review data — correct answers only when the test
 * configuration permits review and the attempt is submitted.
 */
export default function AttemptResultsPage() {
  usePageTitle("Listening — results");
  const { attemptId = "" } = useParams();
  const [review, setReview] = useState<AttemptReview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setReview(null);
    setError(null);
    fetchAttemptReview(attemptId).then((res) => {
      if (!alive) return;
      if (res.ok) setReview(res.data);
      else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [attemptId]);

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
  if (!review) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  const summary = review.result_summary;
  const total = review.total_marks ?? 0;
  const raw = review.raw_score ?? 0;
  const percent = total > 0 ? Math.round((raw / total) * 100) : 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link to="/listening" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Listening
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
          {review.status === "submitted" ? "Your results" : "Attempt closed"}
        </h1>
        <Badge variant={review.status === "submitted" ? "success" : "warning"}>
          {review.status}
        </Badge>
      </div>

      {review.status === "submitted" ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <p className="text-xs uppercase tracking-wide text-text-secondary">Raw score</p>
              <p className="text-4xl font-bold text-text-primary">
                {raw}
                <span className="text-lg text-text-secondary">/{total}</span>
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-text-secondary">Percentage</p>
              <p className="text-2xl font-semibold text-text-primary">{percent}%</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-text-secondary">Listening band</p>
              {review.band_score != null ? (
                <p className="text-2xl font-semibold text-accent">
                  {review.band_score.toFixed(1)}
                  <span className="ml-2 text-xs text-text-secondary">
                    conversion table v{review.band_table_version}
                  </span>
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-sm text-text-secondary">
                  <Ban className="h-4 w-4" aria-hidden="true" />
                  Band unavailable — no verified conversion table is configured for
                  this test format.
                </p>
              )}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-5 text-sm text-text-secondary">
          The attempt expired before submission, so no score was calculated.
          Your answers below are kept for reference.
        </Card>
      )}

      {summary ? (
        <section aria-labelledby="partwise-heading" className="flex flex-col gap-3">
          <h2 id="partwise-heading" className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
            Part-wise performance
          </h2>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-80 border-collapse text-sm">
              <thead>
                <tr className="bg-panel-secondary text-left text-xs uppercase tracking-wide text-text-secondary">
                  <th scope="col" className="px-3 py-2">Part</th>
                  <th scope="col" className="px-3 py-2">Correct</th>
                  <th scope="col" className="px-3 py-2">Out of</th>
                  <th scope="col" className="px-3 py-2">Performance</th>
                </tr>
              </thead>
              <tbody>
                {summary.by_part.map((part, index) => (
                  <tr key={index} className="border-t border-border">
                    <td className="px-3 py-2 text-text-primary">Part {index + 1}</td>
                    <td className="px-3 py-2 text-text-primary">{part.correct}</td>
                    <td className="px-3 py-2 text-text-secondary">{part.total}</td>
                    <td className="px-3 py-2">
                      <div className="h-2 w-full min-w-24 rounded-full bg-panel-secondary" role="presentation">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${part.total ? (part.correct / part.total) * 100 : 0}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-secondary">
            Correct {summary.correct} · incorrect {summary.incorrect} · unanswered{" "}
            {summary.unanswered}
          </p>
        </section>
      ) : null}

      <section aria-labelledby="review-heading" className="flex flex-col gap-3">
        <h2 id="review-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-secondary">
          <EyeOff className="h-4 w-4" aria-hidden="true" />
          Answer review
        </h2>
        {!review.review_available ? (
          <Card className="p-5 text-sm text-text-secondary">
            {review.status === "submitted"
              ? "Answer review for this test is restricted to the owner/admin. You can see your own answers below, without the correct answers."
              : "Review opens only after a successful submission."}
          </Card>
        ) : null}
        <ul className="flex flex-col gap-2">
          {review.items.map((item) => (
            <li key={`${item.question_id}-${item.number}`}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent/15 px-2 text-xs font-semibold text-accent">
                    {item.number}
                  </span>
                  <span className="text-sm text-text-primary">{item.prompt || "(question)"}</span>
                  {item.is_correct === true ? (
                    <CheckCircle2 className="h-4 w-4 text-success" aria-label="Correct" />
                  ) : item.is_correct === false ? (
                    item.student_response
                      ? <XCircle className="h-4 w-4 text-error" aria-label="Incorrect" />
                      : <Ban className="h-4 w-4 text-text-muted" aria-label="Unanswered" />
                  ) : null}
                </div>
                <dl className="mt-2 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                  <div className="flex gap-2">
                    <dt className="text-text-secondary">Your answer:</dt>
                    <dd className={item.is_correct === false ? "text-error" : "text-text-primary"}>
                      {item.student_response ?? "—"}
                    </dd>
                  </div>
                  {item.correct_answer != null ? (
                    <div className="flex gap-2">
                      <dt className="text-text-secondary">Correct:</dt>
                      <dd className="text-success">{item.correct_answer}</dd>
                    </div>
                  ) : null}
                </dl>
                {item.explanation ? (
                  <p className="mt-2 rounded-md bg-panel-secondary p-2 text-xs text-text-secondary">
                    {item.explanation}
                  </p>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
