import { useLiveReview } from "./useLiveReview";
import { askConfirmation } from "./confirmation";
import {readCvPreviewText} from "./cvDocumentText";
import { Navigation } from "./Navigation";
import { AnalysisReport, Suggestions } from "./AnalysisReport";
import { OriginalEditor } from "./OriginalEditor";
import {
  content,
  editBlock,
  preview,
  syncTemplate,
  type Original,
} from "./original";
import {CV_TEMPLATES,type CvTemplate} from "./templates";
type Revision = { pdf: Original; cv: StructuredCv | null };
import { Library, NameDialog } from "./Library";
import { useSavedCv } from "./useSavedCv";
import { stableKey, type Documents, type Snapshot } from "./api/documents";
import { Allowance, ScoreReview } from "./ScoreReview";
import type { Layout } from "./CvPreview";
import { useEffect, useRef, useState, useMemo, useCallback } from "react";

import { analyseTextApplication } from "./api/analysis";
import { importPdf, parseCv } from "./api/cv";
import { generateTailoringSuggestions, rewriteBullet } from "./api/tailoring";
import { EditorWorkspace } from "./EditorWorkspace";
import { HighlightCvButton } from "./HighlightCvButton";
import { FloatingAssistant } from "./FloatingAssistant";
import { CvConversation } from "./CvConversation";
import { CvPreview } from "./CvPreview";
import type { AnalysisResponse, TailoringResponse } from "./types/analysis";
import type { StructuredCv } from "./types/cv";

import "./App.css";
import "./layoutEditor.css";
import "./cvTypography.css";
import "./cvAssets.css";

const number = new Intl.NumberFormat("en");
function words(text: string) {
  const count = text.match(/\S+/g)?.length ?? 0;
  return number.format(count) + (count === 1 ? " word" : " words");
}

type CvInputMode = "text" | "pdf";

