import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Settings() {
  usePageTitle("Settings");
  return <UnderConstructionPage moduleLabel="Settings" stage={3} />;
}
