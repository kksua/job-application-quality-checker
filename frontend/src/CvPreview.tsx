import {ProfilePhoto} from "./ProfilePhoto";
import {getPhotoSettings} from "./photoSettings";
import {DateRangeEditor} from "./DateRangeEditor";
import {DATE_FORMATS,DateFormatContext,displayDate,displayRange,type DateFormat} from "./dateFormat";
import { NumberControl } from "./NumberControl";
import "./blueProfessional.css";
import { askConfirmation } from "./confirmation";
import {CV_TEMPLATES,type CvTemplate} from "./templates"
import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type RefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { exportPreviewPdf } from "./cvExport";
import {
  paginateCvSections,
  type CvSectionId,
  type SectionPlacement,
} from "./cvPagination";
import type {
  AwardItem,
  CertificationItem,
  DateRange,
  EducationItem,
  ExperienceItem,
  LanguageItem,
  ProjectItem,
  SkillGroup,
  StructuredCv,
} from "./types/cv";

export interface Layout {
  template: CvTemplate;
  sectionOrder: CvSectionId[];
  sectionTitles: typeof SECTION_LABELS;
  hiddenSections: CvSectionId[];
  sectionPlacements: ReturnType<typeof defaultSectionPlacements>;
  wideSections: CvSectionId[];
  sidebarWidth: number;
  fontSize: number;
  lineSpacing: number;
  linkedProjectTitles: number[];
  bodyFontSize?: number;
  headingFontSize?: number;
  fontFamily?: "Arial" | "Georgia" | "Verdana";
  dateFormat?:DateFormat;
}

interface CvPreviewProps {
  exportHost?: HTMLDivElement | null;
  onExport?: () => void;
  initialTemplate?:CvTemplate;
  initialLayout?: Layout;
  onLayout?: (layout:Layout)=>void;
  cv: StructuredCv;
  onCvChange: (cv: StructuredCv) => void;
  controlsHost?: HTMLDivElement | null;
  controlsOnly?: boolean;
  historyActions?: React.ReactNode;
  onOriginal?:()=>void;
  onSelectTemplate?:(template:CvTemplate)=>void;
  onRewriteBullet?: (request: BulletRewriteRequest) => Promise<string>;
}

function projectBulletsFromEditor(value: string): string[] {
  const safeValue = safeRichHtml(value);
  const doc = new DOMParser().parseFromString(safeValue, "text/html");
  if (doc.body.querySelector("ol")) {
    return [safeValue];
  }
  return formattedTextLines(safeValue);
}

function listTypeForBullets(bullets: string[]): ListStyle {
  return bullets.some((bullet) => /<ol(\s|>)/i.test(bullet))
    ? "number"
    : "bullet";
}

function moveEntry<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }
  const reordered = [...items];
  const [entry] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, entry);
  return reordered;
}

interface CvEntryDragState {
  collectionId: string;
  index: number;
}

function CvEditorSkillChips({
  category,
  onChange,
  skills,
}: {
  category: string;
  onChange: (skills: string[]) => void;
  skills: string[];
}) {
  const [newSkill, setNewSkill] = useState("");
  const [draggedSkill, setDraggedSkill] = useState<number | null>(null);

  function moveSkill(fromIndex: number, toIndex: number): void {
    onChange(moveEntry(skills, fromIndex, toIndex));
  }

  function addSkill(): void {
    const skill = newSkill.trim();
    if (!skill) return;
    onChange([...skills, skill]);
    setNewSkill("");
  }

  return (
    <div className="cv-editor-skill-field">
      <span className="cv-editor-skill-label">Skills</span>
      <div className="cv-editor-skill-chips">
        {skills.map((skill, index) => (
          <span
            className="cv-editor-skill-chip"
            draggable
            key={`${skill}-${index}`}
            onDragEnd={() => setDraggedSkill(null)}
            onDragOver={(event) => event.preventDefault()}
            onDragStart={() => setDraggedSkill(index)}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedSkill !== null) moveSkill(draggedSkill, index);
              setDraggedSkill(null);
            }}
          >
            <span>{skill}</span>
            <button
              aria-label={`Delete skill ${skill}`}
              onClick={() => onChange(skills.filter((_, itemIndex) => itemIndex !== index))}
              type="button"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="cv-editor-add-skill">
        <input
          aria-label={`Add a skill to ${category}`}
          onChange={(event) => setNewSkill(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addSkill();
            }
          }}
          placeholder="Add a skill"
          value={newSkill}
        />
        <button
          aria-label={`Add skill to ${category}`}
          onClick={addSkill}
          type="button"
        >
          Add
        </button>
      </div>
    </div>
  );
}

const CV_SECTIONS: Array<{ id: CvSectionId; label: string }> = [
  { id: "profile", label: "Profile" },
  { id: "experience", label: "Experience" },
  { id: "education", label: "Education" },
  { id: "projects", label: "Projects" },
  { id: "skills", label: "Skills" },
  { id: "languages", label: "Languages" },
  { id: "awards", label: "Awards" },
  { id: "certifications", label: "Certifications" },
];
const SECTION_LABELS = Object.fromEntries(
  CV_SECTIONS.map(({ id, label }) => [id, label]),
) as Record<CvSectionId, string>;

const BLUE_ORDER: CvSectionId[] = [
  "profile", "skills", "experience", "projects", "education",
  "languages", "certifications", "awards",
];
function templateOrder(template: CvTemplate) {
  return template === "blue-professional" ? BLUE_ORDER : CV_SECTIONS.map(({id})=>id);
}
const TEMPLATES_WITH_SIDEBAR = new Set<CvTemplate>([
  "modern",
  "executive",
  "creative",
  "compact",
]);

function defaultSectionPlacements(
  template: CvTemplate,
): Record<CvSectionId, SectionPlacement> {
  const useSidebar = TEMPLATES_WITH_SIDEBAR.has(template);
  const sidebarSections: CvSectionId[] = [
    "skills",
    "languages",
    "certifications",
    "awards",
  ];

  return Object.fromEntries(
    CV_SECTIONS.map(({ id }) => [
      id,
      useSidebar && sidebarSections.includes(id) ? "sidebar" : "main",
    ]),
  ) as Record<CvSectionId, SectionPlacement>;
}

interface BulletRewriteRequest {
  bullet: string;
  cvContext: string;
}

interface EditableTextProps {
  ariaLabel?: string;
  className?: string;
  defaultList?: ListStyle;
  editMode: boolean;
  onChange: (value: string) => void;
  showListMarkers?: boolean;
  value: string | null;
}

type ContactKey =
  | "email"
  | "phone"
  | "location"
  | "linkedin"
  | "github"
  | "portfolio";

interface ContactItem {
  key: ContactKey;
  value: string | null;
}

interface ActiveBulletRewrite {
  bulletId: string;
  error: string | null;
  isLoading: boolean;
  originalBullet: string;
  rewrittenBullet: string | null;
}

interface BulletRewriteTarget {
  bullet: string;
  bulletId: string;
  entryContext: string;
}

interface DiffWord {
  status: "same" | "added" | "removed";
  value: string;
}

