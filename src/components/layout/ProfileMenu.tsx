import { useNavigate } from "react-router-dom";
import {
  CircleUserRound,
  LogIn,
  Settings as SettingsIcon,
} from "lucide-react";
import { DropdownMenu } from "../ui/DropdownMenu";

/**
 * Account menu — honest Stage 1 state. It shows no fake user name or
 * avatar: sign-in is not built yet and arrives with Stage 2.
 */
export function ProfileMenu() {
  const navigate = useNavigate();
  return (
    <DropdownMenu
      triggerLabel="Open account menu"
      trigger={<CircleUserRound className="h-5 w-5" aria-hidden="true" />}
      items={[
        {
          kind: "item",
          id: "sign-in",
          label: "Sign in with Google",
          icon: <LogIn className="h-4 w-4" aria-hidden="true" />,
          note: "Activates in Stage 2",
          disabled: true,
          tooltip:
            "Google sign-in is configured in Stage 2 of the build plan.",
        },
        { kind: "divider" },
        {
          kind: "item",
          id: "settings",
          label: "Settings",
          icon: <SettingsIcon className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/settings"),
        },
      ]}
    />
  );
}
