/**
 * Question editor — Stage 4 (create + edit).
 *
 * Create mode: choose test type, module and question type, then fill the
 * type-specific editor. The record is saved as a DRAFT.
 * Edit mode: the type identity (test type / module / question type) is
 * FIXED after creation — the database column grants refuse changes — and
 * editing a published question versions it automatically in the database.
 *
 * Guards: field validation on save, unsaved-changes protection (beforeunload
 * + confirmed cancel), keyboard-accessible fields and clear error messages.
 */

import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { Modal } from "../../components/ui/Modal";
import { ErrorState } from "../../components/ui/ErrorState";
import { Skeleton } from "../../components/ui/Skeleton";
import { Badge } from "../../components/ui/Badge";
import { useToast } from "../../components/ui/useToast";
import {
  createQuestionDraft,
  createQuestionGroup,
  fetchQuestion,
  listPassages,
  listQuestionGroups,
  updateQuestion,
  type QuestionDetail,
} from "../../lib/question-bank/api";
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  MODULES,
  MODULE_LABELS,
  QUESTION_TYPES,
  SECTION_NUMBERS,
  STATUS_LABELS,
  TEST_TYPES,
  TEST_TYPE_LABELS,
  typesForModule,
} from "../../lib/question-bank/constants";
import {
  initialContentFor,
  QuestionContentEditor,
} from "../../components/question-bank/contentEditors";
import {
  AnswerKeyEditor,
  initialAnswerFor,
} from "../../components/question-bank/AnswerKeyEditor";
import { validateQuestionDraft } from "../../lib/question-bank/validation";
import type {
  AnswerKeyInput,
  Difficulty,
  FieldErrors,
  IeltsModule,
  IeltsTestType,
  PassageRow,
  QuestionContent,
  QuestionGroupRow,
  QuestionType,
} from "../../types/questionBank";

interface EditorState {
  title: string;
  description: string;
  test_type: IeltsTestType;
  module: IeltsModule;
  question_type: QuestionType;
  section_number: number | "";
  instructions: string;
  passage_id: string | "";
  group_id: string | "";
  difficulty: Difficulty;
  estimated_duration: number | "";
  content: QuestionContent;
  answer: AnswerKeyInput;
  explanation: string;
}

function freshEditorState(): EditorState {
  const module: IeltsModule = "reading";
  const questionType: QuestionType = "tfng";
  return {
    title: "",
    description: "",
    test_type: "academic",
    module,
    question_type: questionType,
    section_number: "",
    instructions: "",
    passage_id: "",
    group_id: "",
    difficulty: "medium",
    estimated_duration: "",
    content: initialContentFor(questionType),
    answer: initialAnswerFor(questionType, initialContentFor(questionType)),
    explanation: "",
  };
}

