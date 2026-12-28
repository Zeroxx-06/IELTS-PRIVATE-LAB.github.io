import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Writing() {
  usePageTitle("Writing");
  return <UnderConstructionPage moduleLabel="Writing" stage={7} />;
}
