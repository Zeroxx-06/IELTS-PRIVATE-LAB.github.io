/* eslint-disable react-refresh/only-export-components --
 * this file intentionally exports shared helpers next to its
 * components; fast-refresh remounting consumers is acceptable here
 * (same trade-off as src/auth/AuthContext.tsx).
 */

/**
 * Question bank filter bar — Stage 4.
 *
 * Database-side filtering (the values feed the qb_questions query), so the
 * browser never loads the whole bank to filter in memory.
 */

import type {
  ContentStatus,
  Difficulty,
  IeltsModule,
  IeltsTestType,
} from "../../types/questionBank";
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  MODULES,
  MODULE_LABELS,
  QUESTION_TYPES,
  STATUSES,
  STATUS_LABELS,
  TEST_TYPES,
  TEST_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

export interface QuestionFilterValues {
  search: string;
  module: IeltsModule | "";
  testType: IeltsTestType | "";
  questionType: string;
  difficulty: Difficulty | "";
  status: ContentStatus | "";
}

export const EMPTY_QUESTION_FILTERS: QuestionFilterValues = {
  search: "",
  module: "",
  testType: "",
  questionType: "",
  difficulty: "",
  status: "",
};

export interface QuestionFiltersProps {
  values: QuestionFilterValues;
  onChange: (next: QuestionFilterValues) => void;
}

export function QuestionFilters({ values, onChange }: QuestionFiltersProps) {
  const hasFilters =
    values.search !== "" ||
    values.module !== "" ||
    values.testType !== "" ||
    values.questionType !== "" ||
    values.difficulty !== "" ||
    values.status !== "";

  return (
    <div className="space-y-3">
      <Input
        type="search"
        label="Search"
        placeholder="Search titles, instructions and content…"
        aria-label="Search the question bank"
        value={values.search}
        onChange={(event) => onChange({ ...values, search: event.target.value })}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Select
          label="Module"
          value={values.module}
          onChange={(event) =>
            onChange({
              ...values,
              module: event.target.value as QuestionFilterValues["module"],
              // A module change may invalidate the chosen type.
              questionType: "",
            })
          }
        >
          <option value="">All modules</option>
          {MODULES.map((module) => (
            <option key={module} value={module}>
              {MODULE_LABELS[module]}
            </option>
          ))}
        </Select>
        <Select
          label="Test type"
          value={values.testType}
          onChange={(event) =>
            onChange({
              ...values,
              testType: event.target.value as QuestionFilterValues["testType"],
            })
          }
        >
          <option value="">All test types</option>
          {TEST_TYPES.map((testType) => (
            <option key={testType} value={testType}>
              {TEST_TYPE_LABELS[testType]}
            </option>
          ))}
        </Select>
        <Select
          label="Question type"
          value={values.questionType}
          onChange={(event) =>
            onChange({ ...values, questionType: event.target.value })
          }
        >
          <option value="">All question types</option>
          {(Object.keys(QUESTION_TYPES) as (keyof typeof QUESTION_TYPES)[])
            .filter(
              (type) =>
                values.module === "" ||
                QUESTION_TYPES[type].modules.includes(values.module),
            )
            .map((type) => (
              <option key={type} value={type}>
                {QUESTION_TYPES[type].label}
              </option>
            ))}
        </Select>
        <Select
          label="Difficulty"
          value={values.difficulty}
          onChange={(event) =>
            onChange({
              ...values,
              difficulty: event.target.value as QuestionFilterValues["difficulty"],
            })
          }
        >
          <option value="">All difficulties</option>
          {DIFFICULTIES.map((difficulty) => (
            <option key={difficulty} value={difficulty}>
              {DIFFICULTY_LABELS[difficulty]}
            </option>
          ))}
        </Select>
        <Select
          label="Status"
          value={values.status}
          onChange={(event) =>
            onChange({
              ...values,
              status: event.target.value as QuestionFilterValues["status"],
            })
          }
        >
          <option value="">All statuses</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>
      {hasFilters ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange({ ...EMPTY_QUESTION_FILTERS })}
        >
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
