import { ClipboardList, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";

export interface RecentActivityProps {
  /** The account's profile row — provides the one REAL activity entry. */
  createdAt: string | null;
}

function formatActivatedOn(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Recent activity — built only from real data. There is exactly one real
 * entry at this stage (the account becoming an approved member); practice
 * history arrives with the examination engine, so until the first test is
 * completed the section shows an honest empty state. No activity is ever
 * fabricated.
 */
export function RecentActivity({ createdAt }: RecentActivityProps) {
  return (
    <section aria-label="Recent activity">
      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>
            Your practice history builds up here as you complete tests.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {createdAt ? (
            <div className="flex items-start gap-3 rounded-md border border-border bg-panel-secondary px-4 py-3">
              <Sparkles
                className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-primary">
                  Welcome to your private workspace
                </p>
                <p className="mt-0.5 text-xs text-text-secondary">
                  Your approved account became active on{" "}
                  {formatActivatedOn(createdAt)}.
                </p>
              </div>
            </div>
          ) : null}

          <div className="rounded-md border border-dashed border-border">
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="No completed tests yet"
              description="Your examination history will appear here after your first test. Practice results are added by the examination engine in a future stage."
            />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
