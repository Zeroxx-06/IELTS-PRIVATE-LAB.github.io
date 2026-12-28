import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal } from "./Modal";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Example dialog"
        description="Dialog description"
      >
        <button type="button">Inside action</button>
      </Modal>
    </>
  );
}

function openDialog() {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Open dialog" }));
}

describe("Modal", () => {
  it("opens and renders its title and content", async () => {
    openDialog();
    expect(
      await screen.findByRole("dialog", { name: "Example dialog" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Dialog description")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Inside action" }),
    ).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    openDialog();
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on backdrop click", async () => {
    openDialog();
    await screen.findByRole("dialog");
    const backdrop = document.querySelector(
      '[aria-hidden="true"].bg-black\\/60',
    );
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as Element);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("traps focus inside the dialog", async () => {
    openDialog();
    const dialog = await screen.findByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab cycles inside: close button -> "Inside action" -> close button.
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("returns focus to the trigger on close", async () => {
    openDialog();
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toHaveTextContent("Open dialog");
  });
});
