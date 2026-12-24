import { useEffect, useRef, useState, type FormEvent } from "react";

import { converseAboutCv, type CvConversationMessage } from "./api/tailoring";
import type { StructuredCv } from "./types/cv";

interface CvConversationProps {
  cv: StructuredCv;
  jobDescription: string;
  onCvChange: (cv: StructuredCv) => void;
  onControlsHostChange?: (node: HTMLDivElement | null) => void;
}

interface Change {
  path: string[];
  before: string;
  after: string;
}

function differences(
  before: unknown,
  after: unknown,
  path: string[] = [],
): Change[] {
  if (
    typeof before === "string" &&
    typeof after === "string" &&
    before !== after
  )
    return [{ path, before, after }];
  if (
    !before ||
    !after ||
    typeof before !== "object" ||
    typeof after !== "object"
  )
    return [];
  return Object.entries(before).flatMap(([key, value]) =>
    differences(value, (after as Record<string, unknown>)[key], [...path, key]),
  );
}
function applyChanges(cv: StructuredCv, changes: Change[]) {
  const copy = structuredClone(cv);
  for (const { path, after } of changes) {
    let target = copy as unknown as Record<string, unknown>;
    for (const key of path.slice(0, -1))
      target = target[key] as Record<string, unknown>;
    target[path[path.length - 1]] = after;
  }
  return copy;
}

export function CvConversation({
  cv,
  jobDescription,
  onCvChange,
  onControlsHostChange,
}: CvConversationProps) {
  const [messages, setMessages] = useState<CvConversationMessage[]>([]);
  const [proposal, setProposal] = useState<{
    base: StructuredCv;
    changes: Change[];
  } | null>(null);
  const stale = proposal && proposal.base !== cv;
  const [selected, setSelected] = useState<number[]>([]);

  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scroller=messagesEndRef.current?.parentElement;
    if(messages.length&&scroller)scroller.scrollTop=scroller.scrollHeight;
  }, [messages, isSending]);

  const latestAssistantIndex = messages.reduce(
    (latestIndex, item, index) =>
      item.role === "assistant" ? index : latestIndex,
    -1,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = message.trim();

    if (!content || isSending) {
      return;
    }

    const nextMessages = [...messages, { role: "user" as const, content }];
    setMessages(nextMessages);
    setMessage("");
    setError(null);
    setIsSending(true);

    try {
      const sourceCv = cv;
      setProposal(null);
      const result = await converseAboutCv({
        cv: sourceCv,
        jobDescription,
        messages: nextMessages,
      });

      const changes = differences(cv, result.cv);
      if (changes.length) {
        setProposal({ base: cv, changes });
        setSelected(changes.map((_, i) => i));
      }
      setMessages([
        ...nextMessages,
        { role: "assistant", content: result.reply },
      ]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "The CV could not be updated from this conversation.",
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="cv-conversation-column">
      <section className="cv-conversation" aria-label="CV editing conversation">
        <header className="cv-conversation-header">
          <div className="cv-avatar cv-avatar-small" aria-hidden="true">
            <span />
          </div>
          <div>
            <p className="cv-conversation-eyebrow">Your CV assistant</p>
            <h2>Emma</h2>
          </div>
        </header>

        <div
          className="cv-conversation-messages"
          aria-live="polite"
          aria-label="Conversation messages"
        >
          {messages.length === 0 ? (
            <div className="cv-conversation-welcome">
              <div className="cv-avatar cv-avatar-large" aria-hidden="true">
                <span />
              </div>
              <h3>Hi, I’m Emma!</h3>
              <p>
                I can help with this CV, job matching, and safe CV edits only.
              </p>
              <span className="cv-conversation-hint">
                Try “Make my summary more concise”
              </span>
            </div>
          ) : (
            messages.map((item, index) => (
              <article
                className={`cv-conversation-message ${item.role}`}
                key={`${item.role}-${index}`}
              >
                <strong>{item.role === "user" ? "You" : "CV assistant"}</strong>
                <p>{item.content}</p>
                {item.role === "assistant" &&
                  index === latestAssistantIndex &&
                  proposal && (
                    <div className="proposal">
                      {stale ? (
                        <p role="alert">
                          Your CV changed. Request a fresh suggestion.
                        </p>
                      ) : (
                        <>
                          <p>Select the changes to apply</p>
                          {proposal.changes.map(
                            ({ before, after, path }, i) => (
                              <label key={i}>
                                <input
                                  type="checkbox"
                                  checked={selected.includes(i)}
                                  onChange={(e) =>
                                    setSelected(
                                      e.target.checked
                                        ? [...selected, i]
                                        : selected.filter((n) => n !== i),
                                    )
                                  }
                                />
                                {path
                                  .map((part) =>
                                    /^\d+$/.test(part)
                                      ? Number(part) + 1
                                      : part,
                                  )
                                  .join(" › ")}
                                <del>{before}</del>
                                <ins>{after}</ins>
                              </label>
                            ),
                          )}
                          <button
                            disabled={!selected.length}
                            aria-label="Apply suggested CV changes"
                            onClick={() => {
                              onCvChange(
                                applyChanges(
                                  cv,
                                  proposal.changes.filter((_, i) =>
                                    selected.includes(i),
                                  ),
                                ),
                              );
                              setProposal(null);
                            }}
                          >
                            Apply selected
                          </button>
                        </>
                      )}
                      <button onClick={() => setProposal(null)}>Discard</button>
                    </div>
                  )}
              </article>
            ))
          )}
          {isSending && (
            <p className="cv-conversation-status" role="status">
              Updating your CV…
            </p>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form className="cv-conversation-form" onSubmit={handleSubmit}>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label htmlFor="cv-conversation-input">Your CV edit request</label>
          <textarea
            id="cv-conversation-input"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Ask for a CV or job-match improvement..."
            maxLength={2000}
            rows={3}
            disabled={isSending}
          />
          <button type="submit" disabled={isSending || !message.trim()}>
            {isSending ? "Preparing suggestion…" : "Send suggestion"}
          </button>
        </form>
      </section>
      {onControlsHostChange && <div className="cv-editor-controls-slot" ref={onControlsHostChange} />}
    </div>
  );
}
