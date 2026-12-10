"use client";

import { useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

type Question = { prompt: string; options: string[]; correctIndex: number };
type Quiz = { id: string; title: string; questions: Question[] };
type Attempt = {
  sequence: string;
  correct: number;
  total: number;
  takenAt: string;
};
const input = "rounded border bg-background p-2";
const button = "rounded border px-3 py-2 text-sm disabled:opacity-50";

export function DeveloperStudyQuizzes({ base }: { base: string }) {
  const [quizzes, setQuizzes] = useState<Quiz[]>();
  const [revision, setRevision] = useState(0);
  const [attempts, setAttempts] = useState<{ id: string; items: Attempt[] }>();
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Question[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const quiz = quizzes?.find((item) => item.id === selected);
  useEffect(() => {
    let active = true;
    void organizationRequest<Quiz[]>(`${base}/quizzes`)
      .then((items) => {
        if (active) setQuizzes(items);
      })
      .catch(() => {
        if (active) setMessage("Could not load quizzes.");
      });
    return () => {
      active = false;
    };
  }, [base, revision]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void organizationRequest<Attempt[]>(`${base}/quizzes/${selected}/attempts`)
      .then((items) => {
        if (active) setAttempts({ id: selected, items });
      })
      .catch(() => {
        if (active) setMessage("Could not load attempt history.");
      });
    return () => {
      active = false;
    };
  }, [base, selected, revision]);
  function add() {
    setDraft((items) => [
      ...items,
      { prompt: "", options: ["", ""], correctIndex: 0 },
    ]);
  }
  function update(index: number, patch: Partial<Question>) {
    setDraft((items) =>
      items.map((item, position) =>
        index === position ? { ...item, ...patch } : item,
      ),
    );
  }
  return (
    <section className="space-y-3 rounded border p-4">
      <h2 className="text-xl font-semibold">Study quizzes</h2>
      {!quizzes && !message && <p role="status">Loading quizzes…</p>}
      {message && <p role="status">{message}</p>}
      {quizzes && (
        <>
          <div className="flex flex-wrap gap-2 items-end">
            <label className="grid gap-1 text-sm">
              Quiz
              <select
                className={input}
                value={selected}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setEditing(false);
                  setMessage("");
                }}
              >
                <option value="">Select a quiz</option>
                {quizzes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              className={button}
              type="button"
              onClick={() => {
                setSelected("");
                setDraft([{ prompt: "", options: ["", ""], correctIndex: 0 }]);
                setEditing(true);
              }}
            >
              New quiz
            </button>
            {quiz && (
              <button
                className={button}
                type="button"
                onClick={() => {
                  setDraft(quiz.questions);
                  setEditing(true);
                }}
              >
                Edit quiz
              </button>
            )}
          </div>
          {editing && (
            <form
              key={selected || "new"}
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const title = String(
                  new FormData(event.currentTarget).get("title") ?? "",
                );
                setBusy(true);
                setMessage("");
                void organizationRequest<{ id: string }>(
                  `${base}/quizzes${quiz ? `/${quiz.id}` : ""}`,
                  {
                    method: quiz ? "PUT" : "POST",
                    body: JSON.stringify({ title, questions: draft }),
                  },
                )
                  .then(({ id }) => {
                    setSelected(id);
                    setEditing(false);
                    setRevision((value) => value + 1);
                    setMessage("Quiz saved.");
                  })
                  .catch((error: unknown) =>
                    setMessage(
                      error instanceof Error
                        ? error.message
                        : "Could not save quiz.",
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              <label className="grid gap-1 text-sm">
                Quiz title
                <input
                  className={input}
                  name="title"
                  defaultValue={quiz?.title}
                  maxLength={160}
                  required
                />
              </label>
              {draft.map((question, index) => (
                <fieldset className="grid gap-2 rounded border p-3" key={index}>
                  <legend>Question {index + 1}</legend>
                  <label className="grid gap-1 text-sm">
                    Prompt
                    <input
                      className={input}
                      required
                      maxLength={400}
                      value={question.prompt}
                      onChange={(event) =>
                        update(index, { prompt: event.target.value })
                      }
                    />
                  </label>
                  {question.options.map((option, optionIndex) => (
                    <label className="grid gap-1 text-sm" key={optionIndex}>
                      Option {optionIndex + 1}
                      <input
                        className={input}
                        value={option}
                        required
                        maxLength={200}
                        onChange={(event) =>
                          update(index, {
                            options: question.options.map((item, position) =>
                              position === optionIndex
                                ? event.target.value
                                : item,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                  <div className="flex flex-wrap gap-2 items-end">
                    <label className="grid gap-1 text-sm">
                      Correct option
                      <select
                        className={input}
                        value={question.correctIndex}
                        onChange={(event) =>
                          update(index, {
                            correctIndex: Number(event.target.value),
                          })
                        }
                      >
                        {question.options.map((_, optionIndex) => (
                          <option key={optionIndex} value={optionIndex}>
                            {optionIndex + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className={button}
                      disabled={question.options.length >= 5}
                      onClick={() =>
                        update(index, { options: [...question.options, ""] })
                      }
                    >
                      Add option
                    </button>
                    <button
                      type="button"
                      className={button}
                      disabled={question.options.length <= 2}
                      onClick={() =>
                        update(index, {
                          options: question.options.slice(0, -1),
                          correctIndex: Math.min(
                            question.correctIndex,
                            question.options.length - 2,
                          ),
                        })
                      }
                    >
                      Remove last option
                    </button>
                    <button
                      type="button"
                      className={button}
                      disabled={draft.length <= 1}
                      onClick={() =>
                        setDraft((items) =>
                          items.filter((_, position) => position !== index),
                        )
                      }
                    >
                      Remove question
                    </button>
                  </div>
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={draft.length >= 20}
                  onClick={add}
                >
                  Add question
                </button>
                <button className={button} disabled={busy}>
                  Save quiz
                </button>
                <button
                  type="button"
                  className={button}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {quiz && !editing && (
            <form
              key={quiz.id}
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const answers = quiz.questions.map((_, index) =>
                  Number(data.get(`answer-${index}`)),
                );
                setBusy(true);
                setMessage("");
                void organizationRequest<{ correct: number; total: number }>(
                  `${base}/quizzes/${quiz.id}/attempts`,
                  {
                    method: "POST",
                    body: JSON.stringify({ answers }),
                  },
                )
                  .then(({ correct, total }) => {
                    setMessage(`Result: ${correct} of ${total} correct.`);
                    form.reset();
                    setRevision((value) => value + 1);
                  })
                  .catch((error: unknown) =>
                    setMessage(
                      error instanceof Error
                        ? error.message
                        : "Could not record attempt.",
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              {quiz.questions.map((question, index) => (
                <fieldset className="grid gap-1 rounded border p-3" key={index}>
                  <legend>{question.prompt}</legend>
                  {question.options.map((option, position) => (
                    <label className="flex gap-2" key={position}>
                      <input
                        type="radio"
                        name={`answer-${index}`}
                        value={position}
                        required
                      />
                      {option}
                    </label>
                  ))}
                </fieldset>
              ))}
              <button className={button} disabled={busy}>
                Submit answers
              </button>
            </form>
          )}
          {attempts?.id === selected && (
            <details>
              <summary>Attempt history</summary>
              <ul>
                {!attempts.items.length && <li>No attempts recorded.</li>}
                {attempts.items.map((item) => (
                  <li key={item.sequence}>
                    {item.correct} / {item.total} ·{" "}
                    {new Date(item.takenAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