const LINK_PATTERN = /(https?:\/\/[^\s|]+|www\.[^\s|]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi;

function linkHref(value: string): string {
  if (value.includes("@") && !value.toLowerCase().startsWith("http")) {
    return `mailto:${value}`;
  }

  if (value.toLowerCase().startsWith("www.")) {
    return `https://${value}`;
  }

  return value;
}

function LinkifiedText({
  className,
  value,
}: {
  className?: string;
  value: string | null;
}) {
  if (!value) {
    return <span className={className}>{value}</span>;
  }

  const parts: ReactNode[] = [];
  let lastIndex = 0;

  value.replace(LINK_PATTERN, (match, _captured: string, offset: number) => {
    if (offset > lastIndex) {
      parts.push(value.slice(lastIndex, offset));
    }

    parts.push(
      <a
        className="cv-preview-link"
        href={linkHref(match)}
        key={`${match}-${offset}`}
        rel="noreferrer"
        target="_blank"
      >
        {match}
      </a>,
    );
    lastIndex = offset + match.length;

    return match;
  });

  if (lastIndex < value.length) {
    parts.push(value.slice(lastIndex));
  }

  return <span className={className}>{parts}</span>;
}

// Coerces malformed parser fields into safe strings for rendering.
function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function textOrFallback(value: unknown, fallback: string): string {
  return textOrNull(value) ?? fallback;
}

function listOfText(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map((item) => textOrNull(item))
        .filter((item): item is string => item !== null)
    : [];
}

function listOfObjects<T>(value: unknown, mapper: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(mapper) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeDates(value: unknown): DateRange {
  const source = record(value);

  return {
    startDate: textOrNull(source.startDate),
    endDate: textOrNull(source.endDate),
    ...(typeof source.customText==="string"?{customText:source.customText}:{}),
  };
}

// Shields the preview from partial or weird parser output without changing backend schemas.
function normalizeStructuredCv(cv: StructuredCv): StructuredCv {
  const source = record(cv);
  const personalInfo = record(source.personalInfo);

  return {
    personalInfo: {
      fullName: textOrNull(personalInfo.fullName),
      email: textOrNull(personalInfo.email),
      phone: textOrNull(personalInfo.phone),
      location: textOrNull(personalInfo.location),
      linkedin: textOrNull(personalInfo.linkedin),
      github: textOrNull(personalInfo.github),
      portfolio: textOrNull(personalInfo.portfolio),
      photoUrl: textOrNull(personalInfo.photoUrl),
      ...(personalInfo.photoSettings ? {photoSettings:getPhotoSettings(personalInfo.photoSettings)} : {}),
      ...Object.fromEntries(["linkedinLabel","githubLabel","portfolioLabel"]
        .filter(key=>typeof personalInfo[key]==="string").map(key=>[key,personalInfo[key]])),
    },
    headline: textOrNull(source.headline),
    summary: textOrNull(source.summary),
    experience: listOfObjects(source.experience, (item) => {
      const entry = record(item);

      return {
        company: textOrFallback(entry.company, "Unknown company"),
        jobTitle: textOrFallback(entry.jobTitle, "Untitled role"),
        location: textOrNull(entry.location),
        dates: normalizeDates(entry.dates),
        bullets: listOfText(entry.bullets),
      };
    }),
    education: listOfObjects(source.education, (item) => {
      const entry = record(item);

      return {
        institution: textOrFallback(entry.institution, "Unknown institution"),
        degree: textOrFallback(entry.degree, "Untitled education"),
        fieldOfStudy: textOrNull(entry.fieldOfStudy),
        location: textOrNull(entry.location),
        dates: normalizeDates(entry.dates),
        description: textOrNull(entry.description),
        details: listOfText(entry.details),
      };
    }),
    projects: listOfObjects(source.projects, (item) => {
      const entry = record(item);

      return {
        name: textOrFallback(entry.name, "Untitled project"),
        subtitle: textOrNull(entry.subtitle),
        organization: textOrNull(entry.organization),
        location: textOrNull(entry.location),
        dates: normalizeDates(entry.dates),
        description: textOrNull(entry.description),
        bullets: listOfText(entry.bullets),
        technologies: listOfText(entry.technologies),
        url: textOrNull(entry.url),
        ...(typeof entry.urlLabel==="string"?{urlLabel:entry.urlLabel}:{}),
      };
    }),
    skillGroups: listOfObjects(source.skillGroups, (item) => {
      const entry = record(item);

      return {
        category: textOrFallback(entry.category, "Skills"),
        skills: listOfText(entry.skills),
      };
    }),
    awards: listOfObjects(source.awards, (item) => {
      const entry = record(item);

      return {
        title: textOrFallback(entry.title, "Untitled award"),
        organization: textOrNull(entry.organization),
        date: textOrNull(entry.date),
        placement: textOrNull(entry.placement),
        description: textOrNull(entry.description),
        bullets: listOfText(entry.bullets),
      };
    }),
    certifications: listOfObjects(source.certifications, (item) => {
      const entry = record(item);

      return {
        name: textOrFallback(entry.name, "Untitled certification"),
        issuer: textOrNull(entry.issuer),
        date: textOrNull(entry.date),
        credentialId: textOrNull(entry.credentialId),
        url: textOrNull(entry.url),
      };
    }),
    languages: listOfObjects(source.languages, (item) => {
      const entry = record(item);

      return {
        language: textOrFallback(entry.language, "Language"),
        proficiency: textOrNull(entry.proficiency),
        certification: textOrNull(entry.certification),
        score: textOrNull(entry.score),
      };
    }),
  };
}

const formatDateRange=displayRange;

function parseDateRangeValue(value: string): DateRange {
  const [startDate, endDate] = value.split(" - ", 2);

  return {
    startDate: startDate.trim() || null,
    endDate: endDate?.trim() || null,
  };
}

type TextAlignment = "left" | "center" | "right" | "justify";
type ListStyle = "none" | "bullet" | "number";

interface TextFormat {
  alignment: TextAlignment;
  bold: boolean;
  italic: boolean;
  list: ListStyle;
}

interface EditorHistory {
  cv: StructuredCv;
  layout: Layout;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function textFormat(value: string): TextFormat {
  return {
    alignment: value.match(/text-align:\s*(center|right|justify)/)?.[1] as
      | TextAlignment
      | undefined ?? "left",
    bold: /<(strong|b)(\s|>)/i.test(value),
    italic: /<(em|i)(\s|>)/i.test(value),
    list: /<ol(\s|>)/i.test(value)
      ? "number"
      : /<ul(\s|>)/i.test(value)
        ? "bullet"
        : "none",
  };
}

function plainText(value: string): string {
  if (!/<[a-z][\s\S]*>/i.test(value)) return value;
  const doc = new DOMParser().parseFromString(value, "text/html");
  const lines: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      lines.push(node.textContent ?? "");
      return;
    }
    if (!(node instanceof Element)) return;
    if (node.tagName === "LI") {
      lines.push(`${node.textContent ?? ""}\n`);
      return;
    }
    if (node.tagName === "BR") {
      lines.push("\n");
      return;
    }
    Array.from(node.childNodes).forEach(visit);
    if (["P", "DIV"].includes(node.tagName)) lines.push("\n");
  };
  Array.from(doc.body.childNodes).forEach(visit);
  return lines.join("").replace(/\n{2,}/g, "\n").trim();
}

function formattedTextLines(value: string): string[] {
  if (!/<[a-z][\s\S]*>/i.test(value)) {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  const doc = new DOMParser().parseFromString(value, "text/html");
  const firstList = doc.body.querySelector("ul, ol");
  let listAlignment: string | undefined;
  let ancestor = firstList?.parentElement ?? null;
  while (ancestor && ancestor !== doc.body && !listAlignment) {
    listAlignment = ancestor
      .getAttribute("style")
      ?.match(/text-align:\s*(left|center|right|justify)/i)?.[1]
      .toLowerCase();
    ancestor = ancestor.parentElement;
  }
  const listItems = Array.from(doc.body.querySelectorAll("li"));
  if (listItems.length > 0) {
    return listItems
      .map((item) => {
        const line = safeRichHtml(item.innerHTML);
        return listAlignment
          ? `<div style="text-align:${listAlignment}">${line}</div>`
          : line;
      })
      .filter((line) => plainText(line).trim());
  }

  const alignedContainer =
    doc.body.children.length === 1 &&
    doc.body.firstElementChild?.tagName === "DIV"
      ? doc.body.firstElementChild
      : null;
  const alignment = alignedContainer
    ?.getAttribute("style")
    ?.match(/text-align:\s*(left|center|right|justify)/i)?.[1]
    .toLowerCase();
  const content = alignedContainer?.innerHTML ?? doc.body.innerHTML;
  const lines = content
    .split(/<br\s*\/?>/i)
    .map((line) => safeRichHtml(line))
    .filter((line) => plainText(line).trim());

  return alignment
    ? lines.map((line) => `<div style="text-align:${alignment}">${line}</div>`)
    : lines;
}

function formattedText(value: string, format: TextFormat): string {
  const lines = plainText(value).split(/\r?\n/);
  const formatLine = (line: string) => {
    let html = escapeHtml(line);
    if (format.bold) html = `<strong>${html}</strong>`;
    if (format.italic) html = `<em>${html}</em>`;
    return html;
  };
  let html = lines
    .map(formatLine)
    .filter((line) => line !== "")
    .join("<br>");
  if (format.list !== "none") {
    const items = lines.filter((line) => line.trim());
    const tag = format.list === "number" ? "ol" : "ul";
    html = `<${tag}>${items.map((line) => `<li>${formatLine(line)}</li>`).join("")}</${tag}>`;
  }
  if (format.alignment !== "left") {
    html = `<div style="text-align:${format.alignment}">${html}</div>`;
  }
  return html;
}

function safeRichHtml(value: string): string {
  const doc = new DOMParser().parseFromString(value, "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "UL", "OL", "LI", "BR", "DIV"]);
  const clean = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? "");
    if (!(node instanceof Element)) return "";
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT"].includes(node.tagName)) return "";
    const content = Array.from(node.childNodes).map(clean).join("");
    if (!allowed.has(node.tagName)) return content;
    const alignment = node
      .getAttribute("style")
      ?.match(/text-align:\s*(left|center|right|justify)/i)?.[1]
      .toLowerCase();
    const style =
      node.tagName === "DIV" && alignment
        ? ` style="text-align:${alignment}"`
        : "";
    return `<${node.tagName.toLowerCase()}${style}>${content}</${node.tagName.toLowerCase()}>`;
  };
  return Array.from(doc.body.childNodes).map(clean).join("");
}

function EditableText({
  ariaLabel,
  className,
  defaultList = "none",
  showListMarkers = false,
  editMode,
  onChange,
  value,
}: EditableTextProps) {
  if (!editMode) {
    if (value && /<[a-z][\s\S]*>/i.test(value)) {
      return (
        <span
          className={className}
          dangerouslySetInnerHTML={{ __html: safeRichHtml(value) }}
        />
      );
    }
    return <LinkifiedText className={className} value={value} />;
  }

  const currentValue = value ?? "";
  const detectedFormat = textFormat(currentValue);
  const format: TextFormat = {
    ...detectedFormat,
    list:
      detectedFormat.list === "none" ? defaultList : detectedFormat.list,
  };
  const editorValue = plainText(currentValue)
    .split(/\r?\n/)
    .map((line, index) => {
      if (!showListMarkers || !line.trim()) return line;
      if (format.list === "number") return `${index + 1}. ${line}`;
      if (format.list === "bullet") return `• ${line}`;
      return line;
    })
    .join("\n");
  const changeFormat = (nextFormat: Partial<TextFormat>) =>
    onChange(
      formattedText(currentValue, {
        ...format,
        ...nextFormat,
      }),
    );

  return (
    <span className="cv-rich-text-editor">
      <span className="cv-rich-text-toolbar" aria-label="Text formatting">
        <button
          aria-label="Bold text"
          aria-pressed={format.bold}
          onClick={() => changeFormat({ bold: !format.bold })}
          type="button"
        >
          B
        </button>
        <button
          aria-label="Italic text"
          aria-pressed={format.italic}
          onClick={() => changeFormat({ italic: !format.italic })}
          type="button"
        >
          <i>I</i>
        </button>
        {(["left", "center", "right", "justify"] as const).map((alignment) => (
          <button
            aria-label={`Align ${alignment}`}
            aria-pressed={format.alignment === alignment}
            key={alignment}
            onClick={() => changeFormat({ alignment })}
            type="button"
          >
            <svg aria-hidden="true" viewBox="0 0 18 18">
              {alignment === "left" ? (
                <>
                  <path d="M2 3h14M2 7h10M2 11h14M2 15h10" />
                </>
              ) : alignment === "center" ? (
                <>
                  <path d="M2 3h14M4 7h10M2 11h14M4 15h10" />
                </>
              ) : alignment === "right" ? (
                <>
                  <path d="M2 3h14M6 7h10M2 11h14M6 15h10" />
                </>
              ) : (
                <>
                  <path d="M2 3h14M2 7h14M2 11h14M2 15h14" />
                </>
              )}
            </svg>
          </button>
        ))}
        <button
          aria-label="Bulleted list"
          aria-pressed={format.list === "bullet"}
          onClick={() =>
            changeFormat({
              list: format.list === "bullet" ? "none" : "bullet",
            })
          }
          type="button"
        >
          • List
        </button>
        <button
          aria-label="Numbered list"
          aria-pressed={format.list === "number"}
          onClick={() =>
            changeFormat({
              list: format.list === "number" ? "none" : "number",
            })
          }
          type="button"
        >
          1. List
        </button>
      </span>
      <textarea
        className={`cv-preview-editable ${className ?? ""}`}
        aria-label={ariaLabel ?? "CV text field"}
        data-export-html={safeRichHtml(currentValue)}
        onChange={(event) => {
          const cleanValue = showListMarkers
            ? event.target.value
                .split(/\r?\n/)
                .map((line) =>
                  line.replace(/^\s*(?:[•*-]|\d+[.)])\s*/, ""),
                )
                .join("\n")
            : event.target.value;
          onChange(formattedText(cleanValue, format));
        }}
        rows={Math.max(3, Math.min(8, editorValue.split("\n").length))}
        value={editorValue}
      />
    </span>
  );
}

function contactItems(
  cv: StructuredCv,
  includeEmpty: boolean,
): ContactItem[] {
  const items: ContactItem[] = [
    { key: "email", value: cv.personalInfo.email },
    { key: "phone", value: cv.personalInfo.phone },
    { key: "location", value: cv.personalInfo.location },
    { key: "linkedin", value: cv.personalInfo.linkedin },
    { key: "github", value: cv.personalInfo.github },
    { key: "portfolio", value: cv.personalInfo.portfolio },
  ];

  return includeEmpty ? items : items.filter((item) => Boolean(item.value));
}

function hasAnyContent(items: unknown[]): boolean {
  return items.length > 0;
}

function cvContentWeight(cv: StructuredCv): number {
  return (
    cv.experience.length * 3 +
    cv.experience.reduce((total, item) => total + item.bullets.length, 0) +
    cv.education.length * 2 +
    cv.projects.length * 3 +
    cv.projects.reduce((total, item) => total + item.bullets.length, 0) +
    cv.skillGroups.length +
    cv.languages.length +
    cv.awards.length * 2 +
    cv.certifications.length * 2
  );
}

// Tightens dense CVs while keeping the A4 page dimensions unchanged.
function shouldUseDenseLayout(cv: StructuredCv): boolean {
  return cvContentWeight(cv) >= 28;
}

function compactLines(lines: Array<string | null | undefined>): string {
  return lines.filter(Boolean).join("\n");
}

function buildExperienceContext(item: ExperienceItem): string {
  return compactLines([
    `Experience: ${item.jobTitle} at ${item.company}`,
    item.location ? `Location: ${item.location}` : null,
    formatDateRange(item.dates) ? `Dates: ${formatDateRange(item.dates)}` : null,
    item.bullets.length > 0 ? `Bullets: ${item.bullets.join(" | ")}` : null,
  ]);
}

function buildProjectContext(item: ProjectItem): string {
  return compactLines([
    `Project: ${item.name}`,
    item.subtitle ? `Subtitle: ${item.subtitle}` : null,
    item.organization ? `Organization: ${item.organization}` : null,
    item.description ? `Description: ${item.description}` : null,
    item.technologies.length > 0
      ? `Technologies: ${item.technologies.join(", ")}`
      : null,
    item.bullets.length > 0 ? `Bullets: ${item.bullets.join(" | ")}` : null,
  ]);
}

function buildCvRewriteContext(
  cv: StructuredCv,
  entryContext: string,
): string {
  return compactLines([
    cv.headline ? `Headline: ${cv.headline}` : null,
    cv.summary ? `Summary: ${cv.summary}` : null,
    cv.skillGroups.length > 0
      ? `Skills: ${cv.skillGroups
          .map((group) => `${group.category}: ${group.skills.join(", ")}`)
          .join(" | ")}`
      : null,
    entryContext,
  ]);
}

