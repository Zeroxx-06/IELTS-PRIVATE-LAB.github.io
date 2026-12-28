import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Speaking() {
  usePageTitle("Speaking");
  return <UnderConstructionPage moduleLabel="Speaking" stage={8} />;
}
