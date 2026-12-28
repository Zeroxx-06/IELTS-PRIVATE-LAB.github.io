import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Listening() {
  usePageTitle("Listening");
  return <UnderConstructionPage moduleLabel="Listening" stage={5} />;
}
