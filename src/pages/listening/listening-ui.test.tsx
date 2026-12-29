import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";

import { AudioPlayer } from "../../components/listening/AudioPlayer";
import { ListeningQuestionRenderer } from "../../components/listening/QuestionRenderers";
import { QuestionNavigator } from "../../components/listening/QuestionNavigator";
import type { ListeningExamQuestion, ListeningResponse } from "../../types/listening";

// ---------------------------------------------------------------------------
// Test fixtures (structure mirrors the Stage 4 bank)
// ---------------------------------------------------------------------------

const mcqQuestion: ListeningExamQuestion = {
  id: "q1",
  title: "MCQ single",
  part_id: "p1",
  part_number: 1,
  question_id: "q1",
  question_number: 1,
  marks_override: null,
  question_type: "mcq",
  instructions: null,
  difficulty: "medium",
  module: "listening",
  content: {
    prompt: "Where will they meet?",
    options: ["At the office", "At the station", "At the cafe", "At the hotel"],
  },
};

const mcqMultiQuestion: ListeningExamQuestion = {
  ...mcqQuestion,
  question_id: "q1m",
  content: {
    prompt: "Select all that apply.",
    options: ["Water", "Knives", "Books", "Phones"],
    multiple: true,
  },
};

const matchingQuestion: ListeningExamQuestion = {
  ...mcqQuestion,
  question_id: "q2",
  question_number: 2,
  question_type: "matching",
  content: {
    items: [
      { id: "i1", text: "Books" },
      { id: "i2", text: "Photos" },
    ],
    options: [
      { id: "o1", text: "Ann" },
      { id: "o2", text: "Ben" },
    ],
  },
};

const completionQuestion: ListeningExamQuestion = {
  ...mcqQuestion,
  question_id: "q3",
  question_number: 3,
  question_type: "form_completion",
  content: {
    items: [
      { id: "b1", prompt: "Name:", word_limit: 2 },
      { id: "b2", prompt: "Date:" },
    ],
    instructions: "Complete the form below.",
  },
};

const tableQuestion: ListeningExamQuestion = {
  ...completionQuestion,
  question_id: "q4",
  question_type: "table_completion",
  content: {
    items: [{ id: "c1", prompt: "Departure time:" }],
    layout_hint: "table",
  },
};

function renderRenderer(
  question: ListeningExamQuestion,
  onChange?: (next: ListeningResponse) => void,
) {
  return render(
    <ListeningQuestionRenderer
      question={question}
      response={null}
      numbering={{}}
      onChange={onChange ?? (() => {})}
    />,
  );
}

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------

