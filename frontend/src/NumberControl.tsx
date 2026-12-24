import { useId, useState } from "react";

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}

export function NumberControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: Props) {
  const id = useId();
  const [draft, setDraft] = useState<{ value: number; text: string }>();
  const text = draft?.value === value ? draft.text : String(value);
  const number = Number(text);
  const valid =
    text.trim() !== "" &&
    Number.isFinite(number) &&
    number >= min &&
    number <= max;
  function normalize(next: number) {
    return Number(
      Math.min(
        max,
        Math.max(min, min + Math.round((next - min) / step) * step),
      ).toFixed(2),
    );
  }
  function change(next: number) {
    if (next !== value) onChange(next);
  }
  return (
    <div className="cv-number-control">
      <label htmlFor={id}>{label}</label>
      <div className="cv-number-stepper">
        <button
          type="button"
          aria-label={"Decrease " + label.toLowerCase()}
          disabled={value <= min}
          onClick={() => {
            setDraft(undefined);
            change(normalize(value - step));
          }}
        >
          −
        </button>
        <div className="cv-number-value">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            value={text}
            aria-invalid={!valid || undefined}
            aria-describedby={unit ? id + "-unit" : undefined}
            onChange={(event) => {
              const text = event.target.value;
              const number = Number(text);
              const next =
                text !== "" &&
                Number.isFinite(number) &&
                number >= min &&
                number <= max
                  ? normalize(number)
                  : value;
              setDraft({ value: next, text });
              change(next);
            }}
            onBlur={() => {
              if (text.trim() !== "" && Number.isFinite(number))
                change(normalize(number));
              setDraft(undefined);
            }}
          />
          {unit && <span id={id + "-unit"}>{unit}</span>}
        </div>
        <button
          type="button"
          aria-label={"Increase " + label.toLowerCase()}
          disabled={value >= max}
          onClick={() => {
            setDraft(undefined);
            change(normalize(value + step));
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
