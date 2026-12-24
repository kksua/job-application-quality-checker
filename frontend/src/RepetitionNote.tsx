import type {RepetitionWarning} from "./types/analysis";
import {HighlightCvButton} from "./HighlightCvButton";
import "./repetition.css";

const labels={keyword_stuffing:"Keyword stuffing",action_verb:"Action verb",generic_phrase:"Generic phrase",duplicate_content:"Possible duplicate"};

export function RepetitionNote({warning}:{warning:RepetitionWarning}) {
  const label=labels[warning.kind];
  return <article className="tip repetition-note" data-suggestion-group="repetition" data-category={warning.kind==="duplicate_content"?"Duplicate":"Repeated"}>
    <div className="note-header"><span className="note-category">{label}</span>
      <HighlightCvButton label={`${label}: ${warning.term}`} texts={warning.passages.map(p=>p.text)} mode="bullets"/>
    </div>
    <p className="repetition-term"><strong>{warning.term}</strong><span> · {warning.count} {warning.kind==="duplicate_content"?"passages":"mentions"}</span></p>
    <span className="repetition-classification">{warning.classification==="optional_wording"?"Optional wording improvement":"Review possible duplicated content"}</span>
  </article>;
}
