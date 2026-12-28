import { useNavigate } from "react-router-dom";
import { Hammer } from "lucide-react";
import { BUILD_STAGES } from "../../types/navigation";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";

export interface UnderConstructionPageProps {
  /** Human-readable module name shown as the page title. */
  moduleLabel: string;
  /** The stage that will build this module. */
  stage: number;
  description?: string;
}

/**
 * Honest placeholder page for modules that are not built yet. It states
 * exactly which stage will build the module and that nothing exists behind
 * the page yet — no fake data, no non-functional buttons.
 */
export function UnderConstructionPage({
  moduleLabel,
  stage,
  description,
}: UnderConstructionPageProps) {
  const navigate = useNavigate();
  const buildStage = BUILD_STAGES.find((entry) => entry.stage === stage);

  return (
    <div className="space-y-6">
      <PageHeader
        title={moduleLabel}
        description={
          description ??
          "This module is part of the build plan but has not been built yet."
        }
        actions={<Badge variant="accent">Stage {stage}</Badge>}
      />
      <div className="rounded-lg border border-border bg-panel">
        <EmptyState
          icon={<Hammer className="h-5 w-5" />}
          title="Not built yet"
          description={
            buildStage
              ? `${buildStage.description} Nothing exists behind this page yet — there is no data, no engine and no functionality to show here.`
              : `This module arrives in Stage ${stage}. Nothing exists behind this page yet.`
          }
          action={
            <Button
              variant="secondary"
              onClick={() => navigate("/")}
            >
              Back to Overview
            </Button>
          }
        />
      </div>
      <p className="text-xs text-text-muted">
        Stage {stage} of {BUILD_STAGES.length} — {buildStage?.title ?? "planned module"}.
      </p>
    </div>
  );
}