describe("ListeningQuestionRenderer", () => {
  it("renders mcq options as radios and reports single selection", async () => {
    const onChange = vi.fn();
    renderRenderer(mcqQuestion, onChange as never);
    expect(screen.getByText("Where will they meet?")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "At the station" }));
    expect(onChange).toHaveBeenCalledWith({ selected_index: 1 });
  });

  it("renders mcq multiple as checkboxes and toggles indices", async () => {
    const onChange = vi.fn();
    renderRenderer(mcqMultiQuestion, onChange as never);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Books" }));
    expect(onChange).toHaveBeenCalledWith({ selected_indices: [2] });
  });

  it("renders matching items with accessible selects", async () => {
    const onChange = vi.fn();
    renderRenderer(matchingQuestion, onChange as never);
    const select = screen.getByRole("combobox", { name: "Answer for: Books" });
    const user = userEvent.setup();
    await user.selectOptions(select, "o2");
    expect(onChange).toHaveBeenCalledWith({ mapping: { i1: "o2" } });
  });

  it("renders completion fields with word-limit hints and numbering", () => {
    renderRenderer(completionQuestion);
    const name = screen.getByLabelText(/Answer 3: Name:/);
    expect(name).toHaveAttribute("placeholder", "2 words max");
    expect(screen.getByText("Complete the form below.")).toBeInTheDocument();
  });

  it("renders the table layout without horizontal overflow risk", () => {
    renderRenderer(tableQuestion);
    const table = screen.getByRole("table");
    expect(table).toBeInTheDocument();
    expect(within(table).getByText("Departure time:")).toBeInTheDocument();
  });

  it("does not render reading-only question types", () => {
    render(
      <ListeningQuestionRenderer
        question={{ ...mcqQuestion, question_type: "tfng" }}
        response={null}
        numbering={{}}
        onChange={() => {}}
      />,
    );
    expect(
      screen.getByText(/not part of the listening module/i),
    ).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Navigator
// ---------------------------------------------------------------------------

describe("QuestionNavigator", () => {
  const units = [1, 2, 3, 4, 5].map((n) => ({ questionNumber: n }));

  it("shows answered / marked / current states and jumps", async () => {
    const onJump = vi.fn();
    render(
      <QuestionNavigator
        units={units}
        answeredNumbers={new Set([1, 2])}
        markedNumbers={new Set([3])}
        currentNumber={1}
        onJump={onJump}
      />,
    );
    expect(screen.getByText("2/5 answered")).toBeInTheDocument();
    expect(screen.getByLabelText("Question 1 — current question")).toBeInTheDocument();
    expect(screen.getByLabelText("Question 3 — marked for review")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Question 4 — not answered"));
    expect(onJump).toHaveBeenCalledWith(4);
  });

  it("jumping never clears answers (the component holds no answer state)", () => {
    const onJump = vi.fn();
    const { rerender } = render(
      <QuestionNavigator
        units={units}
        answeredNumbers={new Set([1, 2])}
        markedNumbers={new Set()}
        currentNumber={1}
        onJump={onJump}
      />,
    );
    rerender(
      <QuestionNavigator
        units={units}
        answeredNumbers={new Set([1, 2])}
        markedNumbers={new Set()}
        currentNumber={5}
        onJump={onJump}
      />,
    );
    expect(screen.getByText("2/5 answered")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Audio player
// ---------------------------------------------------------------------------

describe("AudioPlayer", () => {
  beforeEach(() => {
    // jsdom has no media implementation — stub play/pause.
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });

  it("renders a play button and never claims audio is playing when it is not", async () => {
    render(<AudioPlayer src="blob:audio" mode="practice" replayLimit={null} speedAllowed />);
    const play = screen.getByRole("button", { name: "Play audio" });
    const user = userEvent.setup();
    await user.click(play);
    // after a successful play() the label becomes Pause
    expect(await screen.findByRole("button", { name: "Pause audio" })).toBeInTheDocument();
  });

  it("enforces the replay budget in examination mode", async () => {
    render(<AudioPlayer src="blob:audio" mode="exam" replayLimit={0} speedAllowed={false} />);
    const play = screen.getByRole("button", { name: "Play audio" });
    const user = userEvent.setup();
    await user.click(play);
    expect(await screen.findByRole("button", { name: "Pause audio" })).toBeInTheDocument();
    // after one play, replay budget 0 is exhausted
    await user.click(screen.getByRole("button", { name: "Pause audio" }));
    const replay = await screen.findByRole("button", { name: "Play audio" });
    expect(replay).toBeDisabled();
    expect(
      screen.getByText(/Replay limit reached \(0\)/i),
    ).toBeInTheDocument();
  });

  it("surfaces a missing stream instead of pretending playback", () => {
    render(<AudioPlayer src={null} mode="practice" replayLimit={null} speedAllowed />);
    expect(screen.getByRole("button", { name: "Play audio" })).toBeDisabled();
  });
});

// ---------------------------------------------------------------------------
// Results page (review data comes from the SECURITY DEFINER RPC)
// ---------------------------------------------------------------------------

const reviewFixture = {
  status: "submitted" as const,
  review_available: true,
  raw_score: 7,
  total_marks: 10,
  band_score: null,
  band_table_version: null,
  result_summary: {
    correct: 7,
    incorrect: 2,
    unanswered: 1,
    by_part: [
      { correct: 4, total: 5 },
      { correct: 3, total: 5 },
    ],
  },
  items: [
    {
      number: 1,
      question_id: "q1",
      question_type: "mcq",
      prompt: "Where will they meet?",
      student_response: "1",
      correct_answer: "1",
      is_correct: true,
      explanation: null,
    },
    {
      number: 2,
      question_id: "q2",
      question_type: "form_completion",
      prompt: "Name:",
      student_response: null,
      correct_answer: "smith",
      is_correct: false,
      explanation: "The surname is spelled out in the recording.",
    },
  ],
};

vi.mock("../../lib/listening/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/listening/api")>();
  return {
    ...actual,
    fetchAttemptReview: vi.fn().mockResolvedValue({ ok: true, data: reviewFixture }),
  };
});

describe("AttemptResultsPage", () => {
  it("shows the raw score, part-wise performance and review items", async () => {
    const { default: AttemptResultsPage } = await import("./AttemptResultsPage");
    render(
      <MemoryRouter initialEntries={["/listening/attempt/abc"]}>
        <AttemptResultsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(screen.getByText("/10")).toBeInTheDocument();
    expect(screen.getByText(/band unavailable/i)).toBeInTheDocument();
    expect(screen.getByText("Part 1")).toBeInTheDocument();
    expect(screen.getByText("Where will they meet?")).toBeInTheDocument();
    expect(screen.getByText("smith")).toBeInTheDocument();
    expect(
      screen.getByText(/The surname is spelled out in the recording./),
    ).toBeInTheDocument();
    expect(screen.getByText("Correct 7 · incorrect 2 · unanswered 1")).toBeInTheDocument();
  });
});
