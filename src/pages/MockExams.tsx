import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function MockExams() {
  usePageTitle("Mock Exams");
  return <UnderConstructionPage moduleLabel="Mock Exams" stage={9} />;
}