function words(value: string): string[] {
  return value.trim().split(/\s+/).filter(Boolean);
}

function diffWords(originalValue: string, rewrittenValue: string): DiffWord[] {
  const originalWords = words(originalValue);
  const rewrittenWords = words(rewrittenValue);
  const table = Array.from({ length: originalWords.length + 1 }, () =>
    Array.from({ length: rewrittenWords.length + 1 }, () => 0),
  );

  for (let originalIndex = 1; originalIndex <= originalWords.length; originalIndex += 1) {
    for (let rewrittenIndex = 1; rewrittenIndex <= rewrittenWords.length; rewrittenIndex += 1) {
      if (originalWords[originalIndex - 1] === rewrittenWords[rewrittenIndex - 1]) {
        table[originalIndex][rewrittenIndex] =
          table[originalIndex - 1][rewrittenIndex - 1] + 1;
      } else {
        table[originalIndex][rewrittenIndex] = Math.max(
          table[originalIndex - 1][rewrittenIndex],
          table[originalIndex][rewrittenIndex - 1],
        );
      }
    }
  }

  const changes: DiffWord[] = [];
  let originalIndex = originalWords.length;
  let rewrittenIndex = rewrittenWords.length;

  while (originalIndex > 0 || rewrittenIndex > 0) {
    if (
      originalIndex > 0 &&
      rewrittenIndex > 0 &&
      originalWords[originalIndex - 1] === rewrittenWords[rewrittenIndex - 1]
    ) {
      changes.unshift({
        status: "same",
        value: rewrittenWords[rewrittenIndex - 1],
      });
      originalIndex -= 1;
      rewrittenIndex -= 1;
    } else if (
      rewrittenIndex > 0 &&
      (originalIndex === 0 ||
        table[originalIndex][rewrittenIndex - 1] >=
          table[originalIndex - 1][rewrittenIndex])
    ) {
      changes.unshift({
        status: "added",
        value: rewrittenWords[rewrittenIndex - 1],
      });
      rewrittenIndex -= 1;
    } else if (originalIndex > 0) {
      changes.unshift({
        status: "removed",
        value: originalWords[originalIndex - 1],
      });
      originalIndex -= 1;
    }
  }

  return changes;
}

function CvSection({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <section className="cv-preview-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function CvEditorField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string | null;
}) {
  const plainValue = plainText(value ?? "");
  const multiline =
    plainValue.includes("\n") ||
    /description|profile text|one per line/i.test(label);

  return (
    <label className="cv-editor-field">
      <span>{label}</span>
      {multiline ? (
        <textarea
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
          rows={Math.max(3, plainValue.split(/\r?\n/).length)}
          value={plainValue}
        />
      ) : (
        <input
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
          type="text"
          value={plainValue}
        />
      )}
    </label>
  );
}

function CvEditorRichField({
  defaultList,
  label,
  onChange,
  showListMarkers,
  value,
}: {
  defaultList?: ListStyle;
  label: string;
  onChange: (value: string) => void;
  showListMarkers?: boolean;
  value: string | null;
}) {
  return (
    <label className="cv-editor-field cv-editor-rich-field">
      <span>{label}</span>
      <EditableText
        ariaLabel={label}
        defaultList={defaultList}
        editMode
        onChange={onChange}
        showListMarkers={showListMarkers}
        value={value}
      />
    </label>
  );
}

function CvEditorBulletList({
  bullets,
  label,
  onChange,
  preserveListType = false,
}: {
  bullets: string[];
  label: string;
  onChange: (bullets: string[]) => void;
  preserveListType?: boolean;
}) {
  return (
      <CvEditorRichField
        label={label}
        defaultList={listTypeForBullets(bullets)}
        onChange={(value) =>
          onChange(
            preserveListType
              ? projectBulletsFromEditor(value)
              : formattedTextLines(value),
          )
        }
        showListMarkers
        value={bullets.join("\n")}
      />
  );
}

const EntryNavigation = createContext<{
  selected?: string;
  select: (key?: string) => void;
}>({select:()=>{}});

function CvEditorEntryCard({
  ariaLabel,
  children,
  collectionId,
  draggedEntryRef,
  index,
  metadata,
  onDelete,
  onMove,
  subtitle,
  title,
}: {
  ariaLabel: string;
  children: ReactNode;
  collectionId: string;
  draggedEntryRef: RefObject<CvEntryDragState | null>;
  index: number;
  metadata: string;
  onDelete: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  subtitle: string;
  title: string;
}) {
  const navigation=useContext(EntryNavigation);
  const entryKey=collectionId+":"+index;
  const [isDragging, setIsDragging] = useState(false);

  function startEntryDrag(event: DragEvent<HTMLElement>): void {
    draggedEntryRef.current = { collectionId, index };
    setIsDragging(true);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", `${collectionId}:${index}`);
    const dragImage =
      event.currentTarget.closest("summary") ??
      event.currentTarget.closest(".cv-editor-entry-card");
    if (dragImage) {
      event.dataTransfer.setDragImage(
        dragImage,
        event.nativeEvent.offsetX,
        event.nativeEvent.offsetY,
      );
    }
  }

  function dropEntry(event: DragEvent<HTMLElement>): void {
    event.preventDefault();
    event.stopPropagation();
    const [sourceCollection, sourceIndexValue] = event.dataTransfer
      .getData("text/plain")
      .split(":");
    const draggedEntry = draggedEntryRef.current;
    const fromIndex =
      sourceCollection === collectionId
        ? Number(sourceIndexValue)
        : draggedEntry?.collectionId === collectionId
          ? draggedEntry.index
          : -1;
    if (fromIndex >= 0 && fromIndex !== index) {
      onMove(fromIndex, index);
    }
    draggedEntryRef.current = null;
    setIsDragging(false);
  }

  function endEntryDrag(): void {
    draggedEntryRef.current = null;
    setIsDragging(false);
  }

  if(navigation.selected && navigation.selected!==entryKey)return null;
  if(navigation.selected===entryKey)return (
    <div className="cv-editor-entry-detail">
      <h3>{title||"Untitled entry"}</h3>
      {(subtitle||metadata)&&<p className="cv-entry-metadata">{[subtitle,metadata].filter(Boolean).join(" · ")}</p>}
      <div className="cv-editor-entry-card-body">{children}</div>
      <button type="button" className="cv-section-delete" aria-label={`Delete item ${index+1}`}
        onClick={()=>{onDelete();navigation.select(undefined)}}>Delete entry</button>
    </div>
  );
  return (
    <div className={`cv-editor-entry-card ${isDragging?"dragging":""}`}
      data-drag-key={entryKey} draggable
      onDragStart={startEntryDrag} onDragEnd={endEntryDrag}
      onDragOver={event=>event.preventDefault()} onDrop={dropEntry}>
      <span className="cv-section-grip" aria-hidden="true">⠿</span>
      <button type="button" className="cv-entry-open" aria-label={ariaLabel}
        onClick={()=>navigation.select(entryKey)}>{title||"Untitled entry"}</button>
    </div>
  );
}

function BulletDiff({
  originalBullet,
  rewrittenBullet,
}: {
  originalBullet: string;
  rewrittenBullet: string;
}) {
  const changes = diffWords(originalBullet, rewrittenBullet);

  return (
    <div className="cv-bullet-diff" aria-label="Bullet rewrite changes">
      {changes.map((change, index) => (
        <Fragment key={`${change.value}-${change.status}-${index}`}>
          <span
            className={
              change.status === "same"
                ? undefined
                : `cv-bullet-diff-${change.status}`
            }
          >
            {change.value}
          </span>
          {index < changes.length - 1 ? " " : null}
        </Fragment>
      ))}
    </div>
  );
}

