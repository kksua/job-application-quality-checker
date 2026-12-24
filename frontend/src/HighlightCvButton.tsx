import { focusCvContent } from "./workspaceEvents";
import type {CvHighlightRequest} from "./workspaceEvents";

export function HighlightCvButton({label,text,section,texts,mode}: CvHighlightRequest&{label:string}) {
  return <button type="button" className="highlight-cv-button"
    aria-label={`Highlight ${label} in CV`} title="Highlight relevant CV content"
    onClick={event=>{
      // Report navigation highlights all matches and keeps the suggestion list open.
      const fromReview=event.currentTarget.dataset.reviewNavigation==="true";
      delete event.currentTarget.dataset.reviewNavigation;
      const panel=event.currentTarget.closest(".workspace-suggestions-scroll");
      panel?.querySelectorAll("[data-active-suggestion]").forEach(el=>el.removeAttribute("data-active-suggestion"));
      const card=event.currentTarget.closest("article");if(card)card.dataset.activeSuggestion="true";
      focusCvContent(text,section,{texts,mode,keepSuggestionsOpen:fromReview});
    }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>
      <circle cx="12" cy="12" r="4"/><path d="M12 6v2m0 8v2M6 12h2m8 0h2"/>
    </svg>
  </button>;
}