export default function QuestionEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const isEdit = typeof id === "string" && id !== "";
  usePageTitle(isEdit ? "Edit question" : "New question");

  const [state, setState] = useState<EditorState>(freshEditorState);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [existing, setExisting] = useState<QuestionDetail | null>(null);

  const [passages, setPassages] = useState<PassageRow[]>([]);
  const [groups, setGroups] = useState<QuestionGroupRow[]>([]);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupInstructions, setGroupInstructions] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const patch = useCallback((next: Partial<EditorState>) => {
    setState((current) => ({ ...current, ...next }));
    setDirty(true);
  }, []);

  // Load the existing question in edit mode.
  useEffect(() => {
    if (!isEdit) {
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    void (async () => {
      const result = await fetchQuestion(id as string);
      if (!active) {
        return;
      }
      if (!result.ok) {
        setLoadError(result.error);
        setLoading(false);
        return;
      }
      const detail = result.data;
      setExisting(detail);
      setState({
        title: detail.question.title,
        description: detail.question.description ?? "",
        test_type: detail.question.test_type,
        module: detail.question.module,
        question_type: detail.question.question_type,
        section_number: detail.question.section_number ?? "",
        instructions: detail.question.instructions ?? "",
        passage_id: detail.question.passage_id ?? "",
        group_id: detail.question.group_id ?? "",
        difficulty: detail.question.difficulty,
        estimated_duration: detail.question.estimated_duration_seconds ?? "",
        content: detail.question.content,
        answer: detail.answer?.answer ?? null,
        explanation: detail.answer?.explanation ?? "",
      });
      setDirty(false);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [isEdit, id]);

  // Reference data for the passage/group selectors.
  useEffect(() => {
    if (!["listening", "reading"].includes(state.module)) {
      setPassages([]);
      setGroups([]);
      return;
    }
    let active = true;
    void (async () => {
      const [passageResult, groupResult] = await Promise.all([
        listPassages({
          page: 1,
          pageSize: 100,
          module: state.module === "listening" || state.module === "reading" ? state.module : null,
          testType: state.test_type,
        }),
        listQuestionGroups(
          state.module === "listening" || state.module === "reading" ? state.module : "reading",
          state.test_type,
        ),
      ]);
      if (!active) {
        return;
      }
      if (passageResult.ok) {
        setPassages(passageResult.data.items);
      } else {
        setPassages([]);
      }
      if (groupResult.ok) {
        setGroups(groupResult.data);
      } else {
        setGroups([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [state.module, state.test_type]);

  // Unsaved-changes protection: warn before closing/reloading the tab.
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const changeModule = (module: IeltsModule) => {
    if (module === state.module) {
      return;
    }
    const allowed = typesForModule(module);
    const nextType = allowed.includes(state.question_type)
      ? state.question_type
      : allowed[0];
    const content = initialContentFor(nextType);
    setState((current) => ({
      ...current,
      module,
      question_type: nextType,
      content,
      answer: initialAnswerFor(nextType, content),
      passage_id: "",
      group_id: "",
    }));
    setDirty(true);
  };

  const changeQuestionType = (questionType: QuestionType) => {
    const content = initialContentFor(questionType);
    setState((current) => ({
      ...current,
      question_type: questionType,
      content,
      answer: initialAnswerFor(questionType, content),
    }));
    setDirty(true);
  };

  const buildDraftInput = () => ({
    title: state.title,
    description: state.description.trim() === "" ? null : state.description,
    test_type: state.test_type,
    module: state.module,
    section_number: state.section_number === "" ? null : state.section_number,
    question_type: state.question_type,
    instructions: state.instructions.trim() === "" ? null : state.instructions,
    content: state.content,
    passage_id: ["listening", "reading"].includes(state.module) && state.passage_id !== ""
      ? state.passage_id
      : null,
    group_id: ["listening", "reading"].includes(state.module) && state.group_id !== ""
      ? state.group_id
      : null,
    difficulty: state.difficulty,
    estimated_duration_seconds:
      state.estimated_duration === "" ? null : state.estimated_duration,
    answer: state.answer,
    explanation: state.explanation.trim() === "" ? null : state.explanation,
  });

  const handleSave = async () => {
    const draft = buildDraftInput();
    const validationErrors = validateQuestionDraft(draft, { requireAnswerKey: false });
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      showToast({
        kind: "error",
        title: "The content is not valid yet",
        description: "Fix the highlighted fields and save again.",
      });
      return;
    }
    setSaving(true);
    const result = isEdit
      ? await updateQuestion(id as string, draft)
      : await createQuestionDraft(draft);
    setSaving(false);
    if (!result.ok) {
      showToast({ kind: "error", title: "Could not save", description: result.error });
      return;
    }
    setDirty(false);
    showToast({
      kind: "success",
      title: isEdit ? "Changes saved" : "Draft created",
      description:
        existing && existing.question.status === "published"
          ? "The published question was edited — a new version snapshot was stored."
          : result.data.title,
    });
    if (isEdit) {
      navigate(`/admin/question-bank/${result.data.id}`);
    } else {
      navigate(`/admin/question-bank/${result.data.id}`);
    }
  };

  const handleCancel = () => {
    if (dirty) {
      setConfirmCancel(true);
      return;
    }
    navigateToBank();
  };

  const navigateToBank = () => {
    navigate(isEdit && id ? `/admin/question-bank/${id}` : "/admin/question-bank");
  };

  const handleCreateGroup = async () => {
    if (groupTitle.trim() === "") {
      return;
    }
    setCreatingGroup(true);
    const result = await createQuestionGroup({
      title: groupTitle,
      instructions: groupInstructions.trim() === "" ? null : groupInstructions,
      module: state.module === "listening" ? "listening" : "reading",
      test_type: state.test_type,
      passage_id: state.passage_id !== "" ? state.passage_id : null,
    });
    setCreatingGroup(false);
    if (!result.ok) {
      showToast({ kind: "error", title: "Could not create the group", description: result.error });
      return;
    }
    setGroups((current) =>
      [...current, result.data].sort((a, b) => a.title.localeCompare(b.title)),
    );
    patch({ group_id: result.data.id });
    setGroupModalOpen(false);
    setGroupTitle("");
    setGroupInstructions("");
    showToast({
      kind: "success",
      title: "Group created",
      description: result.data.title,
    });
  };

  const meta = QUESTION_TYPES[state.question_type];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title={isEdit ? "Edit question" : "New question"} />
        <Card>
          <CardContent className="space-y-4 pt-5">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-10 w-1/2" label="Loading question" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <PageHeader title={isEdit ? "Edit question" : "New question"} />
        <ErrorState description={loadError} onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? "Edit question" : "New question"}
        description={
          isEdit
            ? "Changes are saved through the database. Editing published content stores a new version — the previous version is never destroyed."
            : "The record is saved as a draft. Publish it from its details page once the content and the answer key are complete."
        }
        actions={
          <Button
            variant="ghost"
            onClick={handleCancel}
            leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          >
            Back
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Metadata */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Metadata</CardTitle>
            <CardDescription>
              {isEdit
                ? "The type identity is fixed after creation."
                : "Choose where this content belongs."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label="Title"
              required
              value={state.title}
              onChange={(event) => patch({ title: event.target.value })}
              error={errors.title}
              helperText="A short internal name, for example “Coffee history — T/F/NG set”."
            />
            <Input
              label="Description (optional)"
              value={state.description}
              onChange={(event) => patch({ description: event.target.value })}
              error={errors.description}
            />
            <Select
              label="Test type"
              required
              value={state.test_type}
              disabled={isEdit}
              onChange={(event) =>
                patch({ test_type: event.target.value as IeltsTestType })
              }
              error={errors.test_type}
              helperText={isEdit ? "Fixed after creation." : undefined}
            >
              {TEST_TYPES.map((testType) => (
                <option key={testType} value={testType}>
                  {TEST_TYPE_LABELS[testType]}
                </option>
              ))}
            </Select>
            <Select
              label="Module"
              required
              value={state.module}
              disabled={isEdit}
              onChange={(event) => changeModule(event.target.value as IeltsModule)}
              error={errors.module}
              helperText={isEdit ? "Fixed after creation." : undefined}
            >
              {MODULES.map((module) => (
                <option key={module} value={module}>
                  {MODULE_LABELS[module]}
                </option>
              ))}
            </Select>
            <Select
              label="Question type"
              required
              value={state.question_type}
              disabled={isEdit}
              onChange={(event) => changeQuestionType(event.target.value as QuestionType)}
              error={errors.question_type}
              helperText={
                isEdit
                  ? "Fixed after creation."
                  : "Changing the type resets the question body."
              }
            >
              {typesForModule(state.module).map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPES[type].label}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-2 gap-4">
              <Select
                label="Section"
                value={state.section_number === "" ? "" : String(state.section_number)}
                onChange={(event) =>
                  patch({
                    section_number:
                      event.target.value === "" ? "" : Number(event.target.value),
                  })
                }
                error={errors.section_number}
              >
                <option value="">Not set</option>
                {SECTION_NUMBERS.map((section) => (
                  <option key={section} value={section}>
                    Section {section}
                  </option>
                ))}
              </Select>
              <Select
                label="Difficulty"
                required
                value={state.difficulty}
                onChange={(event) =>
                  patch({ difficulty: event.target.value as Difficulty })
                }
                error={errors.difficulty}
              >
                {DIFFICULTIES.map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {DIFFICULTY_LABELS[difficulty]}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              label="Estimated duration (seconds, optional)"
              type="number"
              min={1}
              max={7200}
              value={state.estimated_duration === "" ? "" : state.estimated_duration}
              onChange={(event) =>
                patch({
                  estimated_duration:
                    event.target.value === "" ? "" : event.target.valueAsNumber,
                })
              }
              error={errors.estimated_duration_seconds}
            />

            {["listening", "reading"].includes(state.module) ? (
              <>
                <Select
                  label="Passage (optional)"
                  value={state.passage_id}
                  onChange={(event) => patch({ passage_id: event.target.value })}
                  error={errors.passage_id}
                  helperText="Link the shared passage this question belongs to."
                >
                  <option value="">No passage</option>
                  {passages.map((passage) => (
                    <option key={passage.id} value={passage.id}>
                      {passage.title} ({STATUS_LABELS[passage.status]})
                    </option>
                  ))}
                </Select>
                <div>
                  <Select
                    label="Question group (optional)"
                    value={state.group_id}
                    onChange={(event) => patch({ group_id: event.target.value })}
                    error={errors.group_id}
                    helperText="Groups share instructions, for example “Questions 1-5”."
                  >
                    <option value="">No group</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.title}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent underline-offset-2 hover:underline"
                    onClick={() => setGroupModalOpen(true)}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Create a new group
                  </button>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        {/* Content + answer key */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{meta?.label ?? "Content"}</CardTitle>
              <CardDescription>{meta?.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                label="Instructions (optional)"
                value={state.instructions}
                onChange={(event) => patch({ instructions: event.target.value })}
                error={errors.instructions}
                helperText="Shown to the student above the question."
                rows={2}
              />
              <div className="mt-4">
                <QuestionContentEditor
                  questionType={state.question_type}
                  content={state.content}
                  onChange={(content) => patch({ content })}
                  errors={errors}
                  testType={state.test_type}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Answer key</CardTitle>
              <CardDescription>
                Stored separately from the question and readable by owner/admin
                accounts only — students can never access it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AnswerKeyEditor
                questionType={state.question_type}
                content={state.content}
                answer={state.answer}
                onChange={(answer) => patch({ answer })}
                errors={errors}
              />
              {state.answer !== null ? (
                <Textarea
                  label="Explanation (optional)"
                  value={state.explanation}
                  onChange={(event) => patch({ explanation: event.target.value })}
                  error={errors.explanation}
                  helperText="Why the answer is correct — shown after future examination stages are built."
                  rows={3}
                />
              ) : null}
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isEdit && existing ? (
              <Badge variant="neutral">{STATUS_LABELS[existing.question.status]}</Badge>
            ) : null}
            <Button variant="ghost" onClick={handleCancel}>
              Cancel
            </Button>
            <Button variant="accent" loading={saving} onClick={() => void handleSave()}>
              {isEdit ? "Save changes" : "Create draft"}
            </Button>
          </div>
        </div>
      </div>

      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title="New question group"
        description="A group carries shared instructions, for example “Questions 1-5”."
      >
        <div className="space-y-4">
          <Input
            label="Group title"
            required
            value={groupTitle}
            onChange={(event) => setGroupTitle(event.target.value)}
            placeholder="Questions 1-5"
          />
          <Textarea
            label="Shared instructions (optional)"
            value={groupInstructions}
            onChange={(event) => setGroupInstructions(event.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={creatingGroup}
              onClick={() => void handleCreateGroup()}
            >
              Create group
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Discard unsaved changes?"
        description="You have unsaved changes. Leaving this page now discards them."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirmCancel(false);
              setDirty(false);
              navigateToBank();
            }}
          >
            Discard changes
          </Button>
        </div>
      </Modal>
    </div>
  );
}
