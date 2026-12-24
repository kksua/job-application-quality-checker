export interface CvHighlightRequest {
  text?:string;
  texts?:string[];
  section?:string;
  mode?:"text"|"word"|"bullets";
  keepSuggestionsOpen?:boolean;
}

export function focusCvContent(text?: string, section?: string, options:Omit<CvHighlightRequest,"text"|"section">={}) {
  window.dispatchEvent(new CustomEvent("joblyst:focus-preview", {detail:{text,section,...options}}));
}

export type SuggestionGroup="repetition"|"bullet"|"ats"|"vague"|"contact";

export function reviewSuggestionGroup(group:SuggestionGroup) {
  window.dispatchEvent(new CustomEvent("joblyst:review-suggestions",{detail:{group}}));
}

