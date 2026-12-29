import { BUILD_STAGES } from "../../types/navigation";
import { cn } from "../../utils/cn";
import { Badge } from "../ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/Card";

/** The current stage of the platform — used to highlight the build plan. */
const CURRENT_STAGE = 4;

/**
 * The real 13-stage build plan of the private platform. This is project
 * information, not feature data: Stage 3 is current, earlier stages are
 * shipped and later stages are pending and clearly marked.
 */
export function BuildPlanCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Build plan</CardTitle>
        <CardDescription>
          All 13 milestones of the private platform. Stages 1-3 (foundation,
          security, dashboard and personal data) are shipped, Stage 4 (the
          question bank and content management) is current, and every later
          module is pending and honestly marked.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 sm:grid-cols-2">
          {BUILD_STAGES.map((stage) => {
            const isCurrent = stage.stage === CURRENT_STAGE;
            const isShipped = stage.stage < CURRENT_STAGE;
            return (
              <li
                key={stage.stage}
                className={cn(
                  "flex items-start gap-3 rounded-md border px-3.5 py-3",
                  isCurrent
                    ? "border-accent/30 bg-accent-soft"
                    : "border-border bg-panel-secondary",
                )}
              >
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-sm border text-xs font-semibold tabular-nums",
                    isCurrent
                      ? "border-accent/40 text-accent"
                      : "border-border text-text-secondary",
                  )}
                  aria-hidden="true"
                >
                  {stage.stage}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        isCurrent ? "text-accent" : "text-text-primary",
                      )}
                    >
                      Stage {stage.stage} — {stage.title}
                    </p>
                    <Badge
                      variant={
                        isCurrent
                          ? "accent"
                          : isShipped
                            ? "success"
                            : "neutral"
                      }
                      className="px-1.5 text-[10px]"
                    >
                      {isCurrent ? "Current" : isShipped ? "Shipped" : "Pending"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-text-secondary">
                    {stage.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
