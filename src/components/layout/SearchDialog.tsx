import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { NAV_ITEMS } from "../../types/navigation";
import { useAuth } from "../../auth/AuthContext";
import { Badge } from "../ui/Badge";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

export interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Page search dialog: filters the workspace navigation and navigates to
 * the selected page. It searches page titles and descriptions only —
 * this is exactly what it claims to do (no content search yet).
 */
export function SearchDialog({ open, onClose }: SearchDialogProps) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { role } = useAuth();

  useEffect(() => {
    if (open) {
      setQuery("");
    }
  }, [open]);

  const trimmed = query.trim().toLowerCase();
  const results = NAV_ITEMS.filter(
    (item) =>
      (item.roles === undefined ||
        (role !== null && item.roles.includes(role))) &&
      (trimmed === "" ||
        item.label.toLowerCase().includes(trimmed) ||
        item.description.toLowerCase().includes(trimmed)),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Search pages"
      description="Type to filter the workspace navigation, then open a page."
    >
      <Input
        type="search"
        autoFocus
        aria-label="Search pages"
        placeholder="Search pages..."
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto">
        {results.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  navigate(item.path);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-white/5"
              >
                <Icon
                  className="h-4 w-4 shrink-0 text-text-secondary"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-text-primary">
                    {item.label}
                  </span>
                  <span className="block truncate text-xs text-text-secondary">
                    {item.description}
                  </span>
                </span>
                {item.stage !== null ? (
                  <Badge variant="neutral" className="shrink-0 px-1.5 text-[10px]">
                    S{item.stage}
                  </Badge>
                ) : null}
              </button>
            </li>
          );
        })}
        {results.length === 0 ? (
          <li>
            <p className="px-3 py-6 text-center text-sm text-text-secondary">
              No pages match "{query}".
            </p>
          </li>
        ) : null}
      </ul>
    </Modal>
  );
}
