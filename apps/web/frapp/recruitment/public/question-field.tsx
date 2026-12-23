"use client";

import { useId, type ReactNode } from "react";
import { FORM_YES_NO_OPTIONS, type FormQuestion } from "@repo/chat-core/forms";
import {
  FORM_PARAGRAPH_ANSWER_MAX_LENGTH,
  FORM_SHORT_ANSWER_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { TextArea, TextField } from "../../ui/field";
import { Picker } from "../../ui/picker";
import { Radio } from "./radio";

export type QuestionAnswer = string | string[] | undefined;

/**
 * One of a form's own questions (the chat form card's question types,
 * `FORM_QUESTION_TYPES`), as a person answers it: a short answer, a
 * paragraph, a dropdown (the `Picker`), one of several or yes / no (radios),
 * or several (checkboxes).
 *
 * The new tree's first form question; the chat form card's port reads this
 * one when it comes. Its label carries the title, and a required question's
 * mark; its error line shows only when the form passes one, on submit.
 */
export function QuestionField({
  index,
  question,
  value,
  onChange,
  problem,
}: {
  index: number;
  question: FormQuestion;
  value: QuestionAnswer;
  onChange: (value: QuestionAnswer) => void;
  problem: string | undefined;
}) {
  const id = useId();
  const controlId = `${id}-control`;
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const invalid = problem ? true : undefined;
  const describedBy = problem ? errorId : undefined;
  const text = typeof value === "string" ? value : "";
  const picked = Array.isArray(value) ? value : [];

  let control: ReactNode;
  switch (question.type) {
    case "short_answer":
      control = (
        <TextField
          id={controlId}
          value={text}
          placeholder="Your answer"
          maxLength={FORM_SHORT_ANSWER_MAX_LENGTH}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
    case "paragraph":
      control = (
        <TextArea
          id={controlId}
          value={text}
          placeholder="Your answer"
          maxLength={FORM_PARAGRAPH_ANSWER_MAX_LENGTH}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
    case "dropdown":
      control = (
        <div>
          <Picker
            value={text || null}
            onChange={(next) => onChange(next)}
            options={(question.options ?? []).map((option) => ({
              value: option.id,
              label: option.label,
            }))}
            placeholder="Choose"
            label={question.title}
          />
        </div>
      );
      break;
    case "checkboxes":
      control = (
        <div
          role="group"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          {(question.options ?? []).map((option) => {
            const checked = picked.includes(option.id);
            return (
              <Checkbox
                track="question-field: option label"
                key={option.id}
                checked={checked}
                onCheckedChange={() => {
                  const next = checked
                    ? picked.filter((each) => each !== option.id)
                    : [...picked, option.id];
                  onChange(next.length > 0 ? next : undefined);
                }}
              >
                {option.label}
              </Checkbox>
            );
          })}
        </div>
      );
      break;
    case "multiple_choice":
    case "yes_no": {
      const options =
        question.type === "yes_no"
          ? FORM_YES_NO_OPTIONS
          : (question.options ?? []);
      control = (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          {options.map((option) => {
            const optionId = `${id}-${option.id}`;
            return (
              <div key={option.id} className="fr:flex fr:items-start fr:gap-3">
                <Radio
                  id={optionId}
                  name={id}
                  value={option.id}
                  checked={text === option.id}
                  onChange={() => onChange(option.id)}
                />
                <label
                  htmlFor={optionId}
                  className="fr:cursor-pointer fr:text-body fr:break-words"
                >
                  {option.label}
                </label>
              </div>
            );
          })}
          {/* An optional question answered by mistake can be left blank again. */}
          {text && !question.required ? (
            <div>
              <Button size="small" onClick={() => onChange(undefined)}>
                Clear selection
              </Button>
            </div>
          ) : null}
        </div>
      );
      break;
    }
  }

  const textual =
    question.type === "short_answer" || question.type === "paragraph";
  const title = (
    <>
      <span className="fr:sr-only">Question {index + 1}: </span>
      {question.title}
      {question.required ? (
        <>
          <span aria-hidden="true" className="fr:ml-1 fr:text-bad">
            *
          </span>
          <span className="fr:sr-only"> (required)</span>
        </>
      ) : null}
    </>
  );
  return (
    <li
      data-problem={invalid}
      className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2"
    >
      {textual ? (
        <label
          id={labelId}
          htmlFor={controlId}
          className="fr:text-label fr:font-semibold fr:text-text"
        >
          {title}
        </label>
      ) : (
        <p
          id={labelId}
          className="fr:m-0 fr:text-label fr:font-semibold fr:text-text"
        >
          {title}
        </p>
      )}
      {control}
      <div aria-live="polite">
        {problem ? (
          <p id={errorId} className="fr:m-0 fr:text-meta fr:text-bad">
            {problem}
          </p>
        ) : null}
      </div>
    </li>
  );
}
