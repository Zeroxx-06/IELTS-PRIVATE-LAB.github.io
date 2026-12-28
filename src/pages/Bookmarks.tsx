import { usePageTitle } from "../hooks/usePageTitle";
import { UnderConstructionPage } from "../components/shared/UnderConstructionPage";

export default function Bookmarks() {
  usePageTitle("Bookmarks");
  return <UnderConstructionPage moduleLabel="Bookmarks" stage={9} />;
}
