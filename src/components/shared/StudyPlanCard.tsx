import { useState } from "react";
import { CalendarDays, CheckCircle2, Circle, RotateCcw } from "lucide-react";
import { cn } from "../../utils/cn";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/Card";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { EmptyState } from "../ui/EmptyState";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/useToast";

interface PlanTask {
  id: string;
  title: string;
  detail: string;
  durationMinutes: number;
  done: boolean;
}

const INITIAL_TASKS: PlanTask[] = [
  {
    id: "listening-section-2",
    title: "Listening — Section 2",
    detail: "Note completion practice",
    durationMinutes: 25,
    done: false,
  },
  {
    id: "reading-passage-1",
    title: "Reading — Passage 1",
    detail: "Skimming and scanning drill",
    durationMinutes: 30,
    done: false,
  },
  {
    id: "writing-task-2",
    title: "Writing — Task 2",
    detail: "Opinion essay outline",
    durationMinutes: 40,
    done: false,
  },
];

/**
 * Today's study plan with interactive completion checkboxes. The state is
 * an honest LOCAL demonstration state — nothing is saved to Supabase yet.
 */
export function StudyPlanCard() {
  const [tasks, setTasks] = useState<PlanTask[]>(INITIAL_TASKS);
  const [activeTab, setActiveTab] = useState("today");
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const { showToast } = useToast();

  const completedCount = tasks.filter((task) => task.done).length;

  const toggleTask = (id: string) => {
    const target = tasks.find((task) => task.id === id);
    if (!target) {
      return;
    }
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    );
    if (!target.done) {
      showToast({
        kind: "success",
        title: "Session marked complete",
        description:
          "Local demonstration state — nothing is saved to the database yet.",
      });
    }
  };

  const resetTasks = () => {
    setTasks(INITIAL_TASKS.map((task) => ({ ...task, done: false })));
    setResetDialogOpen(false);
    showToast({
      kind: "info",
      title: "Demonstration plan reset",
      description: "All completion checkboxes were cleared locally.",
    });
  };

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Today's study plan</CardTitle>
            <CardDescription>
              A demonstration schedule you can tick off — it resets on reload
              and is not stored anywhere.
            </CardDescription>
          </div>
          <Badge variant="warning">Local demo state</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs
          tabs={[
            { id: "today", label: "Today" },
            { id: "week", label: "This week" },
          ]}
          activeId={activeTab}
          onChange={setActiveTab}
          ariaLabel="Study plan period"
        />

        {activeTab === "today" ? (
          <div
            role="tabpanel"
            id="panel-today"
            aria-labelledby="tab-today"
            className="mt-4"
          >
            <ul className="space-y-2">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className={cn(
                    "flex items-start gap-3 rounded-md border px-3.5 py-3 transition-colors duration-150",
                    task.done
                      ? "border-accent/25 bg-accent-soft"
                      : "border-border bg-panel-secondary",
                  )}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={task.done}
                    aria-label={`${task.title} — mark as ${
                      task.done ? "not completed" : "completed"
                    }`}
                    onClick={() => toggleTask(task.id)}
                    className="mt-0.5 shrink-0 rounded-sm"
                  >
                    {task.done ? (
                      <CheckCircle2
                        className="h-5 w-5 text-accent"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-5 w-5 text-text-muted transition-colors hover:text-text-secondary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        task.done
                          ? "text-text-secondary line-through"
                          : "text-text-primary",
                      )}
                    >
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {task.detail} · about {task.durationMinutes} minutes
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-text-secondary tabular-nums">
                {completedCount} of {tasks.length} sessions completed
              </p>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                }
                onClick={() => setResetDialogOpen(true)}
              >
                Reset demonstration tasks
              </Button>
            </div>
          </div>
        ) : (
          <div
            role="tabpanel"
            id="panel-week"
            aria-labelledby="tab-week"
            className="mt-4"
          >
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title="The weekly planner arrives in Stage 9"
              description="Weekly schedules, repetition planning and the full study planner are built in Stage 9. Today's demonstration tasks are on the Today tab."
            />
          </div>
        )}
      </CardContent>

      <ConfirmationDialog
        open={resetDialogOpen}
        title="Reset demonstration tasks?"
        message="This clears the completed checkboxes in this local preview. Nothing is stored in a database, so nothing else changes."
        confirmLabel="Reset"
        onConfirm={resetTasks}
        onCancel={() => setResetDialogOpen(false)}
      />
    </Card>
  );
}
