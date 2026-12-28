import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Progress() {
  usePageTitle("Progress");
  return <UnderConstructionPage moduleLabel="Progress" stage={3} />;
}