function App({
  store,
  signIn,
  leaveRef,
  account,
}: {
  store?: Documents;
  signIn?: () => void;
  leaveRef?: React.RefObject<() => boolean | Promise<boolean>>;
  account?: React.ReactNode;
}) {
  const [naming, setNaming] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [cvInputMode, setCvInputMode] = useState<CvInputMode>("pdf");

  const [cvText, setCvText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(
    null,
  );

  const [structuredCv, setStructuredCv] = useState<StructuredCv | null>(null);
  const [editorControlsHost, setEditorControlsHost] =
    useState<HTMLDivElement | null>(null);

  const [originalStructuredCv, setOriginalStructuredCv] =
    useState<StructuredCv | null>(null);

  const [parserMessage, setParserMessage] = useState<string | null>(null);

  const [parserMessageIsError, setParserMessageIsError] = useState(false);

  const [isLoading, setIsLoading] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [tailoringResult, setTailoringResult] =
    useState<TailoringResponse | null>(null);

  const [isTailoring, setIsTailoring] = useState(false);

  const [tailoringError, setTailoringError] = useState<string | null>(null);

  const [useSuggestedHeadline, setUseSuggestedHeadline] = useState(false);

  const [useSuggestedSummary, setUseSuggestedSummary] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resultsRef = useRef<HTMLElement | null>(null);

  const [layout, setLayout] = useState<Layout>();
  const [version, setVersion] = useState(0);
  const [readyPdf, setReadyPdf] = useState<Original>();
  const [pdf, setPdf] = useState<Original>();
  const [pdfError, setPdfError] = useState("");
  const [past, setPast] = useState<Revision[]>([]);
  const [future, setFuture] = useState<Revision[]>([]);
  const [design, setDesign] = useState<CvTemplate>();
  const [finishVersion, setFinishVersion] = useState<string>();
  const [exportHost, setExportHost] = useState<HTMLDivElement | null>(null);
  const [originalToolsHost,setOriginalToolsHost]=useState<HTMLDivElement|null>(null);
  const [exportedVersion, setExportedVersion] = useState<string>();
  function clearHistory() {
    setFinishVersion(undefined);
    setExportedVersion(undefined);
    setReadyPdf(undefined);
    setPast([]);
    setFuture([]);
    setDesign(undefined);
    setPdfError("");
  }
  function commit(value: Revision) {
    if (pdf) setPast([...past.slice(-39), { pdf, cv: structuredCv }]);
    setFuture([]);
    setPdf(value.pdf);
    setStructuredCv(value.cv);
  }
  function undo(redo = false) {
    const from = redo ? future : past;
    const target = from.at(-1);
    if (!target || !pdf) return;
    const now = { pdf, cv: structuredCv };
    setPast(redo ? [...past, now] : past.slice(0, -1));
    setFuture(redo ? future.slice(0, -1) : [...future, now]);
    setPdf({ ...target.pdf, active: pdf.active });
    setStructuredCv(target.cv);
    setVersion((v) => v + 1);
    resetTailoring();
  }
  function changeCv(next: StructuredCv) {
    if (pdf && structuredCv)
      commit({ pdf: syncTemplate(pdf, structuredCv, next), cv: next });
    else setStructuredCv(next);
  }
  function switchDesign(name: string) {
    if (pdf) setPdf({ ...pdf, active: name === "original" });
    setDesign(CV_TEMPLATES.find((t) => t.id === name)?.id);
    setVersion((v) => v + 1);
  }
  const [lastScore, setLastScore] = useState<{ key: string; score: number }>();
  const reviewKey = useMemo(
    () =>
      stableKey([
        structuredCv,
        layout,
        jobDescription,
        cvText,
        pdf?.active,
        pdf?.edits,
      ]),
    [structuredCv, layout, jobDescription, cvText, pdf],
  );
  const readCurrentPreview = useCallback(() => pdf?.active ? content(pdf) : Array.from(
    resultsRef.current?.querySelectorAll<HTMLElement>(".cv-preview-content") ?? [],
  ).map(readCvPreviewText).join("\n"), [pdf]);
  const liveReview = useLiveReview({analysis:analysisResult,draftKey:reviewKey,readText:readCurrentPreview,enabled:!!(structuredCv||pdf)&&(!pdf?.active||readyPdf===pdf),reviewInitial:pdf?.active?Object.keys(pdf.edits).length>0:structuredCv!==originalStructuredCv});
  useEffect(()=>{window.dispatchEvent(new Event("joblyst:clear-highlights"))},[liveReview.result]);
  const markExported = useCallback(
    () => setExportedVersion(reviewKey),
    [reviewKey],
  );
  const updatedScore =
    lastScore?.key === reviewKey ? lastScore.score : undefined;
  const canExport = !!analysisResult && !!(structuredCv || pdf);
  const snapshot = useMemo(
    () =>
      store && !isLoading && canExport && analysisResult
        ? {
            cvText,
            sourceFile: selectedFile ?? undefined,
            pdf,
            cv: structuredCv,
            original: originalStructuredCv,
            analysis: analysisResult,
            jobDescription,
            layout,
            updatedScore,
          }
        : null,
    [
      store,
      isLoading,
      canExport,
      selectedFile,
      pdf,
      structuredCv,
      originalStructuredCv,
      analysisResult,
      cvText,
      jobDescription,
      layout,
      updatedScore,
    ],
  );
  const savedCv = useSavedCv(store, snapshot);
  const { allowChange } = savedCv;
  useEffect(() => {
    if (leaveRef) leaveRef.current = allowChange;
    return () => {
      if (leaveRef) leaveRef.current = () => true;
    };
  }, [leaveRef, allowChange]);
  const [imported, setImported] =
    useState<Awaited<ReturnType<typeof importPdf>>>();
  const [reading, setReading] = useState(false);
  const generation = useRef(0);

  function restore(saved: Snapshot) {
    generation.current++;
    setReading(false);
    setIsTailoring(false);
    setParserMessage(null);
    setIsLoading(false);
    clearHistory();
    setPdf(saved.pdf);
    const sourceFile = saved.sourceFile ?? saved.pdf?.file;
    setCvInputMode(sourceFile ? "pdf" : "text");
    setSelectedFile(sourceFile ?? null);
    setImported(
      sourceFile ? { text: saved.cvText, cv: saved.original } : undefined,
    );
    setErrorMessage(null);
    resetTailoring();
    setCvText(saved.cvText);
    setJobDescription(saved.jobDescription);
    setStructuredCv(saved.cv);
    setOriginalStructuredCv(saved.original);
    setLayout(saved.layout);
    setDesign(saved.layout?.template);
    setAnalysisResult(saved.analysis);
    setLastScore(
      saved.updatedScore === undefined
        ? undefined
        : {
            key: stableKey([
              saved.cv,
              saved.layout,
              saved.jobDescription,
              saved.cvText,
              saved.pdf?.active,
              saved.pdf?.edits,
            ]),
            score: saved.updatedScore,
          },
    );
    setVersion((v) => v + 1);
  }
  async function loadFile(file: File) {
    if (!(await allowChange())) return;
    const id = ++generation.current;
    setIsLoading(false);
    setSelectedFile(file);
    setImported(undefined);
    setCvText("");
    setErrorMessage(null);
    resetResults();
    setReading(true);
    try {
      if (file.size > 5 * 1024 * 1024)
        throw new Error("The PDF must be 5 MB or smaller.");
      const result = await importPdf(file);
      if (id !== generation.current) return;
      setImported(result);
      setCvText(result.text);
    } catch (error) {
      if (id === generation.current)
        setErrorMessage(
          error instanceof Error ? error.message : "Could not read the file.",
        );
    } finally {
      if (id === generation.current) setReading(false);
    }
  }

  async function removeFile() {
    if (!(await allowChange())) return;
    setIsLoading(false);
    setErrorMessage(null);
    generation.current++;
    setReading(false);
    setSelectedFile(null);
    setImported(undefined);
    setCvText("");
    resetResults();

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function resetTailoring(): void {
    setTailoringResult(null);
    setTailoringError(null);
    setUseSuggestedHeadline(false);
    setUseSuggestedSummary(false);
  }

  async function changeInput(setValue: (value: string) => void, value: string) {
    // Update controlled fields synchronously unless a decision is needed.
    const allowed = allowChange();
    if (allowed !== true && !(await allowed)) return;
    setValue(value);
    invalidateAnalysis();
  }

  function invalidateAnalysis() {
    if (isLoading) {
      generation.current++;
      setIsLoading(false);
    }
    resetResults();
  }

  function resetResults(): void {
    savedCv.detach();
    clearHistory();
    setPdf(undefined);
    setAnalysisResult(null);
    setStructuredCv(null);
    setOriginalStructuredCv(null);
    setParserMessage(null);
    setParserMessageIsError(false);
    resetTailoring();
  }

  const hasCv = cvInputMode === "text" || !!selectedFile;
  const cvReady = hasCv && cvText.trim().length >= 20 && cvText.length <= 30000;
  const jobReady =
    jobDescription.trim().length >= 20 && jobDescription.length <= 30000;

  async function handleAnalyse(reanalyse = false): Promise<void> {
    if (!(await allowChange(reanalyse))) return;
    savedCv.detach();
    clearHistory();
    setPdf(undefined);
    setErrorMessage(null);
    setAnalysisResult(null);
    setStructuredCv(null);
    setOriginalStructuredCv(null);
    setParserMessage(null);
    setParserMessageIsError(false);
    resetTailoring();

    if (cvText.length > 30000 || jobDescription.length > 30000) {
      setErrorMessage("Each input must be 30,000 characters or fewer.");
      return;
    }
    if (!jobReady) {
      setErrorMessage(
        "Please enter a job description containing at least 20 characters.",
      );
      return;
    }

    if (hasCv && !cvReady) {
      setErrorMessage(
        "Please enter CV text containing at least 20 characters.",
      );
      return;
    }

    if (!hasCv) {
      setErrorMessage("Please upload a PDF CV.");
      return;
    }

    const id = ++generation.current;
    try {
      setIsLoading(true);

      setLayout(undefined);
      setLastScore(undefined);
      setVersion((v) => v + 1);
      const result = await analyseTextApplication({
        cvText,
        jobDescription,
      });

      if (id !== generation.current) return;
      if (cvInputMode === "pdf" && selectedFile) {
        try {
          const original = await preview(selectedFile, {}, 0);
          if (id !== generation.current) return;
          setPdf({
            file: selectedFile,
            blocks: original.blocks,
            edits: {},
            active: true,
            separate: cvText !== imported?.text,
          });
        } catch (e) {
          if (id !== generation.current) return;
          setPdfError(
            e instanceof Error ? e.message : "Original editing unavailable.",
          );
        }
      }
      setAnalysisResult(result);

      try {
        const parsedCv =
          (cvInputMode === "pdf" && cvText === imported?.text && imported.cv) ||
          (await parseCv({
            cvText,
            jobDescription,
          }));

        if (id !== generation.current) return;
        setStructuredCv(parsedCv);
        setOriginalStructuredCv(parsedCv);
        setParserMessage(null);
        setParserMessageIsError(false);
      } catch (error) {
        if (id !== generation.current) return;
        console.error("Structured CV parsing failed:", error);

        setStructuredCv(null);
        setOriginalStructuredCv(null);
        setParserMessage(
          "We analysed your application, but could not build the editable CV preview from this CV text.",
        );
        setParserMessageIsError(true);
      }
      window.setTimeout(() => {
        resultsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 100);
    } catch (error) {
      if (id !== generation.current) return;
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "The application could not be analysed.",
      );
    } finally {
      if (id === generation.current) setIsLoading(false);
    }
  }

  async function handleGenerateTailoring(): Promise<void> {
    const id = generation.current;
    setTailoringError(null);
    setUseSuggestedHeadline(false);
    setUseSuggestedSummary(false);

    try {
      setIsTailoring(true);

      const result = await generateTailoringSuggestions({
        cvText: pdf?.active ? content(pdf) : cvText,
        jobDescription,
      });

      if (id === generation.current) {
        setTailoringResult(result);
        window.dispatchEvent(new Event("joblyst:open-suggestions"));
      }
    } catch (error) {
      setTailoringError(
        error instanceof Error
          ? error.message
          : "AI tailoring suggestions could not be generated.",
      );
      window.dispatchEvent(new Event("joblyst:open-suggestions"));
    } finally {
      setIsTailoring(false);
    }
  }

  function useTailoredHeadline(): void {
    if (!tailoringResult) {
      return;
    }

    if (structuredCv)
      changeCv({ ...structuredCv, headline: tailoringResult.headline });
    setUseSuggestedHeadline(true);
  }
  function keepOriginalHeadline() {
    if (structuredCv)
      changeCv({
        ...structuredCv,
        headline: originalStructuredCv?.headline ?? null,
      });
    setUseSuggestedHeadline(false);
  }
  function useTailoredSummary() {
    if (structuredCv && tailoringResult)
      changeCv({ ...structuredCv, summary: tailoringResult.summary });
    setUseSuggestedSummary(true);
  }
  function keepOriginalSummary() {
    if (structuredCv)
      changeCv({
        ...structuredCv,
        summary: originalStructuredCv?.summary ?? null,
      });
    setUseSuggestedSummary(false);
  }

  const finished = canExport && exportedVersion === reviewKey;
  const reviewed = canExport && (finished || finishVersion === reviewKey);
  const steps = [
    {
      label: "Add your details",
      target: "details",
      available: true,
      complete: !!analysisResult,
    },
    {
      label: "Review & refine",
      target: "review",
      available: !!analysisResult,
      complete: reviewed,
    },
    {
      label: "Export CV",
      target: "finish",
      available: canExport,
      complete: finished,
    },
  ];
  const currentStep = steps.findIndex((step) => !step.complete);

  function navigateTo(target: string) {
    const section = document.getElementById(target);
    if (!section) return;
    if (target === "finish") setFinishVersion(reviewKey);
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "start" });
  }

  const tailoringControls = (<>
      {!tailoringResult && (
        <button
          type="button"
          className="ai-tailoring-button"
          onClick={handleGenerateTailoring}
          disabled={isTailoring}
        >
          {isTailoring ? (
            <>
              <span className="loading-spinner" aria-hidden="true" />
              Tailoring your CV...
            </>
          ) : (
            "Tailor my CV with AI"
          )}
        </button>
      )}
      <p className="tool-hint">
        Rewrite your headline and summary using only information in your CV.
      </p>
  </>);
  const tools = (
    <>

      {structuredCv && <div className="cv-editor-controls-slot" ref={setEditorControlsHost}/>}
      {pdf?.active && structuredCv && <CvPreview
        controlsOnly key={version} cv={structuredCv} onCvChange={changeCv}
        historyActions={<div className="cv-history-actions">
        <button type="button" aria-label="Undo original PDF edit" disabled={!past.length} onClick={()=>undo()} title="Undo"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12"/></svg></button>
        <button type="button" aria-label="Redo original PDF edit" disabled={!future.length} onClick={()=>undo(true)} title="Redo"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/></svg></button>
      </div>}
        initialTemplate={design} initialLayout={layout} onLayout={setLayout}
        controlsHost={editorControlsHost} onOriginal={()=>{}} onSelectTemplate={switchDesign}
      />}
      {!pdf?.active && tailoringControls}
    </>
  );
  const saveControls = canExport && !isLoading && (store || signIn) && (
    <div className="save-strip">
      {store && savedCv.card && (
        <span role="status">
          {savedCv.card.name} ·{" "}
          {savedCv.saving
            ? "Saving…"
            : savedCv.error
              ? "Save failed"
              : savedCv.dirty
                ? "Unsaved edits"
                : "Saved"}
        </span>
      )}
      {store && savedCv.error && !naming && (
        <span role="alert">{savedCv.error}</span>
      )}
      {store && savedCv.card && (savedCv.error || savedCv.dirty) && (
        <button disabled={savedCv.saving} onClick={() => void savedCv.save()}>
          {savedCv.error ? "Retry" : "Save now"}
        </button>
      )}
      <button
        disabled={savedCv.saving}
        onClick={() => (store ? setNaming(true) : signIn?.())}
      >
        {!store ? "Sign in to save" : savedCv.card ? "Save a copy" : "Save CV"}
      </button>
    </div>
  );
  function showEditor() {
    setLibraryOpen(false);
    window.scrollTo?.(0, 0);
  }
  return (
    <>
      <Navigation onHome={libraryOpen ? showEditor : undefined}>
        {store && (
          <nav aria-label="Workspace">
            <button
              aria-current={!libraryOpen ? "page" : undefined}
              onClick={showEditor}
            >
              Analyse
            </button>
            <button
              aria-current={libraryOpen ? "page" : undefined}
              disabled={savedCv.saving || isLoading}
              onClick={async () => {
                if (
                  savedCv.card &&
                  savedCv.dirty &&
                  !savedCv.error &&
                  !(await savedCv.save())
                )
                  return;
                setLibraryOpen(true);
                window.scrollTo?.(0, 0);
              }}
            >
              My CVs
            </button>
          </nav>
        )}
        {account && <div className="site-actions">{account}</div>}
      </Navigation>
      {store && naming && snapshot && (
        <NameDialog
          title={savedCv.card ? "Save a copy" : "Save CV"}
          initial={
            savedCv.card
              ? "Copy of " + savedCv.card.name
              : (selectedFile?.name.replace(/\.pdf$/i, "") ?? "")
          }
          action={savedCv.card ? "Save copy" : "Save CV"}
          busy={savedCv.saving}
          error={savedCv.copyError}
          close={() => {
            savedCv.clearCopyError();
            setNaming(false);
          }}
          submit={async (name) => {
            if (await savedCv.save(name)) setNaming(false);
          }}
        >
          <p>
            Save your CV, uploaded PDF when present, job description and scores
            privately to your account. Applied edits will save automatically.
          </p>
        </NameDialog>
      )}
      {store && libraryOpen && (
        <Library
          store={store}
          canLeave={async () =>
            (await allowChange()) &&
            (!!snapshot ||
              !(selectedFile || cvText || jobDescription) ||
              askConfirmation({
                section: "Analyse",
                title: "Discard your current inputs?",
                detail: "Your current CV and job description will be cleared.",
                action: "Discard",
                destructive: true,
              }))
          }
          open={(card, data) => {
            restore(data);
            savedCv.attach(card, data);
            setLibraryOpen(false);
            requestAnimationFrame(() => navigateTo("review"));
          }}
          start={() => {
            generation.current++;
            resetResults();
            setReading(false);
            setIsTailoring(false);
            setIsLoading(false);
            setImported(undefined);
            setSelectedFile(null);
            setCvText("");
            setJobDescription("");
            setErrorMessage(null);
            setCvInputMode("pdf");
            setLayout(undefined);
            setLastScore(undefined);
            showEditor();
          }}
          renamed={savedCv.renamed}
          removed={(card) => {
            if (card.id === savedCv.card?.id) savedCv.detach();
          }}
        />
      )}
      <main id="analyse" className="app-shell" hidden={libraryOpen}>
        <section className="hero">
          <h1>
            Analyse. Refine. <span>Apply.</span>
          </h1>
          <p>
            Compare your CV with a job description, get personalised suggestions
            and refine it with AI, all in one place.
          </p>
          <ol className="steps" aria-label="Analysis progress">
            {steps.map(({ label, target, available, complete }, index) => {
              const current = index === currentStep;
              const status = complete
                ? "complete"
                : current
                  ? "current"
                  : "pending";
              return (
                <li key={target} className={status}>
                  <button
                    disabled={!available}
                    aria-current={current ? "step" : undefined}
                    aria-label={label + ", " + status}
                    onClick={() => navigateTo(target)}
                  >
                    <span className="step-marker" aria-hidden="true">
                      {complete ? "✓" : "0" + (index + 1)}
                    </span>
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <span className="journey-status" role="status">
            {currentStep < 0
              ? "All steps complete"
              : "Step " +
                (currentStep + 1) +
                " of 3, " +
                steps[currentStep].label}
          </span>
        </section>
        <section
          className="workspace"
          id="details"
          aria-label="Add your details"
          tabIndex={-1}
        >
          <div className="input-grid">
            <section className="input-panel">
              <div className="section-heading-row input-panel-header">
                <h2>Your CV</h2>

                <div
                  className="input-toggle"
                  aria-label="Choose CV input method"
                >
                  <button
                    type="button"
                    className={cvInputMode === "text" ? "active" : ""}
                    onClick={async () => {
                      if (cvInputMode === "text") return;
                      if (!(await allowChange())) return;
                      generation.current++;
                      setReading(false);
                      setImported(undefined);
                      setSelectedFile(null);
                      setErrorMessage(null);
                      setCvInputMode("text");
                      invalidateAnalysis();
                    }}
                  >
                    Paste Text
                  </button>

                  <button
                    type="button"
                    className={cvInputMode === "pdf" ? "active" : ""}
                    onClick={async () => {
                      if (cvInputMode === "pdf") return;
                      if (!(await allowChange())) return;
                      setCvInputMode("pdf");
                      setErrorMessage(null);
                      invalidateAnalysis();
                    }}
                  >
                    Upload PDF
                  </button>
                </div>
              </div>

              {cvInputMode === "pdf" ? (
                <>
                  <div
                    className={
                      selectedFile ? "upload-area loaded" : "upload-area"
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.files[0])
                        void loadFile(e.dataTransfer.files[0]);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        fileInputRef.current?.click();
                      }
                    }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void loadFile(file);
                        event.target.value = "";
                      }}
                      hidden
                    />

                    <div className="upload-icon" aria-hidden="true">
                      PDF
                    </div>

                    {selectedFile ? (
                      <>
                        <p className="upload-file-name">{selectedFile.name}</p>

                        <p className="upload-helper">{words(cvText)}</p>
                        <span className="replace-label">Replace file</span>

                        <button
                          type="button"
                          className="remove-file-button"
                          onClick={(event) => {
                            event.stopPropagation();
                            removeFile();
                          }}
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="upload-file-name">
                          Upload your CV as a PDF
                        </p>

                        <p className="upload-helper">
                          Click to browse or drag your file here
                        </p>

                        <p className="upload-limit">Maximum file size: 5 MB</p>
                      </>
                    )}
                  </div>
                  {reading && <p role="status">Reading your PDF…</p>}
                  {imported && (
                    <>
                      <p className="extract-ok">
                        Text extracted. Check it before analysis.
                      </p>
                      <details className="extract-review">
                        <summary>Review extracted text</summary>
                        <label>
                          <textarea
                            aria-label="Review extracted text before analysis"
                            className="large-textarea"
                            value={cvText}
                            onChange={(event) =>
                              changeInput(setCvText, event.target.value)
                            }
                          />
                        </label>
                      </details>
                    </>
                  )}
                </>
              ) : (
                <textarea
                  className="large-textarea"
                  value={cvText}
                  onChange={(event) =>
                    changeInput(setCvText, event.target.value)
                  }
                  placeholder="Paste your CV text here..."
                  aria-label="CV text"
                />
              )}
              {cvInputMode === "text" && (
                <p className="word-count">{words(cvText)}</p>
              )}
            </section>

            <section className="input-panel">
              <div className="section-heading-row input-panel-header">
                <h2>Job description</h2>
              </div>

              <textarea
                className="large-textarea"
                value={jobDescription}
                onChange={(event) =>
                  changeInput(setJobDescription, event.target.value)
                }
                placeholder="Paste the complete job description here..."
                aria-label="Job description"
              />
              <p className="word-count">{words(jobDescription)}</p>
            </section>
          </div>

          <button
            type="button"
            className="analyse-button"
            onClick={() => void handleAnalyse()}
            disabled={isLoading || reading}
          >
            {isLoading ? (
              <>
                <span className="loading-spinner" aria-hidden="true" />
                Analysing your application...
              </>
            ) : (
              "Analyse my CV"
            )}
          </button>

          <Allowance />
          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}
        </section>

        {analysisResult && (
          <section
            ref={resultsRef}
            className="results-section"
            id="review"
            aria-label="Review & refine"
            tabIndex={-1}
          >
            <AnalysisReport
              result={analysisResult}
              review={liveReview.result ?? undefined}
              updated={!!analysisResult.original_analysis}
              onRun={() => {
                const button = resultsRef.current?.querySelector<HTMLButtonElement>(".cv-canvas-actions .primary");
                if (button) button.click(); else void handleAnalyse(true);
              }}
            />
            <EditorWorkspace
              bottomControls={(structuredCv || pdf) && (
              <ScoreReview
                key={reviewKey}
                savedScore={updatedScore}
                original={analysisResult.original_analysis ?? analysisResult}
                jobDescription={jobDescription}
                disabled={pdf?.active && readyPdf !== pdf}
                readPreview={readCurrentPreview}
                onScore={(score) => setLastScore({ key: reviewKey, score })}
                onReanalyse={(updated) => {
                  setAnalysisResult({...updated, original_analysis: analysisResult.original_analysis ?? analysisResult});
                  requestAnimationFrame(() => {
                    resultsRef.current?.focus({preventScroll:true});
                    resultsRef.current?.scrollIntoView({block:"start", behavior:window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
                  });
                }}
              />
            )}
              tools={!pdf?.active?tools:null}
              onToolsHost={setOriginalToolsHost}
              saveControls={saveControls} onExportHost={setExportHost}
              saveHint={!store?"Your edits are temporary. Export your CV to keep a copy.":undefined}
              notice={pdfError?<p role="status">Original layout unavailable. {pdfError}</p>:null}
              assistant={structuredCv?<FloatingAssistant><CvConversation
                cv={structuredCv} jobDescription={jobDescription} onCvChange={changeCv} key={version}
              /></FloatingAssistant>:null}
              suggestions={<>
                  {tailoringError && (
                    <p className="form-error" role="alert">
                      {tailoringError}
                    </p>
                  )}

                  {tailoringResult && (
                    <div className="ai-suggestions">
                      <article className="ai-suggestion-card" data-category="AI">
                        <div className="note-header"><span className="note-category">AI · Headline</span><HighlightCvButton label="suggested headline" section="header"/></div>
                        <div className="ai-suggestion-title">
                          <div>
                            <h3>{tailoringResult.headline}</h3>
                          </div>

                          {useSuggestedHeadline && (
                            <span className="accepted-badge">✓ Accepted</span>
                          )}
                        </div>

                        <div className="ai-suggestion-actions">
                          <button
                            type="button"
                            className={
                              useSuggestedHeadline
                                ? "suggestion-button secondary"
                                : "suggestion-button"
                            }
                            onClick={useTailoredHeadline}
                          >
                            Use suggestion
                          </button>

                          <button
                            type="button"
                            className="suggestion-button secondary"
                            onClick={keepOriginalHeadline}
                          >
                            Keep original
                          </button>
                        </div>
                      </article>

                      <article className="ai-suggestion-card" data-category="AI">
                        <div className="note-header"><span className="note-category">AI · Summary</span><HighlightCvButton label="suggested summary" section="profile"/></div>
                        <div className="ai-suggestion-title">
                          <div>
                            <p className="suggested-summary">
                              {tailoringResult.summary}
                            </p>
                          </div>

                          {useSuggestedSummary && (
                            <span className="accepted-badge">✓ Accepted</span>
                          )}
                        </div>

                        <div className="ai-suggestion-actions">
                          <button
                            type="button"
                            className={
                              useSuggestedSummary
                                ? "suggestion-button secondary"
                                : "suggestion-button"
                            }
                            onClick={useTailoredSummary}
                          >
                            Use suggestion
                          </button>

                          <button
                            type="button"
                            className="suggestion-button secondary"
                            onClick={keepOriginalSummary}
                          >
                            Keep original
                          </button>
                        </div>
                      </article>

                      <button
                        type="button"
                        className="regenerate-button"
                        onClick={handleGenerateTailoring}
                        disabled={isTailoring}
                      >
                        {isTailoring
                          ? "Regenerating..."
                          : "↻ Generate another version"}
                      </button>
                    </div>
                  )}
                  {liveReview.error && <p className="suggestion-refresh-error" role="status">{liveReview.error}</p>}
                  <Suggestions result={liveReview.result ?? analysisResult} />
              </>}
            >
                {pdf?.active ? (
                  <OriginalEditor
                    tools={tools}
                    controlsHost={originalToolsHost} externalZoom
                    onSelectBlock={()=>window.dispatchEvent(new Event("joblyst:open-editing"))}
                    pdf={pdf}
                    onReady={setReadyPdf}
                    exportHost={exportHost}
                    onExport={markExported}
                    job={jobDescription}
                    onApply={(block, value) =>
                      commit(editBlock(pdf, structuredCv, block, value))
                    }
                  />
                ) : structuredCv ? (
                  <div className="cv-conversation-workspace" key={version}>
                    <CvPreview
                      exportHost={exportHost}
                      onExport={markExported}
                      initialTemplate={design}
                      initialLayout={layout}
                      onLayout={setLayout}
                      onOriginal={pdf?()=>switchDesign("original"):undefined}
                      cv={structuredCv}
                      onCvChange={changeCv}
                      controlsHost={editorControlsHost}
                      onRewriteBullet={async ({ bullet, cvContext }) => {
                        const result = await rewriteBullet({
                          bullet,
                          cvContext,
                          jobDescription,
                        });

                        return result.rewrittenBullet;
                      }}
                    />
                  </div>
                ) : (
                  <section
                    className="cv-preview-empty"
                    role={parserMessageIsError ? "alert" : "status"}
                  >
                    <h2>Structured CV preview unavailable</h2>

                    <p>
                      {parserMessage ??
                        "No editable CV preview is available for this analysis."}
                    </p>
                  </section>
                )}

            </EditorWorkspace>


          </section>
        )}
      </main>
    </>
  );
}
export default App;
