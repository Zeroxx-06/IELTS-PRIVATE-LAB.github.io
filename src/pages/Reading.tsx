import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Reading() {
  usePageTitle("Reading");
  return <UnderConstructionPage moduleLabel="Reading" stage={6} />;
}
