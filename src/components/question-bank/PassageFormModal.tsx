/**
 * Passage create/edit modal — Stage 4.
 *
 * Passages are shared Reading/Listening content. The module and test type
 * are FIXED after creation (the database column grants refuse changes), so
 * the edit form disables them and says why. Storage uploads are a later
 * stage — the audio reference is a plain identifier for now.
 */

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type {
  FieldErrors,
  PassageDraftInput,
  PassageRow,
} from "../../types/questionBank";
import {
  MODULE_LABELS,
  TEST_TYPES,
  TEST_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import {
  createPassageDraft,
  updatePassage,
} from "../../lib/question-bank/api";
import { validatePassageDraft } from "../../lib/question-bank/validation";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Textarea } from "../ui/Textarea";
import { useToast } from "../ui/useToast";

export interface PassageFormModalProps {
  open: boolean;
  /** Existing passage to edit, or null to create a new draft. */
  passage: PassageRow | null;
  onClose: () => void;
  onSaved: (passage: PassageRow) => void;
}

function emptyDraft(): PassageDraftInput {
  return {
    title: "",
    description: null,
    module: "reading",
    test_type: "academic",
    instructions: null,
    content: { paragraphs: [{ label: "A", text: "" }] },
  };
}

function draftFromRow(row: PassageRow): PassageDraftInput {
  return {
    title: row.title,
    description: row.description,
    module: row.module,
    test_type: row.test_type,
    instructions: row.instructions,
    content: row.content,
  };
}

export function PassageFormModal({
  open,
  passage,
  onClose,
  onSaved,
}: PassageFormModalProps) {
  const { showToast } = useToast();
  const isEdit = passage !== null;

  const [draft, setDraft] = useState<PassageDraftInput>(emptyDraft);
  const [useParagraphs, setUseParagraphs] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const next = passage ? draftFromRow(passage) : emptyDraft();
    setDraft(next);
    setUseParagraphs(
      Array.isArray(next.content.paragraphs) && next.content.paragraphs.length > 0,
    );
    setErrors({});
    setFormError(null);
  }, [open, passage]);

  const patch = (next: Partial<PassageDraftInput>) => {
    setDraft((current) => ({ ...current, ...next }));
  };

  const handleSave = async () => {
    const validationErrors = validatePassageDraft(draft);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }
    setSaving(true);
    setFormError(null);
    const result = isEdit
      ? await updatePassage(passage.id, draft)
      : await createPassageDraft(draft);
    setSaving(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    showToast({
      kind: "success",
      title: isEdit ? "Passage saved" : "Passage created",
      description: result.data.title,
    });
    onSaved(result.data);
    onClose();
  };

  const paragraphs = draft.content.paragraphs ?? [];

  const setParagraph = (index: number, changes: { label?: string; text?: string }) => {
    const next = paragraphs.map((paragraph, i) =>
      i === index ? { ...paragraph, ...changes } : paragraph,
    );
    patch({ content: { ...draft.content, paragraphs: next } });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit passage" : "New passage"}
      description={
        isEdit
          ? "Edits save as a new version when the passage is published."
          : "New passages are saved as drafts — publish them from the list."
      }
      className="max-w-2xl"
    >
      <div className="space-y-4">
        <Input
          label="Title"
          required
          value={draft.title}
          onChange={(event) => patch({ title: event.target.value })}
          error={errors.title}
        />
        <Input
          label="Description (optional)"
          value={draft.description ?? ""}
          onChange={(event) =>
            patch({ description: event.target.value || null })
          }
          error={errors.description}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Module"
            value={draft.module}
            disabled={isEdit}
            onChange={(event) =>
              patch({ module: event.target.value as "listening" | "reading" })
            }
            error={errors.module}
            helperText={isEdit ? "The module is fixed after creation." : undefined}
          >
            <option value="reading">{MODULE_LABELS.reading}</option>
            <option value="listening">{MODULE_LABELS.listening}</option>
          </Select>
          <Select
            label="Test type"
            value={draft.test_type}
            disabled={isEdit}
            onChange={(event) =>
              patch({ test_type: event.target.value as "academic" | "general_training" })
            }
            error={errors.test_type}
            helperText={isEdit ? "The test type is fixed after creation." : undefined}
          >
            {TEST_TYPES.map((testType) => (
              <option key={testType} value={testType}>
                {TEST_TYPE_LABELS[testType]}
              </option>
            ))}
          </Select>
        </div>
        <Textarea
          label="Instructions (optional)"
          value={draft.instructions ?? ""}
          onChange={(event) => patch({ instructions: event.target.value || null })}
          error={errors.instructions}
          rows={2}
        />

        <div className="rounded-md border border-border bg-panel-secondary p-3">
          <div className="flex items-center gap-3">
            <p className="text-sm font-medium text-text-primary">Passage text</p>
            <div className="ml-auto flex gap-2">
              <Button
                variant={useParagraphs ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setUseParagraphs(true)}
              >
                Labelled paragraphs
              </Button>
              <Button
                variant={!useParagraphs ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setUseParagraphs(false)}
              >
                Plain text
              </Button>
            </div>
          </div>

          {useParagraphs ? (
            <div className="mt-3 space-y-2">
              {paragraphs.map((paragraph, index) => (
                <div key={index} className="flex items-start gap-2">
                  <Input
                    value={paragraph.label ?? ""}
                    onChange={(event) => setParagraph(index, { label: event.target.value })}
                    placeholder="Label"
                    aria-label={`Paragraph ${index + 1} label`}
                    className="w-20 shrink-0"
                  />
                  <Textarea
                    value={paragraph.text}
                    onChange={(event) => setParagraph(index, { text: event.target.value })}
                    placeholder={`Paragraph ${index + 1} text`}
                    aria-label={`Paragraph ${index + 1} text`}
                    error={errors[`content.paragraphs.${index}`]}
                    rows={2}
                    className="flex-1"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      patch({
                        content: {
                          ...draft.content,
                          paragraphs: paragraphs.filter((_, i) => i !== index),
                        },
                      })
                    }
                    disabled={paragraphs.length <= 1}
                    aria-label={`Remove paragraph ${index + 1}`}
                    className="mt-0.5"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() =>
                  patch({
                    content: {
                      ...draft.content,
                      paragraphs: [...paragraphs, { label: "", text: "" }],
                    },
                  })
                }
              >
                Add paragraph
              </Button>
            </div>
          ) : (
            <div className="mt-3">
              <Textarea
                value={draft.content.text ?? ""}
                onChange={(event) =>
                  patch({ content: { ...draft.content, text: event.target.value } })
                }
                error={errors["content.text"]}
                aria-label="Passage text"
                rows={8}
              />
            </div>
          )}
          {errors.content ? (
            <p className="mt-2 text-xs text-error">{errors.content}</p>
          ) : null}
        </div>

        <Input
          label="Audio reference (optional, future stage)"
          value={draft.content.audio_ref ?? ""}
          onChange={(event) =>
            patch({
              content: { ...draft.content, audio_ref: event.target.value || undefined },
            })
          }
          error={errors["content.audio_ref"]}
          helperText="A short identifier for the future listening audio; file uploads arrive in a later stage."
        />

        {formError ? <p className="text-sm text-error">{formError}</p> : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" loading={saving} onClick={() => void handleSave()}>
            {isEdit ? "Save changes" : "Create draft passage"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
