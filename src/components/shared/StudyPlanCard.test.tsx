import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "../ui/Toast";
import { StudyPlanCard } from "./StudyPlanCard";

function renderCard() {
  return render(
    <ToastProvider>
      <StudyPlanCard />
    </ToastProvider>,
  );
}

describe("StudyPlanCard (today's study plan)", () => {
  it("renders the three demonstration tasks", () => {
    renderCard();
    expect(screen.getByText("Listening — Section 2")).toBeInTheDocument();
    expect(screen.getByText("Reading — Passage 1")).toBeInTheDocument();
    expect(screen.getByText("Writing — Task 2")).toBeInTheDocument();
  });

  it("toggling a task marks it completed and counts it", () => {
    renderCard();
    const checkbox = screen.getByRole("checkbox", {
      name: /listening — section 2/i,
    });
    expect(checkbox).toHaveAttribute("aria-checked", "false");
    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("1 of 3 sessions completed")).toBeInTheDocument();
    // The completion toast appears and is honest about local state.
    expect(screen.getByText("Session marked complete")).toBeInTheDocument();
    expect(
      screen.getByText(/nothing is saved to the database yet/i),
    ).toBeInTheDocument();
  });

  it("resetting clears the completed state via the confirmation dialog", () => {
    renderCard();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /writing — task 2/i }),
    );
    expect(screen.getByText("1 of 3 sessions completed")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /reset demonstration tasks/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(
      screen.getByText("0 of 3 sessions completed"),
    ).toBeInTheDocument();
  });

  it("shows an honest empty state on the weekly tab", () => {
    renderCard();
    fireEvent.click(screen.getByRole("tab", { name: "This week" }));
    expect(
      screen.getByText(/weekly planner arrives in stage 9/i),
    ).toBeInTheDocument();
  });
});
