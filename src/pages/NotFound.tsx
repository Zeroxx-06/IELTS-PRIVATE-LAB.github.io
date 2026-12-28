import { useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";

/** 404 page for any unknown URL, with a working way back. */
export default function NotFound() {
  usePageTitle("Not found");
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Page not found"
        description="The address you opened does not match any page of this workspace."
      />
      <div className="rounded-lg border border-border bg-panel">
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="Nothing here (404)"
          description="Check the address, or return to the Overview."
          action={
            <Button variant="secondary" onClick={() => navigate("/")}>
              Back to Overview
            </Button>
          }
        />
      </div>
    </div>
  );
}
