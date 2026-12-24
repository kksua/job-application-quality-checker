import { useContext, useState } from "react";
import type { DateRange } from "./types/cv";
import { DateFormatContext, displayRange, monthValue } from "./dateFormat";

const signature = (value: DateRange) =>
  [value.startDate, value.endDate, value.customText].join("|");
export function DateRangeEditor({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (value: DateRange) => void;
}) {
  const format = useContext(DateFormatContext);
  const [mode, setMode] = useState<{ key: string; custom: boolean }>();
  const custom =
    mode?.key === signature(value)
      ? mode.custom
      : value.customText !== undefined ||
        [value.startDate, value.endDate].some(
          (date) =>
            !!date &&
            !monthValue(date) &&
            !/^(present|current|now)$/i.test(date),
        );
  const present = /^(present|current|now)$/i.test(value.endDate ?? "");
  const start = monthValue(value.startDate),
    end = monthValue(value.endDate);
  function commit(next: DateRange, customMode = custom) {
    setMode({ key: signature(next), custom: customMode });
    onChange(next);
  }
  return (
    <fieldset className="cv-date-editor">
      <legend>Dates</legend>
      {custom ? (
        <label className="cv-editor-field">
          Custom dates
          <input
            value={value.customText ?? displayRange(value, format) ?? ""}
            onChange={(event) =>
              commit({
                startDate: event.target.value || null,
                endDate: null,
                customText: event.target.value,
              })
            }
            placeholder="For example, 2026 or Summer 2026"
          />
        </label>
      ) : (
        <div className="cv-date-range">
          <label className="cv-editor-field">
            Start date
            <input
              type="month"
              value={start}
              onChange={(event) =>
                commit({
                  startDate: event.target.value || null,
                  endDate: value.endDate,
                })
              }
            />
          </label>
          <span aria-hidden="true">–</span>
          <label className="cv-editor-field">
            End date
            <input
              type="month"
              value={present ? "" : end}
              min={start || undefined}
              disabled={present}
              onChange={(event) =>
                commit({
                  startDate: value.startDate,
                  endDate: event.target.value || null,
                })
              }
            />
          </label>
        </div>
      )}
      <div className="cv-date-options">
        <label>
          <input
            type="checkbox"
            checked={present}
            disabled={custom}
            onChange={(event) =>
              commit({
                startDate: value.startDate,
                endDate: event.target.checked ? "Present" : null,
              })
            }
          />
          Present
        </label>
        <label>
          <input
            type="checkbox"
            checked={custom}
            onChange={(event) => {
              if (event.target.checked) {
                const text = displayRange(value, format) ?? "";
                commit(
                  { startDate: text || null, endDate: null, customText: text },
                  true,
                );
              } else {
                const [startDate, endDate] = (
                  value.customText ??
                  value.startDate ??
                  ""
                ).split(" - ");
                commit(
                  { startDate: startDate || null, endDate: endDate || null },
                  false,
                );
              }
            }}
          />
          Custom text
        </label>
      </div>
      {!custom && start && end && !present && start > end && (
        <p role="alert">End date is earlier than start date.</p>
      )}
    </fieldset>
  );
}
