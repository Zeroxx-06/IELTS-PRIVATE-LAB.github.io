import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function StudyPlan() {
  usePageTitle("Study Plan");
  return <UnderConstructionPage moduleLabel="Study Plan" stage={9} />;
}
