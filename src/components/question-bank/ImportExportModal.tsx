/**
 * Import/export modal — Stage 4.
 *
 * EXPORT: assembles a full owner/admin backup (including the protected
 * answer keys — this is an owner/admin-only operation by RLS) and downloads
 * it as JSON.
 *
 * IMPORT: reads a JSON file in the documented "items" format, validates and
 * previews every item (invalid items and duplicates are shown BEFORE
 * anything is saved), and requires explicit confirmation. Import always
 * creates DRAFTS — nothing is published automatically.
 */

import { useRef, useState, type ChangeEvent } from "react";
import { Download, FileUp } from "lucide-react";
import {
  exportBank,
  fetchImportKeys,
  importDraftItems,
} from "../../lib/question-bank/api";
import {
  collectImportKeys,
  exportFileName,
  parseImportPayload,
  previewImport,
  serializeExport,
  type ImportPreviewRow,
} from "../../lib/question-bank/importExport";
import { MODULE_LABELS, QUESTION_TYPES } from "../../lib/question-bank/constants";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Badge } from "../ui/Badge";
import { Tabs } from "../ui/Tabs";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { useToast } from "../ui/useToast";

export interface ImportExportModalProps {
  open: boolean;
  onClose: () => void;
  /** Called after a successful import so the list and stats refresh. */
  onImported: () => void;
}

type TabId = "export" | "import";

