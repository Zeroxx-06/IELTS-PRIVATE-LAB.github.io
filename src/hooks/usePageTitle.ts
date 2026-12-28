import { useEffect } from "react";

/**
 * Sets a meaningful document title for the current page,
 * for example "IELTS LAB — Overview".
 */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `IELTS LAB — ${title}`;
  }, [title]);
}