function BulletRewritePanel({
  activeRewrite,
  onAccept,
  onReject,
}: {
  activeRewrite: ActiveBulletRewrite;
  onAccept: () => void;
  onReject: () => void;
}) {
  return (
    <div className="cv-bullet-rewrite-panel">
      {activeRewrite.isLoading && (
        <p className="cv-bullet-rewrite-status">Rewriting bullet...</p>
      )}

      {activeRewrite.error && (
        <p className="cv-bullet-rewrite-error">{activeRewrite.error}</p>
      )}

      {activeRewrite.rewrittenBullet && (
        <div className="cv-bullet-rewrite-suggestion">
          <BulletDiff
            originalBullet={activeRewrite.originalBullet}
            rewrittenBullet={activeRewrite.rewrittenBullet}
          />

          <div className="cv-bullet-rewrite-actions">
            <button
              aria-label="Accept rewritten bullet"
              onClick={onAccept}
              type="button"
            >
              ✓
            </button>

            <button
              aria-label="Reject rewritten bullet"
              onClick={onReject}
              type="button"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ExperienceEntry({
  activeRewrite,
  entryIndex,
  editMode,
  item,
  onAcceptRewrite,
  onChange,
  onGenerateRewrite,
  onRejectRewrite,
}: {
  activeRewrite: ActiveBulletRewrite | null;
  entryIndex: number;
  editMode: boolean;
  item: ExperienceItem;
  onAcceptRewrite: (bulletId: string, rewrittenBullet: string) => void;
  onChange: (item: ExperienceItem) => void;
  onGenerateRewrite: (target: BulletRewriteTarget) => void;
  onRejectRewrite: () => void;
}) {
  const dateFormat=useContext(DateFormatContext);
  const dateRange = displayRange(item.dates,dateFormat);
  const entryContext = buildExperienceContext(item);

  return (
    <article className="cv-preview-entry">
      <div className="cv-preview-entry-heading">
        <div>
          <h4>
            <EditableText
              editMode={false}
              onChange={(value) => onChange({ ...item, jobTitle: value })}
              value={item.jobTitle}
            />
          </h4>

          <p>
            <EditableText
              editMode={editMode}
              onChange={(value) => onChange({ ...item, company: value })}
              value={item.company}
            />
          </p>
        </div>

        {(dateRange || editMode) && (
          <EditableText
            editMode={editMode}
            onChange={(value) =>
              onChange({ ...item, dates: parseDateRangeValue(value) })
            }
            value={dateRange}
          />
        )}
      </div>

      {(item.location || editMode) && (
        <p className="cv-preview-meta">
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, location: value })}
            value={item.location}
          />
        </p>
      )}

      {item.bullets.length === 1 && /<ol(\s|>)/i.test(item.bullets[0]) ? (
        <div className="cv-preview-numbered-list">
          <EditableText
            editMode={false}
            onChange={() => undefined}
            value={item.bullets[0]}
          />
        </div>
      ) : item.bullets.length > 0 ? (
        <ul>
          {item.bullets.map((bullet, index) => (
            <li key={`experience-bullet-${entryIndex}-${index}`}>
              <div className="cv-preview-bullet-row">
                <EditableText
                  editMode={editMode}
                  onChange={(value) => {
                    const bullets = [...item.bullets];
                    bullets[index] = value;
                    onChange({ ...item, bullets });
                  }}
                  value={bullet}
                />

                {editMode && (
                  <button
                    aria-label={`Rewrite bullet: ${bullet}`}
                    className="cv-bullet-ai-button"
                    onClick={() =>
                      onGenerateRewrite({
                        bullet,
                        bulletId: `experience-${entryIndex}-${index}`,
                        entryContext,
                      })
                    }
                    type="button"
                  >
                    ✦
                  </button>
                )}
              </div>

              {editMode &&
                activeRewrite?.bulletId === `experience-${entryIndex}-${index}` && (
                  <BulletRewritePanel
                    activeRewrite={activeRewrite}
                    onAccept={() => {
                      if (!activeRewrite.rewrittenBullet) {
                        return;
                      }

                      const bullets = [...item.bullets];
                      bullets[index] = activeRewrite.rewrittenBullet;
                      onChange({ ...item, bullets });
                      onAcceptRewrite(
                        `experience-${entryIndex}-${index}`,
                        activeRewrite.rewrittenBullet,
                      );
                    }}
                    onReject={onRejectRewrite}
                  />
                )}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function combineDescription(description:string|null,bullets:string[]):string {
  const details = bullets.length===1 && /<(?:ol|ul)(\s|>)/i.test(bullets[0])
    ? safeRichHtml(bullets[0])
    : bullets.length ? `<ul>${bullets.map(text=>`<li>${safeRichHtml(text)}</li>`).join("")}</ul>` : "";
  return [description ? safeRichHtml(description) : "",details].filter(Boolean).join("<br>");
}

function RenderedBulletList({items}:{items:string[]}) {
  if(!items.length)return null;
  if(items.length===1 && /<ol(\s|>)/i.test(items[0]))
    return <div className="cv-preview-numbered-list"><EditableText editMode={false} onChange={()=>{}} value={items[0]}/></div>;
  return <ul>{items.map((item,index)=><li key={index}><EditableText editMode={false} onChange={()=>{}} value={item}/></li>)}</ul>;
}

function EducationEntry({
  editMode,
  item,
  onChange,
}: {
  editMode: boolean;
  item: EducationItem;
  onChange: (item: EducationItem) => void;
}) {
  const dateFormat=useContext(DateFormatContext);
  const dateRange = displayRange(item.dates,dateFormat);

  return (
    <article className="cv-preview-entry">
      <div className="cv-preview-entry-heading">
        <div>
          <h4>
            <EditableText
              editMode={editMode}
              onChange={(value) => onChange({ ...item, degree: value })}
              value={item.degree}
            />
          </h4>

          <p>
            <EditableText
              editMode={editMode}
              onChange={(value) => onChange({ ...item, institution: value })}
              value={item.institution}
            />
          </p>
        </div>

        {(dateRange || editMode) && (
          <EditableText
            editMode={editMode}
            onChange={(value) =>
              onChange({ ...item, dates: parseDateRangeValue(value) })
            }
            value={dateRange}
          />
        )}
      </div>

      {(item.fieldOfStudy || item.location) && (
        <p className="cv-preview-meta">{[item.fieldOfStudy,item.location].filter(Boolean).join(" | ")}</p>
      )}
      {item.description && <div className="cv-preview-description">
        <EditableText editMode={false} onChange={()=>{}} value={item.description}/>
      </div>}

      <RenderedBulletList items={item.details}/>
    </article>
  );
}

function projectUrlHref(value: string): string | undefined {
  try {
    const url = new URL(
      value.match(/^https?:\/\//i) ? value : `https://${value}`,
    );
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function ProjectEntry({
  activeRewrite,
  editMode,
  item,
  linkTitle,
  onAcceptRewrite,
  onChange,
  onGenerateRewrite,
  onRejectRewrite,
  projectIndex,
}: {
  activeRewrite: ActiveBulletRewrite | null;
  editMode: boolean;
  item: ProjectItem;
  linkTitle: boolean;
  onAcceptRewrite: (bulletId: string, rewrittenBullet: string) => void;
  onChange: (item: ProjectItem) => void;
  onGenerateRewrite: (target: BulletRewriteTarget) => void;
  onRejectRewrite: () => void;
  projectIndex: number;
}) {
  const dateFormat=useContext(DateFormatContext);
  const dateRange = displayRange(item.dates,dateFormat);
  const entryContext = buildProjectContext(item);

  return (
    <article className="cv-preview-entry">
      <div className="cv-preview-entry-heading">
        <div>
          <h4>
            {linkTitle && item.url ? (
              <a
                href={projectUrlHref(item.url)}
                rel="noreferrer"
                target="_blank"
              >
                <EditableText
                  editMode={editMode}
                  onChange={(value) => onChange({ ...item, name: value })}
                  value={item.name}
                />
              </a>
            ) : (
              <EditableText
                editMode={editMode}
                onChange={(value) => onChange({ ...item, name: value })}
                value={item.name}
              />
            )}
          </h4>
          {(item.subtitle || item.organization || editMode) && (
            <p>
              <EditableText
                editMode={editMode}
                onChange={(value) => onChange({ ...item, subtitle: value })}
                value={item.subtitle}
              />
            </p>
          )}
        </div>

        {(dateRange || editMode) && (
          <EditableText
            editMode={editMode}
            onChange={(value) =>
              onChange({ ...item, dates: parseDateRangeValue(value) })
            }

            value={dateRange}
          />
        )}
      </div>

      {(item.location || (item.url && !linkTitle)) && (
        <p className="cv-preview-meta">
          {item.location && <span>{item.location}</span>}
          {item.location && item.url && !linkTitle && " | "}
          {item.url && !linkTitle && (projectUrlHref(item.url)
            ? <a href={projectUrlHref(item.url)} rel="noreferrer" target="_blank">{item.urlLabel||item.url}</a>
            : <span>{item.urlLabel||item.url}</span>)}
        </p>
      )}

      {(item.description || editMode) && (
        <div className="cv-preview-description">
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, description: value })}
            value={item.description}
          />
        </div>
      )}

      {(item.technologies.length > 0 || editMode) && (
        <p className="cv-preview-meta">
          <EditableText
            editMode={editMode}
            onChange={(value) =>
              onChange({
                ...item,
                technologies: value
                  .split("|")
                  .map((technology) => technology.trim())
                  .filter(Boolean),
              })
            }
            value={item.technologies.join(" | ")}
          />
        </p>
      )}

      {item.bullets.length === 1 &&
      /<ol(\s|>)/i.test(item.bullets[0]) ? (
        <div className="cv-preview-numbered-list">
          <EditableText
            editMode={false}
            onChange={() => undefined}
            value={item.bullets[0]}
          />
        </div>
      ) : item.bullets.length > 0 ? (
        <ul>
          {item.bullets.map((bullet, index) => (
            <li key={`project-bullet-${projectIndex}-${index}`}>
              <div className="cv-preview-bullet-row">
                <EditableText
                  editMode={editMode}
                  onChange={(value) => {
                    const bullets = [...item.bullets];
                    bullets[index] = value;
                    onChange({ ...item, bullets });
                  }}
                  value={bullet}
                />

                {editMode && (
                  <button
                    aria-label={`Rewrite bullet: ${bullet}`}
                    className="cv-bullet-ai-button"
                    onClick={() =>
                      onGenerateRewrite({
                        bullet,
                        bulletId: `project-${projectIndex}-${index}`,
                        entryContext,
                      })
                    }
                    type="button"
                  >
                    ✦
                  </button>
                )}
              </div>

              {editMode &&
                activeRewrite?.bulletId === `project-${projectIndex}-${index}` && (
                  <BulletRewritePanel
                    activeRewrite={activeRewrite}
                    onAccept={() => {
                      if (!activeRewrite.rewrittenBullet) {
                        return;
                      }

                      const bullets = [...item.bullets];
                      bullets[index] = activeRewrite.rewrittenBullet;
                      onChange({ ...item, bullets });
                      onAcceptRewrite(
                        `project-${projectIndex}-${index}`,
                        activeRewrite.rewrittenBullet,
                      );
                    }}
                    onReject={onRejectRewrite}
                  />
                )}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function SkillGroupEntry({
  editMode,
  hideCategory = false,
  item,
  onChange,
}: {
  editMode: boolean;
  hideCategory?: boolean;
  item: SkillGroup;
  onChange: (item: SkillGroup) => void;
}) {
  return (
    <p className="cv-preview-compact-line">
      {!hideCategory && (
        <strong>
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, category: value })}
            value={item.category}
          />
        </strong>
      )}
      <EditableText
        editMode={editMode}
        onChange={(value) =>
          onChange({
            ...item,
            skills: value
              .split(",")
              .map((skill) => skill.trim())
              .filter(Boolean),
          })
        }
        value={item.skills.join(", ")}
      />
    </p>
  );
}

function LanguageEntry({
  editMode,
  item,
  onChange,
}: {
  editMode: boolean;
  item: LanguageItem;
  onChange: (item: LanguageItem) => void;
}) {
  const certification =
    item.certification && item.score
      ? `${item.certification} ${item.score}`
      : item.certification;

  return (
    <p className="cv-preview-compact-line">
      <strong>
        <EditableText
          editMode={editMode}
          onChange={(value) => onChange({ ...item, language: value })}
          value={item.language}
        />
      </strong>
      <EditableText
        editMode={editMode}
        onChange={(value) => onChange({ ...item, proficiency: value })}
        value={[item.proficiency, certification].filter(Boolean).join(" | ")}
      />
    </p>
  );
}

function AwardEntry({
  editMode,
  item,
  onChange,
}: {
  editMode: boolean;
  item: AwardItem;
  onChange: (item: AwardItem) => void;
}) {
  const currentDateFormat=useContext(DateFormatContext);
  return (
    <article className="cv-preview-entry">
      <div className="cv-preview-entry-heading">
        <div>
          <h4>
            <EditableText
              editMode={editMode}
              onChange={(value) => onChange({ ...item, title: value })}
              value={item.title}
            />
          </h4>
          {(item.organization || editMode) && (
            <p>
              <EditableText
                editMode={editMode}
                onChange={(value) => onChange({ ...item, organization: value })}
                value={item.organization}
              />
            </p>
          )}
        </div>

        {(item.date || editMode) && (
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, date: value })}
            value={displayDate(item.date,currentDateFormat)}
          />
        )}
      </div>

      {item.placement && <p className="cv-preview-meta">{item.placement}</p>}
      {item.description && <div className="cv-preview-description">
        <EditableText editMode={false} onChange={()=>{}} value={item.description}/>
      </div>}

      <RenderedBulletList items={item.bullets}/>
    </article>
  );
}

function CertificationEntry({
  editMode,
  item,
  onChange,
}: {
  editMode: boolean;
  item: CertificationItem;
  onChange: (item: CertificationItem) => void;
}) {
  const currentDateFormat=useContext(DateFormatContext);
  return (
    <article className="cv-preview-entry">
      <div className="cv-preview-entry-heading">
        <div>
          <h4>
            <EditableText
              editMode={editMode}
              onChange={(value) => onChange({ ...item, name: value })}
              value={item.name}
            />
          </h4>
          {(item.issuer || editMode) && (
            <p>
              <EditableText
                editMode={editMode}
                onChange={(value) => onChange({ ...item, issuer: value })}
                value={item.issuer}
              />
            </p>
          )}
        </div>

        {(item.date || editMode) && (
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, date: value })}
            value={displayDate(item.date,currentDateFormat)}
          />
        )}
      </div>

      {(item.credentialId || item.url || editMode) && (
        <p className="cv-preview-meta">
          <EditableText
            editMode={editMode}
            onChange={(value) => onChange({ ...item, credentialId: value })}
            value={[item.credentialId, item.url].filter(Boolean).join(" | ")}
          />
        </p>
      )}
    </article>
  );
}

export function CvPreview({
  cv,
  onCvChange,
  initialLayout,
  initialTemplate=initialLayout?.template??"classic",
  onLayout,
  controlsHost = null,
  controlsOnly = false,
  historyActions,
  onOriginal,
  onSelectTemplate,
  exportHost,
  onExport,
  onRewriteBullet,
}: CvPreviewProps) {
  const editableCv = useMemo(() => normalizeStructuredCv(cv), [cv]);
  const photoSettings = getPhotoSettings(editableCv.personalInfo.photoSettings);
  const [template, setTemplate] = useState<CvTemplate>(
    initialTemplate,
  );
  const editMode = true;
  const [sectionOrder, setSectionOrder] = useState(
    !initialLayout || (initialLayout.template !== initialTemplate &&
      JSON.stringify(initialLayout.sectionOrder) === JSON.stringify(templateOrder(initialLayout.template)))
      ? templateOrder(initialTemplate)
      : initialLayout.sectionOrder,
  );
  const [editorTab,setEditorTab]=useState<"typography"|"templates"|"layout">(controlsOnly?"templates":"typography");
  const [selectedSection,setSelectedSection]=useState<CvSectionId>();
  const [selectedEntry,setSelectedEntry]=useState<string>();

  const [draggedSection, setDraggedSection] = useState<CvSectionId | null>(
    null,
  );
  const [sectionTitles, setSectionTitles] = useState(
    initialLayout?.sectionTitles ?? SECTION_LABELS,
  );
  const [hiddenSections, setHiddenSections] = useState<CvSectionId[]>(
    initialLayout?.hiddenSections ?? [],
  );
  const [sectionPlacements, setSectionPlacements] = useState(
    () =>
      initialLayout?.template===initialTemplate ? initialLayout.sectionPlacements : defaultSectionPlacements(initialTemplate),
  );
  const [wideSections, setWideSections] = useState<CvSectionId[]>(
    initialLayout?.wideSections ?? [],
  );
  const [sidebarWidth, setSidebarWidth] = useState(
    initialLayout?.sidebarWidth ?? 30,
  );
  const [dateFormat,setDateFormat]=useState<DateFormat>(initialLayout?.dateFormat??"long");
  const fontSize = 12;
  const [bodyFontSize,setBodyFontSize]=useState(initialLayout?.bodyFontSize??10*(initialLayout?.fontSize??12)/12);
  const [headingFontSize,setHeadingFontSize]=useState(initialLayout?.headingFontSize??12*(initialLayout?.fontSize??12)/12);
  const [fontFamily,setFontFamily]=useState<"Arial"|"Georgia"|"Verdana">(initialLayout?.fontFamily??"Arial");
  const [lineSpacing, setLineSpacing] = useState(
    initialLayout?.lineSpacing ?? 1.4,
  );
  const [undoStack, setUndoStack] = useState<EditorHistory[]>([]);
  const [redoStack,setRedoStack]=useState<EditorHistory[]>([]);
  const [sectionHeights, setSectionHeights] = useState<
    Partial<Record<CvSectionId, number>>
  >({});
  const [pageBodyHeight, setPageBodyHeight] = useState(760);
  const [rewrite, setRewrite] = useState<{
    source: StructuredCv;
    value: ActiveBulletRewrite;
  } | null>(null);
  const activeRewrite = rewrite?.source === cv ? rewrite.value : null;
  function setActiveRewrite(value: ActiveBulletRewrite | null) {
    setRewrite(value ? { source: cv, value } : null);
  }
  const [linkedProjectTitles, setLinkedProjectTitles] = useState<number[]>(
    initialLayout?.linkedProjectTitles ?? [],
  );
  useEffect(() => {
    onLayout?.({
      template,
      sectionOrder,
      sectionTitles,
      hiddenSections,
      sectionPlacements,
      wideSections,
      sidebarWidth,
      fontSize,
      bodyFontSize,headingFontSize,fontFamily,dateFormat,
      lineSpacing,
      linkedProjectTitles,
    });
  }, [
    onLayout,
    template,
    sectionOrder,
    sectionTitles,
    hiddenSections,
    sectionPlacements,
    wideSections,
    sidebarWidth,
    fontSize,
    bodyFontSize,headingFontSize,fontFamily,dateFormat,
    lineSpacing,
    linkedProjectTitles,
  ]);
  const previewPagesRef = useRef<HTMLDivElement | null>(null);

  const draggedEntryRef = useRef<CvEntryDragState | null>(null);
  const contacts = contactItems(editableCv, false);
  const useDenseLayout = shouldUseDenseLayout(editableCv);
  const populatedSections = new Set<CvSectionId>();
  if (editableCv.summary) populatedSections.add("profile");
  if (hasAnyContent(editableCv.experience))
    populatedSections.add("experience");
  if (hasAnyContent(editableCv.education)) populatedSections.add("education");
  if (hasAnyContent(editableCv.projects)) populatedSections.add("projects");
  if (hasAnyContent(editableCv.skillGroups)) populatedSections.add("skills");
  if (hasAnyContent(editableCv.languages)) populatedSections.add("languages");
  if (hasAnyContent(editableCv.awards)) populatedSections.add("awards");
  if (hasAnyContent(editableCv.certifications))
    populatedSections.add("certifications");
  const usesSidebar = CV_SECTIONS.some(
    ({ id }) =>
      populatedSections.has(id) &&
      sectionPlacements[id] === "sidebar" &&
      !hiddenSections.includes(id),
  );

  function selectTemplate(nextTemplate: CvTemplate): void {
    recordHistory();
    if (JSON.stringify(sectionOrder) === JSON.stringify(templateOrder(template))) {
      setSectionOrder(templateOrder(nextTemplate));
    }
    setTemplate(nextTemplate);
    onSelectTemplate?.(nextTemplate);
    setSectionPlacements(defaultSectionPlacements(nextTemplate));
  }

  function toggleSection(sectionId: CvSectionId): void {
    recordHistory();
    setHiddenSections((current) =>
      current.includes(sectionId)
        ? current.filter((item) => item !== sectionId)
        : [...current, sectionId],
    );
  }

  useLayoutEffect(() => {
    const pages = previewPagesRef.current;
    if (!pages) {
      return;
    }

    const updateMeasurements = () => {
      const page = pages.querySelector<HTMLElement>(".cv-preview-page");
      const header = page?.querySelector<HTMLElement>(".cv-preview-header");
      if (!page || !header) return;
      // Fit the A4 preview without scaling the dimensions used for pagination.
      if (page.offsetWidth && pages.clientWidth) {
        pages.style.setProperty("--page-scale", String(Math.min(1, pages.clientWidth / page.offsetWidth)));
      }
      const pageStyle = window.getComputedStyle(page);
      const contentHeight =
        page.clientHeight -
        Number.parseFloat(pageStyle.paddingTop) -
        Number.parseFloat(pageStyle.paddingBottom) -
        header.offsetHeight -
        24;
      setPageBodyHeight((current) =>
        Math.abs(current - contentHeight) > 2 ? contentHeight : current,
      );

      const nextHeights: Partial<Record<CvSectionId, number>> = {};
      pages
        .querySelectorAll<HTMLElement>(".cv-layout-section[data-section]")
        .forEach((element) => {
          const sectionId = element.dataset.section as CvSectionId;
          const height = element.offsetHeight;
          nextHeights[sectionId] = Math.max(nextHeights[sectionId] ?? 0, height);
        });
      setSectionHeights((current) => {
        const changed = CV_SECTIONS.some(
          ({ id }) =>
            Math.abs((current[id] ?? 0) - (nextHeights[id] ?? 0)) > 2,
        );
        return changed ? nextHeights : current;
      });
    };

    updateMeasurements();
    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(updateMeasurements);
    observer.observe(pages);
    pages.querySelectorAll(".cv-preview-page, .cv-preview-header, .cv-layout-section")
      .forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, [
    activeRewrite,
    editableCv,
    editMode,
    bodyFontSize,headingFontSize,fontFamily,dateFormat,
    fontSize,
    hiddenSections,
    lineSpacing,
    pageBodyHeight,
    sectionHeights,
    sectionOrder,
    sectionPlacements,
    sectionTitles,
    sidebarWidth,
    template,
    useDenseLayout,
    wideSections,
  ]);

  function updateCv(nextCv: StructuredCv): void {
    if (JSON.stringify(nextCv) !== JSON.stringify(editableCv)) {
      recordHistory();
    }
    onCvChange(nextCv);
  }

  function captureHistory(): EditorHistory {
    return {cv:editableCv,layout:{template,sectionOrder,sectionTitles,hiddenSections,
      sectionPlacements,wideSections,sidebarWidth,fontSize,lineSpacing,linkedProjectTitles,
      bodyFontSize,headingFontSize,fontFamily,dateFormat}};
  }
  function recordHistory() {
    const current=captureHistory();
    setUndoStack(history=>JSON.stringify(history.at(-1))===JSON.stringify(current)?history:[...history.slice(-49),current]);
    setRedoStack([]);
  }
  function restoreHistory(state:EditorHistory) {
    onCvChange(state.cv);
    const l=state.layout;
    setTemplate(l.template);setSectionOrder(l.sectionOrder);setSectionTitles(l.sectionTitles);
    setHiddenSections(l.hiddenSections);setSectionPlacements(l.sectionPlacements);
    setWideSections(l.wideSections);setSidebarWidth(l.sidebarWidth);setLineSpacing(l.lineSpacing);
    setLinkedProjectTitles(l.linkedProjectTitles);setBodyFontSize(l.bodyFontSize??10);
    setHeadingFontSize(l.headingFontSize??12);setFontFamily(l.fontFamily??"Arial");setDateFormat(l.dateFormat??"long");
  }
  function undoLastChange(redo=false) {
    const from=redo?redoStack:undoStack;
    const previous=from.at(-1);
    if(!previous)return;
    const now=captureHistory();
    if(redo){
      setRedoStack(from.slice(0,-1));setUndoStack(history=>[...history,now]);
    }else{
      setUndoStack(from.slice(0,-1));setRedoStack(history=>[...history,now]);
    }
    restoreHistory(previous);
  }
  function placeSection(sectionId:CvSectionId,column:SectionPlacement,before?:CvSectionId){
    recordHistory();
    setSectionPlacements(current=>({...current,[sectionId]:column}));
    setSectionOrder(current=>{
      const next=current.filter(id=>id!==sectionId);
      const index=before?next.indexOf(before):-1;
      next.splice(index<0?next.length:index,0,sectionId);
      return next;
    });
    setDraggedSection(null);
  }

  async function generateRewrite(target: BulletRewriteTarget): Promise<void> {
    if (!onRewriteBullet) {
      return;
    }

    setActiveRewrite({
      bulletId: target.bulletId,
      error: null,
      isLoading: true,
      originalBullet: target.bullet,
      rewrittenBullet: null,
    });

    try {
      const rewrittenBullet = await onRewriteBullet({
        bullet: target.bullet,
        cvContext: buildCvRewriteContext(editableCv, target.entryContext),
      });

      setActiveRewrite({
        bulletId: target.bulletId,
        error: null,
        isLoading: false,
        originalBullet: target.bullet,
        rewrittenBullet,
      });
    } catch (error) {
      setActiveRewrite({
        bulletId: target.bulletId,
        error:
          error instanceof Error
            ? error.message
            : "AI bullet rewrite could not be generated.",
        isLoading: false,
        originalBullet: target.bullet,
        rewrittenBullet: null,
      });
    }
  }

  function clearRewrite(): void {
    setActiveRewrite(null);
  }

  const displayTitles = template === "blue-professional"
    ? { ...sectionTitles,
        profile: sectionTitles.profile === "Profile" ? "Summary" : sectionTitles.profile,
        skills: sectionTitles.skills === "Skills" ? "Technical skills" : sectionTitles.skills,
        experience: sectionTitles.experience === "Experience" ? "Professional experience" : sectionTitles.experience,
      }
    : sectionTitles;

  const sectionContent: Record<CvSectionId, ReactNode> = {
    profile: editableCv.summary && (
      <CvSection title={displayTitles.profile}>
        <p>
          <EditableText
            editMode={false}
            onChange={(value) =>
              updateCv({
                ...editableCv,
                summary: value,
              })
            }
            value={editableCv.summary}
          />
        </p>
      </CvSection>
    ),
    experience: hasAnyContent(editableCv.experience) && (
      <CvSection title={displayTitles.experience}>
        <div className="cv-preview-entry-list">
          {editableCv.experience.map((item, index) => (
            <ExperienceEntry
              activeRewrite={activeRewrite}
              entryIndex={index}
              editMode={false}
              item={item}
              key={`experience-${index}`}
              onAcceptRewrite={clearRewrite}
              onChange={(nextItem) => {
                const experience = [...editableCv.experience];
                experience[index] = nextItem;
                updateCv({ ...editableCv, experience });
              }}
              onGenerateRewrite={generateRewrite}
              onRejectRewrite={clearRewrite}
            />
          ))}
        </div>
      </CvSection>
    ),
    education: hasAnyContent(editableCv.education) && (
      <CvSection title={displayTitles.education}>
        <div className="cv-preview-entry-list">
          {editableCv.education.map((item, index) => (
            <EducationEntry
              editMode={false}
              item={item}
              key={`education-${index}`}
              onChange={(nextItem) => {
                const education = [...editableCv.education];
                education[index] = nextItem;
                updateCv({ ...editableCv, education });
              }}
            />
          ))}
        </div>
      </CvSection>
    ),
    projects: hasAnyContent(editableCv.projects) && (
      <CvSection title={displayTitles.projects}>
        <div className="cv-preview-entry-list">
          {editableCv.projects.map((item, index) => (
            <ProjectEntry
              activeRewrite={activeRewrite}
              editMode={false}
              item={item}
              linkTitle={linkedProjectTitles.includes(index)}
              key={`project-${index}`}
              onAcceptRewrite={clearRewrite}
              onChange={(nextItem) => {
                const projects = [...editableCv.projects];
                projects[index] = nextItem;
                updateCv({ ...editableCv, projects });
              }}
              onGenerateRewrite={generateRewrite}
              onRejectRewrite={clearRewrite}
              projectIndex={index}
            />
          ))}
        </div>
      </CvSection>
    ),
    skills: hasAnyContent(editableCv.skillGroups) && (
      <CvSection title={displayTitles.skills}>
        <div className="cv-preview-compact-list">
          {editableCv.skillGroups.map((item, index) => (
            <SkillGroupEntry
              hideCategory={
                editableCv.skillGroups.length === 1 &&
                item.category.trim().toLowerCase() === "skills"
              }
              editMode={false}
              item={item}
              key={`skill-group-${index}`}
              onChange={(nextItem) => {
                const skillGroups = [...editableCv.skillGroups];
                skillGroups[index] = nextItem;
                updateCv({ ...editableCv, skillGroups });
              }}
            />
          ))}
        </div>
      </CvSection>
    ),
    languages: hasAnyContent(editableCv.languages) && (
      <CvSection title={displayTitles.languages}>
        <div className="cv-preview-compact-list">
          {editableCv.languages.map((item, index) => (
            <LanguageEntry
              editMode={false}
              item={item}
              key={`language-${index}`}
              onChange={(nextItem) => {
                const languages = [...editableCv.languages];
                languages[index] = nextItem;
                updateCv({ ...editableCv, languages });
              }}
            />
          ))}
        </div>
      </CvSection>
    ),
    awards: hasAnyContent(editableCv.awards) && (
      <CvSection title={displayTitles.awards}>
        <div className="cv-preview-entry-list">
          {editableCv.awards.map((item, index) => (
            <AwardEntry
              editMode={false}
              item={item}
              key={`award-${index}`}
              onChange={(nextItem) => {
                const awards = [...editableCv.awards];
                awards[index] = nextItem;
                updateCv({ ...editableCv, awards });
              }}
            />
          ))}
        </div>
      </CvSection>
    ),
    certifications: hasAnyContent(editableCv.certifications) && (
      <CvSection title={displayTitles.certifications}>
        <div className="cv-preview-entry-list">
          {editableCv.certifications.map((item, index) => (
            <CertificationEntry
              editMode={false}
              item={item}
              key={`certification-${index}`}
              onChange={(nextItem) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = nextItem;
                updateCv({ ...editableCv, certifications });
              }}
            />
          ))}
        </div>
      </CvSection>
    ),
  };

  if (template === "blue-professional" && editableCv.skillGroups.length) {
    sectionContent.skills = (
      <CvSection title={displayTitles.skills}>
        {editableCv.skillGroups.map((group,index)=>(
          <div className="blue-skill-group" key={index}>
            {(editableCv.skillGroups.length > 1 || group.category.trim().toLowerCase() !== "skills") &&
              <strong>{group.category}</strong>}
            <ul className="blue-skills">
              {group.skills.map((skill,i)=><li key={i}>{skill}</li>)}
            </ul>
          </div>
        ))}
      </CvSection>
    );
  }

  function renderSectionEditor(sectionId: CvSectionId): ReactNode {
    switch (sectionId) {
      case "profile":
        return (
          <>
            <ProfilePhoto value={editableCv.personalInfo.photoUrl}
              settings={editableCv.personalInfo.photoSettings}
              onSettingsChange={photoSettings=>updateCv({...editableCv,personalInfo:{...editableCv.personalInfo,photoSettings}})}
              onApply={(photoUrl,photoSettings)=>updateCv({...editableCv,personalInfo:{...editableCv.personalInfo,photoUrl,photoSettings}})}
              onChange={photoUrl=>updateCv({
              ...editableCv,personalInfo:{...editableCv.personalInfo,photoUrl,
                ...(photoUrl ? {photoSettings:{...getPhotoSettings(editableCv.personalInfo.photoSettings),visible:true}} : {})},
            })}/>
            <CvEditorField
              label="Full name"
              onChange={(fullName) =>
                updateCv({
                  ...editableCv,
                  personalInfo: { ...editableCv.personalInfo, fullName },
                })
              }
              value={editableCv.personalInfo.fullName}
            />
            <CvEditorField
              label="Headline"
              onChange={(headline) => updateCv({ ...editableCv, headline })}
              value={editableCv.headline}
            />
            <CvEditorRichField
              label="Profile text"
              onChange={(summary) => updateCv({ ...editableCv, summary })}
              value={editableCv.summary}
            />
            {(["email","phone","location"] as const).map(key=>(
              <CvEditorField key={key} label={key[0].toUpperCase()+key.slice(1)}
                value={editableCv.personalInfo[key]}
                onChange={value=>updateCv({...editableCv,personalInfo:{...editableCv.personalInfo,[key]:value}})}/>
            ))}
            {(["linkedin","github","portfolio"] as const).map(key=>{
              const labelKey=(key+"Label") as "linkedinLabel"|"githubLabel"|"portfolioLabel";
              const name=key==="linkedin"?"LinkedIn":key==="github"?"GitHub":"Portfolio";
              return <div className="cv-link-fields" key={key} role="group" aria-label={name+" link"}>
                <CvEditorField label={name+" URL"} value={editableCv.personalInfo[key]}
                  onChange={value=>updateCv({...editableCv,personalInfo:{...editableCv.personalInfo,[key]:value}})}/>
                <CvEditorField label="Label" value={editableCv.personalInfo[labelKey]??null}
                  onChange={value=>updateCv({...editableCv,personalInfo:{...editableCv.personalInfo,[labelKey]:value}})}/>
              </div>;
            })}
          </>
        );
      case "experience":
        return (
          <>
            {editableCv.experience.map((item, index) => (
              <CvEditorEntryCard
                ariaLabel={`Edit Experience entry ${index + 1}`}
                collectionId="experience"
                draggedEntryRef={draggedEntryRef}
                index={index}
                key={`experience-${index}`}
                metadata={[item.location, displayRange(item.dates,dateFormat)]
                  .filter(Boolean)
                  .join(" · ")}
                onDelete={() => updateCv({
                  ...editableCv,
                  experience: editableCv.experience.filter((_, itemIndex) => itemIndex !== index),
                })}
                onMove={(from, to) => updateCv({
                  ...editableCv,
                  experience: moveEntry(editableCv.experience, from, to),
                })}
                subtitle={item.company}
                title={item.jobTitle}
              >
                <div className="cv-editor-entry-fields">
              <CvEditorField
                label="Role"
                onChange={(jobTitle) => {
                  const experience = [...editableCv.experience];
                  experience[index] = { ...item, jobTitle };
                  updateCv({ ...editableCv, experience });
                }}
                value={item.jobTitle}
              />
              <CvEditorField
                label="Company"
                onChange={(company) => {
                  const experience = [...editableCv.experience];
                  experience[index] = { ...item, company };
                  updateCv({ ...editableCv, experience });
                }}
                value={item.company}
              />
              <CvEditorField
                label="Location"
                onChange={(location) => {
                  const experience = [...editableCv.experience];
                  experience[index] = { ...item, location };
                  updateCv({ ...editableCv, experience });
                }}
                value={item.location}
              />
              <DateRangeEditor

                onChange={(value) => {
                  const experience = [...editableCv.experience];
                  experience[index] = {
                    ...item,
                    dates: value,
                  };
                  updateCv({ ...editableCv, experience });
                }}
                value={item.dates}
              />
              <CvEditorBulletList
                bullets={item.bullets}
                label="Description"
                onChange={(bullets) => {
                  const experience = [...editableCv.experience];
                  experience[index] = { ...item, bullets };
                  updateCv({ ...editableCv, experience });
                }}
                preserveListType
              />
                </div>
              </CvEditorEntryCard>
            ))}
            <button
              className="cv-editor-add-item"
              onClick={() => updateCv({
                ...editableCv,
                experience: [...editableCv.experience, {
                  company: "", jobTitle: "", location: null,
                  dates: { startDate: null, endDate: null }, bullets: [],
                }],
              })}
              type="button"
            >+ Add experience</button>
          </>
        );
      case "education":
        return (
          <>
            {editableCv.education.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Education entry ${index + 1}`}
            collectionId="education"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`education-${index}`}
            metadata={[item.location, displayRange(item.dates,dateFormat)].filter(Boolean).join(" · ")}
            onDelete={() => updateCv({ ...editableCv, education: editableCv.education.filter((_, itemIndex) => itemIndex !== index) })}
            onMove={(from, to) => updateCv({ ...editableCv, education: moveEntry(editableCv.education, from, to) })}
            subtitle={item.institution}
            title={item.degree}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Degree"
              onChange={(degree) => {
                const education = [...editableCv.education];
                education[index] = { ...item, degree };
                updateCv({ ...editableCv, education });
              }}
              value={item.degree}
            />
            <CvEditorField
              label="Institution"
              onChange={(institution) => {
                const education = [...editableCv.education];
                education[index] = { ...item, institution };
                updateCv({ ...editableCv, education });
              }}
              value={item.institution}
            />
            <CvEditorField
              label="Field of study"
              onChange={(fieldOfStudy) => {
                const education = [...editableCv.education];
                education[index] = { ...item, fieldOfStudy };
                updateCv({ ...editableCv, education });
              }}
              value={item.fieldOfStudy}
            />
            <CvEditorField
              label="Location"
              onChange={(location) => {
                const education = [...editableCv.education];
                education[index] = { ...item, location };
                updateCv({ ...editableCv, education });
              }}
              value={item.location}
            />
            <DateRangeEditor

              onChange={(value) => {
                const education = [...editableCv.education];
                education[index] = {
                  ...item,
                  dates: value,
                };
                updateCv({ ...editableCv, education });
              }}
              value={item.dates}
            />
            <CvEditorRichField
              label="Description"
              onChange={(description) => {
                const education = [...editableCv.education];
                education[index] = { ...item, description };
                updateCv({ ...editableCv, education });
              }}
              value={item.description}
            />
            <CvEditorBulletList label="Details" bullets={item.details} preserveListType
              onChange={details=>{
                const education=[...editableCv.education];education[index]={...item,details};
                updateCv({...editableCv,education});
              }}/>
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              education: [...editableCv.education, {
                institution: "", degree: "", fieldOfStudy: null, location: null,
                dates: { startDate: null, endDate: null }, description: null, details: [],
              }],
            })} type="button">+ Add education</button>
          </>
        );
      case "projects":
        return (
          <>
            {editableCv.projects.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Project entry ${index + 1}`}
            collectionId="projects"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`project-${index}`}
            metadata={[item.organization, item.location, displayRange(item.dates,dateFormat)].filter(Boolean).join(" · ")}
            onDelete={() => {
                updateCv({ ...editableCv, projects: editableCv.projects.filter((_, itemIndex) => itemIndex !== index) });
                setLinkedProjectTitles((current) => current.filter((projectIndex) => projectIndex !== index).map((projectIndex) => projectIndex > index ? projectIndex - 1 : projectIndex));
              }}
            onMove={(from, to) => {
                updateCv({ ...editableCv, projects: moveEntry(editableCv.projects, from, to) });
                setLinkedProjectTitles((current) => {
                  const reordered = moveEntry(editableCv.projects.map((_, projectIndex) => current.includes(projectIndex)), from, to);
                  return reordered.flatMap((isLinked, projectIndex) => isLinked ? [projectIndex] : []);
                });
              }}
            subtitle={item.subtitle ?? ""}
            title={item.name}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Project name"
              onChange={(name) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, name };
                updateCv({ ...editableCv, projects });
              }}
              value={item.name}
            />
            <CvEditorField
              label="Subtitle"
              onChange={(subtitle) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, subtitle };
                updateCv({ ...editableCv, projects });
              }}
              value={item.subtitle}
            />
            <CvEditorField
              label="Organization"
              onChange={(organization) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, organization };
                updateCv({ ...editableCv, projects });
              }}
              value={item.organization}
            />
            <CvEditorField
              label="Location"
              onChange={(location) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, location };
                updateCv({ ...editableCv, projects });
              }}
              value={item.location}
            />
            <DateRangeEditor

              onChange={(value) => {
                const projects = [...editableCv.projects];
                projects[index] = {
                  ...item,
                  dates: value,
                };
                updateCv({ ...editableCv, projects });
              }}
              value={item.dates}
            />
            <div className="cv-project-link">

              <div className="cv-link-fields">
            <CvEditorField
              label="Project URL"
              onChange={(url) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, url };
                updateCv({ ...editableCv, projects });
              }}
              value={item.url}
            />
            <CvEditorField label="Label" value={item.urlLabel??null}
              onChange={urlLabel=>{
                const projects=[...editableCv.projects];projects[index]={...item,urlLabel};
                updateCv({...editableCv,projects});
              }}/>
              </div>
              <div className="cv-date-options">
            <label className="cv-project-title-toggle">
              <input
                checked={linkedProjectTitles.includes(index)}
                onChange={(event) => {
                  recordHistory();
                  setLinkedProjectTitles(current => event.target.checked
                    ? [...current,index]
                    : current.filter(projectIndex => projectIndex!==index));
                }}
                type="checkbox"
              />
              Show link in title
            </label>
              </div>
            </div>
            <CvEditorBulletList
              bullets={[...(item.description ? [item.description] : []), ...item.bullets]}
              label="Description"
              onChange={(bullets) => {
                const projects = [...editableCv.projects];
                projects[index] = { ...item, description: null, bullets };
                updateCv({ ...editableCv, projects });
              }}
              preserveListType
            />
            <CvEditorField
              label="Technologies (one per line)"
              onChange={(value) => {
                const projects = [...editableCv.projects];
                projects[index] = {
                  ...item,
                  technologies: plainText(value)
                    .split(/\r?\n/)
                    .filter((technology) => technology.trim()),
                };
                updateCv({ ...editableCv, projects });
              }}
              value={item.technologies.join("\n")}
            />
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              projects: [...editableCv.projects, {
                name: "", subtitle: null, organization: null, location: null,
                dates: { startDate: null, endDate: null }, description: null,
                bullets: [], technologies: [], url: null,
              }],
            })} type="button">+ Add project</button>
          </>
        );
      case "skills":
        return (
          <>
            {editableCv.skillGroups.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Skill category ${index + 1}`}
            collectionId="skills"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`skill-${index}`}
            metadata={item.skills.join(" · ")}
            onDelete={() => updateCv({ ...editableCv, skillGroups: editableCv.skillGroups.filter((_, itemIndex) => itemIndex !== index) })}
            onMove={(from, to) => updateCv({ ...editableCv, skillGroups: moveEntry(editableCv.skillGroups, from, to) })}
            subtitle={`${item.skills.length} ${item.skills.length === 1 ? "skill" : "skills"}`}
            title={item.category}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Skill category"
              onChange={(category) => {
                const skillGroups = [...editableCv.skillGroups];
                skillGroups[index] = { ...item, category };
                updateCv({ ...editableCv, skillGroups });
              }}
              value={item.category}
            />
            <CvEditorSkillChips
              category={item.category}
              onChange={(skills) => {
                const skillGroups = [...editableCv.skillGroups];
                skillGroups[index] = { ...item, skills };
                updateCv({ ...editableCv, skillGroups });
              }}
              skills={item.skills}
            />
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              skillGroups: [...editableCv.skillGroups, { category: "Skills", skills: [] }],
            })} type="button">+ Add skill category</button>
          </>
        );
      case "languages":
        return (
          <>
            {editableCv.languages.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Language entry ${index + 1}`}
            collectionId="languages"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`language-${index}`}
            metadata={[item.certification, item.score].filter(Boolean).join(" · ")}
            onDelete={() => updateCv({ ...editableCv, languages: editableCv.languages.filter((_, itemIndex) => itemIndex !== index) })}
            onMove={(from, to) => updateCv({ ...editableCv, languages: moveEntry(editableCv.languages, from, to) })}
            subtitle={item.proficiency ?? ""}
            title={item.language}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Language"
              onChange={(language) => {
                const languages = [...editableCv.languages];
                languages[index] = { ...item, language };
                updateCv({ ...editableCv, languages });
              }}
              value={item.language}
            />
            <CvEditorField
              label="Proficiency"
              onChange={(proficiency) => {
                const languages = [...editableCv.languages];
                languages[index] = { ...item, proficiency };
                updateCv({ ...editableCv, languages });
              }}
              value={item.proficiency}
            />
            <CvEditorField
              label="Certification or level"
              onChange={(certification) => {
                const languages = [...editableCv.languages];
                languages[index] = { ...item, certification };
                updateCv({ ...editableCv, languages });
              }}
              value={item.certification}
            />
            <CvEditorField
              label="Score"
              onChange={(score) => {
                const languages = [...editableCv.languages];
                languages[index] = { ...item, score };
                updateCv({ ...editableCv, languages });
              }}
              value={item.score}
            />
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              languages: [...editableCv.languages, {
                language: "", proficiency: null, certification: null, score: null,
              }],
            })} type="button">+ Add language</button>
          </>
        );
      case "awards":
        return (
          <>
            {editableCv.awards.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Award entry ${index + 1}`}
            collectionId="awards"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`award-${index}`}
            metadata={[item.date, item.placement].filter(Boolean).join(" · ")}
            onDelete={() => updateCv({ ...editableCv, awards: editableCv.awards.filter((_, itemIndex) => itemIndex !== index) })}
            onMove={(from, to) => updateCv({ ...editableCv, awards: moveEntry(editableCv.awards, from, to) })}
            subtitle={item.organization ?? ""}
            title={item.title}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Award title"
              onChange={(title) => {
                const awards = [...editableCv.awards];
                awards[index] = { ...item, title };
                updateCv({ ...editableCv, awards });
              }}
              value={item.title}
            />
            <CvEditorRichField
              label="Description"
              value={combineDescription(item.description,item.bullets)}
              onChange={description=>{
                const awards=[...editableCv.awards];
                awards[index]={...item,description,bullets:[]};
                updateCv({...editableCv,awards});
              }}
            />
            <CvEditorField
              label="Organization"
              onChange={(organization) => {
                const awards = [...editableCv.awards];
                awards[index] = { ...item, organization };
                updateCv({ ...editableCv, awards });
              }}
              value={item.organization}
            />
            <CvEditorField
              label="Date"
              onChange={(date) => {
                const awards = [...editableCv.awards];
                awards[index] = { ...item, date };
                updateCv({ ...editableCv, awards });
              }}
              value={item.date}
            />
            <CvEditorField
              label="Placement"
              onChange={(placement) => {
                const awards = [...editableCv.awards];
                awards[index] = { ...item, placement };
                updateCv({ ...editableCv, awards });
              }}
              value={item.placement}
            />
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              awards: [...editableCv.awards, {
                title: "", organization: null, date: null, placement: null,
                description: null, bullets: [],
              }],
            })} type="button">+ Add award</button>
          </>
        );
      case "certifications":
        return (
          <>
            {editableCv.certifications.map((item, index) => (
          <CvEditorEntryCard
            ariaLabel={`Edit Certification entry ${index + 1}`}
            collectionId="certifications"
            draggedEntryRef={draggedEntryRef}
            index={index}
            key={`certification-${index}`}
            metadata={[item.date, item.credentialId].filter(Boolean).join(" · ")}
            onDelete={() => updateCv({ ...editableCv, certifications: editableCv.certifications.filter((_, itemIndex) => itemIndex !== index) })}
            onMove={(from, to) => updateCv({ ...editableCv, certifications: moveEntry(editableCv.certifications, from, to) })}
            subtitle={item.issuer ?? ""}
            title={item.name}
          >
          <div className="cv-editor-entry-fields">
            <CvEditorField
              label="Certification"
              onChange={(name) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = { ...item, name };
                updateCv({ ...editableCv, certifications });
              }}
              value={item.name}
            />
            <CvEditorField
              label="Issuer"
              onChange={(issuer) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = { ...item, issuer };
                updateCv({ ...editableCv, certifications });
              }}
              value={item.issuer}
            />
            <CvEditorField
              label="Date"
              onChange={(date) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = { ...item, date };
                updateCv({ ...editableCv, certifications });
              }}
              value={item.date}
            />
            <CvEditorField
              label="Credential ID"
              onChange={(credentialId) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = { ...item, credentialId };
                updateCv({ ...editableCv, certifications });
              }}
              value={item.credentialId}
            />
            <CvEditorField
              label="Credential URL"
              onChange={(url) => {
                const certifications = [...editableCv.certifications];
                certifications[index] = { ...item, url };
                updateCv({ ...editableCv, certifications });
              }}
              value={item.url}
            />
          </div>
          </CvEditorEntryCard>
            ))}
            <button className="cv-editor-add-item" onClick={() => updateCv({
              ...editableCv,
              certifications: [...editableCv.certifications, {
                name: "", issuer: null, date: null, credentialId: null, url: null,
              }],
            })} type="button">+ Add certification</button>
          </>
        );
    }
  }

  const pageSections = paginateCvSections({
    sectionOrder,
    availableSections: CV_SECTIONS.filter(
      ({ id }) => Boolean(sectionContent[id]),
    ).map(({ id }) => id),
    hiddenSections,
    placements: sectionPlacements,
    wideSections,
    sectionHeights,
    pageBodyHeight,
    usesSidebar,
  });

  function renderSection(sectionId: CvSectionId): ReactNode {
    const content = sectionContent[sectionId];
    if (!content) return null;
    const additional: CvSectionId[] = ["languages","certifications","awards"];
    const isAdditional = template === "blue-professional" && additional.includes(sectionId);
    const page = pageSections.find(page => [...page.main,...page.sidebar].includes(sectionId));
    const firstAdditional = page && [...page.main,...page.sidebar].find(id => additional.includes(id));
    return (
      <div
        className={`cv-layout-section ${
          wideSections.includes(sectionId) ? "wide" : ""
        }`}
        data-placement={sectionPlacements[sectionId]}
        data-section={sectionId}
        key={sectionId}
      >
        {isAdditional ? (
          <div className="blue-additional">
            {firstAdditional === sectionId && <h3 className="blue-additional-title">Additional information</h3>}
            <div className="blue-additional-content">{content}</div>
          </div>
        ) : content}
      </div>
    );
  }

  async function deleteSection(sectionId: CvSectionId) {
    const confirmed = await askConfirmation({
      section: "CV editor",
      title: `Delete the ${sectionTitles[sectionId]} section from this CV?`,
      detail: "This removes the section and its contents. You can undo this edit.",
      action: "Delete section",
      destructive: true,
    });
    if (!confirmed) return;
    recordHistory();
    setHiddenSections((current) => [...current, sectionId]);
    const nextCv: StructuredCv = { ...editableCv };
    switch (sectionId) {
      case "profile":
        nextCv.summary = null;
        break;
      case "experience":
        nextCv.experience = [];
        break;
      case "education":
        nextCv.education = [];
        break;
      case "projects":
        nextCv.projects = [];
        break;
      case "skills":
        nextCv.skillGroups = [];
        break;
      case "languages":
        nextCv.languages = [];
        break;
      case "awards":
        nextCv.awards = [];
        break;
      case "certifications":
        nextCv.certifications = [];
        break;
    }
    onCvChange(nextCv);
  }

  const exportActions = (
      <div className="cv-preview-actions">
        <button
          type="button"
          onClick={() => {
            if (previewPagesRef.current) {
              exportPreviewPdf(previewPagesRef.current);
              onExport?.();
            }
          }}
        >
          Export PDF
        </button>
      </div>
  );

  return (
    <DateFormatContext.Provider value={dateFormat}>
    <section className="cv-preview-shell" aria-label="CV preview" style={controlsOnly?{display:"none"}:undefined}>
      {controlsHost &&
        createPortal(
        <fieldset className="cv-layout-controls" aria-label="Edit your CV">
          <div className="cv-editor-toolbar-actions">
            <h2 className="cv-editor-title">Edit your CV</h2>
            {historyActions ?? <div className="cv-history-actions">
              <button type="button" aria-label="Undo last CV edit" title="Undo" disabled={!undoStack.length} onClick={()=>undoLastChange()}>
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12"/></svg>
              </button>
              <button type="button" aria-label="Redo last CV edit" title="Redo" disabled={!redoStack.length} onClick={()=>undoLastChange(true)}>
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/></svg>
              </button>
            </div>}
          </div>
          <div className="cv-editor-tabs" role="tablist" aria-label="CV editing tools">
            {(["typography","templates","layout"] as const).map((tab,index)=>(
              <button key={tab} type="button" role="tab" id={"cv-tab-"+tab} aria-controls={"cv-panel-"+tab}
                disabled={controlsOnly&&tab!=="templates"} aria-selected={editorTab===tab} tabIndex={editorTab===tab?0:-1}
                onClick={()=>{setEditorTab(tab);setSelectedSection(undefined);setSelectedEntry(undefined)}}
                onKeyDown={event=>{
                  const tabs=["typography","templates","layout"] as const;
                  const next=event.key==="ArrowRight"?(index+1)%3:event.key==="ArrowLeft"?(index+2)%3:event.key==="Home"?0:event.key==="End"?2:null;
                  if(next!==null && !controlsOnly){event.preventDefault();setEditorTab(tabs[next]);setSelectedSection(undefined);setSelectedEntry(undefined);document.getElementById("cv-tab-"+tabs[next])?.focus()}
                }}>{tab==="templates"?"Templates":tab[0].toUpperCase()+tab.slice(1)}</button>
            ))}
          </div>
          <div className="cv-editor-scroll">
          <div role="tabpanel" id="cv-panel-typography" aria-labelledby="cv-tab-typography" hidden={editorTab!=="typography"}>
            <label className="cv-font-select">Font family
              <select aria-label="Font family" value={fontFamily} onChange={event=>{recordHistory();setFontFamily(event.target.value as typeof fontFamily)}}>
                <option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option>
              </select>
            </label>
            <div className="cv-design-numbers">
              <NumberControl label="Heading size" value={headingFontSize} min={10} max={18} step={0.5} unit="pt"
                onChange={value=>{recordHistory();setHeadingFontSize(value)}}/>
              <NumberControl label="Body size" value={bodyFontSize} min={8} max={14} step={0.5} unit="pt"
                onChange={value=>{recordHistory();setBodyFontSize(value)}}/>
              <NumberControl label="Line spacing" value={lineSpacing} min={1} max={2} step={0.1}
                onChange={value=>{recordHistory();setLineSpacing(value)}}/>
            </div>
            <fieldset className="cv-date-formats">
              <legend>Date format</legend>
              <div role="group" aria-label="Date format">
                {DATE_FORMATS.map(option=><button type="button" key={option.value}
                  aria-pressed={dateFormat===option.value}
                  onClick={()=>{recordHistory();setDateFormat(option.value)}}>{option.label}</button>)}
              </div>
            </fieldset>
          </div>
          <div role="tabpanel" id="cv-panel-templates" aria-labelledby="cv-tab-templates" hidden={editorTab!=="templates"}>
          <fieldset className="cv-template-picker">
            <legend>Choose a CV template</legend>
            {controlsOnly&&<p className="cv-original-note">Choose a template to adjust typography and layout.</p>}
            <div className="cv-template-options">
              {onOriginal&&<button type="button" className={"cv-template-option "+(controlsOnly?"selected":"")}
                aria-pressed={controlsOnly} onClick={onOriginal}>
                <span className="cv-template-name">Original CV</span>
              </button>}
              {CV_TEMPLATES.map((item) => (
                <button
                  aria-pressed={!controlsOnly && template === item.id}
                  className={`cv-template-option ${
                    !controlsOnly && template === item.id ? "selected" : ""
                  }`}
                  key={item.id}
                  onClick={() => selectTemplate(item.id)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`cv-template-swatch cv-template-swatch-${item.id}`}
                  >
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="cv-template-name">{item.label}</span>
                </button>
              ))}
            </div>
          </fieldset>
          </div>
          <div role="tabpanel" id="cv-panel-layout" aria-labelledby="cv-tab-layout" hidden={editorTab!=="layout"}>
            {selectedSection ? (
              <div className="cv-section-detail">
                {selectedEntry ? <button className="cv-section-back" type="button" onClick={()=>setSelectedEntry(undefined)}>← Back to {sectionTitles[selectedSection]}</button> : <>
                <button className="cv-section-back" type="button" onClick={()=>{setSelectedSection(undefined);setSelectedEntry(undefined)}}>← Back to sections</button>
                <label className="cv-font-select">Section name
                  <input aria-label={"Rename "+sectionTitles[selectedSection]+" section"} value={sectionTitles[selectedSection]}
                    onChange={event=>{recordHistory();setSectionTitles(current=>({...current,[selectedSection]:event.target.value}))}}/>
                </label>
                <label className="cv-font-select">Column
                  <select aria-label="Section column" value={sectionPlacements[selectedSection]}
                    onChange={event=>placeSection(selectedSection,event.target.value as SectionPlacement)}>
                    <option value="main">Main</option><option value="sidebar">Sidebar</option>
                  </select>
                </label>
                {hiddenSections.includes(selectedSection)&&<button type="button" onClick={()=>toggleSection(selectedSection)}>Restore section</button>}
                </>}
                <EntryNavigation.Provider value={{selected:selectedEntry,select:setSelectedEntry}}>
                  <div className="cv-section-editor-fields" data-entry-open={!!selectedEntry}>{renderSectionEditor(selectedSection)}</div>
                </EntryNavigation.Provider>
                {!selectedEntry && <button className="cv-section-delete" type="button" onClick={()=>void deleteSection(selectedSection)}>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>
                  </svg>
                  Delete section
                </button>}
              </div>
            ) : <>
              {usesSidebar && <NumberControl label="Sidebar width" value={sidebarWidth} min={22} max={42} unit="%"
                onChange={value=>{recordHistory();setSidebarWidth(value)}}/>}
              <div className="cv-section-controls">
                {(["main","sidebar"] as const).map(column=>(
                  <div className={"cv-column-list "+(draggedSection?"drop-ready":"")} key={column}
                    aria-label={column==="main"?"Main sections":"Sidebar sections"}
                    onDragOver={event=>event.preventDefault()}
                    onDrop={event=>{event.preventDefault();if(draggedSection)placeSection(draggedSection,column)}}>
                    <h3>{column==="main"?"Main":"Sidebar"}</h3>
                    {!sectionOrder.some(id=>sectionPlacements[id]===column)&&<p>Drop a section here</p>}
                    {sectionOrder.filter(id=>sectionPlacements[id]===column).map(sectionId=>(
                      <div className="cv-section-control" key={sectionId} draggable
                        onDragStart={event=>{event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",sectionId);setDraggedSection(sectionId)}}
                        onDragEnd={()=>setDraggedSection(null)}
                        onDragOver={event=>event.preventDefault()}
                        onDrop={event=>{event.preventDefault();event.stopPropagation();if(draggedSection&&draggedSection!==sectionId)placeSection(draggedSection,column,sectionId)}}>
                        <span className="cv-section-grip" aria-hidden="true">⠿</span>
                        <button className="cv-section-open" type="button" onClick={()=>setSelectedSection(sectionId)}>
                          {sectionTitles[sectionId]}{hiddenSections.includes(sectionId)?" (removed)":""}
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </>}
          </div>
          </div>
        </fieldset>,
        controlsHost,
      )}

      <div
        ref={previewPagesRef}
        data-template={template}
        className={`cv-preview-pages ${useDenseLayout ? "cv-preview-pages-dense" : ""}`}
        aria-label="CV pages"
      >
        {pageSections.map((sections, pageIndex) => (
          <article
            aria-label={`CV page ${pageIndex + 1}`}
            className="cv-preview-page"
            style={{"--cv-body-size":bodyFontSize+"pt","--cv-heading-size":headingFontSize+"pt","--cv-font-family":fontFamily,
              "--cv-line-spacing":lineSpacing} as CSSProperties}
            key={`cv-page-${pageIndex}`}
          >
            <div className="cv-preview-content">
            <header className="cv-preview-header" style={{
              "--cv-photo-width":`${photoSettings.size}pt`,
              "--cv-photo-height":`${photoSettings.size/photoSettings.aspectRatio}pt`,
            } as CSSProperties}>
              {photoSettings.visible && editableCv.personalInfo.photoUrl && /^data:image\/(?:jpeg|png|webp);base64,/.test(editableCv.personalInfo.photoUrl) &&
                <img className="cv-profile-photo" src={editableCv.personalInfo.photoUrl} style={{objectFit:photoSettings.fit}} alt="Profile photo"/>}
              <div>
                <h2>
                  <EditableText
                    editMode={false}
                    onChange={(value) =>
                      updateCv({
                        ...editableCv,
                        personalInfo: {
                          ...editableCv.personalInfo,
                          fullName: value,
                        },
                      })
                    }
                    value={editableCv.personalInfo.fullName ?? "Untitled CV"}
                  />
                </h2>
                {editableCv.headline && (
                  <p>
                    <EditableText
                      editMode={false}
                      onChange={(value) =>
                        updateCv({
                          ...editableCv,
                          headline: value,
                        })
                      }
                      value={editableCv.headline}
                    />
                  </p>
                )}
              </div>

              {contacts.length > 0 && (
                <ul aria-label="Contact details">
                  {contacts.map((item) => (
                    <li key={item.key}>
                      {(["linkedin","github","portfolio"] as string[]).includes(item.key) && item.value ? (
                        projectUrlHref(item.value)
                          ? <a href={projectUrlHref(item.value)} rel="noreferrer" target="_blank">
                              {editableCv.personalInfo[(item.key+"Label") as "linkedinLabel"|"githubLabel"|"portfolioLabel"]||item.value}
                            </a>
                          : <span>{item.value}</span>
                      ) : <EditableText editMode={false} onChange={()=>{}} value={item.value}/>}
                    </li>
                  ))}
                </ul>
              )}
            </header>

            <div
              className="cv-preview-columns"
              style={{
                gridTemplateColumns: usesSidebar
                  ? `minmax(0, ${100 - sidebarWidth}fr) minmax(0, ${sidebarWidth}fr)`
                  : "minmax(0, 1fr)",

                "--cv-line-spacing": lineSpacing,
              } as CSSProperties}
            >
              <div className="cv-preview-main">
                {sections.main.map(renderSection)}
              </div>
              {usesSidebar && (
                <aside className="cv-preview-sidebar">
                  {sections.sidebar.map(renderSection)}
                </aside>
              )}
            </div>
            {pageSections.length > 1 && (
              <footer className="cv-preview-page-number">
                Page {pageIndex + 1} of {pageSections.length}
              </footer>
            )}
          </div>
          </article>
        ))}
      </div>

      {!controlsOnly && (exportHost ? createPortal(exportActions, exportHost) : exportActions)}
    </section>
    </DateFormatContext.Provider>
  );
}
