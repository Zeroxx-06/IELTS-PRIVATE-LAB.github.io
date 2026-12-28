import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Vocabulary() {
  usePageTitle("Vocabulary");
  return <UnderConstructionPage moduleLabel="Vocabulary" stage={9} />;
}
