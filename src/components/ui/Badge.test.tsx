import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "./Badge";
import type { BadgeVariant } from "./Badge";

const variants: BadgeVariant[] = [
  "neutral",
  "accent",
  "success",
  "error",
  "warning",
];

describe("Badge", () => {
  it.each(variants)("renders the %s variant", (variant) => {
    render(<Badge variant={variant}>{variant}</Badge>);
    expect(screen.getByText(variant)).toBeInTheDocument();
  });

  it("defaults to the neutral variant", () => {
    render(<Badge>Stage 5</Badge>);
    expect(screen.getByText("Stage 5")).toBeInTheDocument();
  });
});