export function ImportExportModal({
  open,
  onClose,
  onImported,
}: ImportExportModalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabId>("export");

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStage, setImportStage] = useState<"pick" | "preview" | "done">("pick");
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [pendingItems, setPendingItems] = useState<number>(0);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [resultSummary, setResultSummary] = useState<{
    imported: number;
    skippedDuplicates: number;
    failures: { title: string; error: string }[];
  } | null>(null);

  const reset = () => {
    setTab("export");
    setExportError(null);
    setImportStage("pick");
    setImportFileName(null);
    setPreviewRows([]);
    setPendingItems(0);
    setImportError(null);
    setResultSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    const result = await exportBank();
    setExporting(false);
    if (!result.ok) {
      setExportError(result.error);
      return;
    }
    const blob = new Blob([serializeExport(result.data)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = exportFileName();
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast({
      kind: "success",
      title: "Export ready",
      description:
        "The backup file was downloaded. It contains answer keys — keep it private.",
    });
  };

  const handleFileSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setImportError(null);
    setResultSummary(null);
    setImportFileName(file.name);

    const text = await file.text();
    const parsed = parseImportPayload(text);
    if (!parsed.ok) {
      setImportError(parsed.error);
      setPreviewRows([]);
      setPendingItems(0);
      return;
    }

    const keysResult = await fetchImportKeys();
    if (!keysResult.ok) {
      setImportError(keysResult.error);
      return;
    }

    const rows = previewImport(
      parsed.payload.items,
      collectImportKeys(keysResult.data),
    );
    setPreviewRows(rows);
    setPendingItems(rows.filter((row) => row.status === "valid").length);
    setImportStage("preview");
  };

  const handleImportConfirmed = async () => {
    const items = previewRows
      .filter((row) => row.status === "valid" && row.item !== null)
      .map((row) => row.item!);
    if (items.length === 0) {
      return;
    }
    setConfirming(false);
    setImporting(true);
    const result = await importDraftItems(items);
    setImporting(false);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setResultSummary(result.data);
    setImportStage("done");
    onImported();
    showToast({
      kind: result.data.failures.length === 0 ? "success" : "warning",
      title: "Import finished",
      description: `${result.data.imported} draft${result.data.imported === 1 ? "" : "s"} created.`,
    });
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import & export"
      description="Back up the bank or add content in bulk from a JSON file."
      className="max-w-2xl"
    >
      <Tabs
        tabs={[
          { id: "export", label: "Export" },
          { id: "import", label: "Import" },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as TabId)}
        ariaLabel="Import and export tabs"
      />

      {tab === "export" ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm leading-6 text-text-secondary">
            Downloads every question, answer key, passage and group you can
            access as a JSON backup. The file contains the protected answer
            keys — keep it private and never share it with students.
          </p>
          {exportError ? <p className="text-sm text-error">{exportError}</p> : null}
          <Button
            variant="accent"
            loading={exporting}
            onClick={() => void handleExport()}
            leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
          >
            Download export
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <p className="text-sm leading-6 text-text-secondary">
            Import the documented JSON format (an {"{"} format, version,
            items {"}"} object). Every imported item becomes a{" "}
            <strong className="text-text-primary">draft</strong> — publishing
            stays a separate, explicit step. Invalid items and duplicates are
            reported before anything is saved.
          </p>

          {importStage === "pick" ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(event) => void handleFileSelected(event)}
                aria-label="Import file"
                className="block w-full cursor-pointer rounded-md border border-border bg-panel-secondary px-3 py-2 text-sm text-text-secondary file:mr-3 file:cursor-pointer file:rounded-sm file:border-0 file:bg-panel file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-text-primary"
              />
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FileUp className="h-4 w-4" aria-hidden="true" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose a JSON file
              </Button>
            </div>
          ) : null}

          {importError ? <p className="text-sm text-error">{importError}</p> : null}

          {importStage === "preview" && importFileName ? (
            <div className="space-y-3">
              <p className="text-sm text-text-secondary">
                Preview of <span className="text-text-primary">{importFileName}</span>:
                {" "}{pendingItems} of {previewRows.length} item
                {previewRows.length === 1 ? "" : "s"} can be imported.
              </p>
              <ul className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border bg-panel-secondary p-2">
                {previewRows.map((row) => (
                  <li
                    key={row.index}
                    className="flex items-start justify-between gap-3 rounded-sm px-2 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-text-primary">{row.title}</p>
                      <p className="text-xs text-text-secondary">
                        {row.module === "writing" || row.module === "speaking"
                          ? MODULE_LABELS[row.module as "writing" | "speaking"]
                          : row.module}{" "}
                        · {QUESTION_TYPES[row.questionType as keyof typeof QUESTION_TYPES]?.label ?? row.questionType}
                        {row.detail ? ` — ${row.detail}` : ""}
                      </p>
                    </div>
                    <Badge
                      variant={
                        row.status === "valid"
                          ? "success"
                          : row.status === "duplicate"
                            ? "warning"
                            : "error"
                      }
                    >
                      {row.status}
                    </Badge>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="accent"
                  disabled={pendingItems === 0}
                  onClick={() => setConfirming(true)}
                >
                  Import {pendingItems} item{pendingItems === 1 ? "" : "s"} as drafts
                </Button>
                <Button variant="ghost" onClick={reset}>
                  Choose another file
                </Button>
              </div>
            </div>
          ) : null}

          {importStage === "done" && resultSummary ? (
            <div className="space-y-2 text-sm text-text-primary">
              <p>
                Imported {resultSummary.imported} item
                {resultSummary.imported === 1 ? "" : "s"} as drafts.
              </p>
              {resultSummary.skippedDuplicates > 0 ? (
                <p className="text-text-secondary">
                  {resultSummary.skippedDuplicates} duplicate item
                  {resultSummary.skippedDuplicates === 1 ? "" : "s"} were skipped.
                </p>
              ) : null}
              {resultSummary.failures.length > 0 ? (
                <div className="rounded-md border border-error/30 bg-error/10 p-3">
                  <p className="text-xs font-semibold text-error">
                    {resultSummary.failures.length} item
                    {resultSummary.failures.length === 1 ? "" : "s"} failed:
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-text-secondary">
                    {resultSummary.failures.map((failure, index) => (
                      <li key={index}>
                        {failure.title}: {failure.error}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <Button variant="secondary" onClick={reset}>
                Import another file
              </Button>
            </div>
          ) : null}

          <ConfirmationDialog
            open={confirming}
            loading={importing}
            title={`Import ${pendingItems} item${pendingItems === 1 ? "" : "s"}?`}
            message="The valid items will be saved as DRAFTS in the question bank. Existing content is never modified by an import."
            confirmLabel="Import drafts"
            onConfirm={() => void handleImportConfirmed()}
            onCancel={() => setConfirming(false)}
          />
        </div>
      )}
    </Modal>
  );
}
