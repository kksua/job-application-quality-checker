export const CV_TEMPLATES = [
  { id: "classic", label: "Classic" },
  { id: "modern", label: "Modern" },
  { id: "minimal", label: "Minimal" },
  { id: "executive", label: "Executive" },
  { id: "creative", label: "Creative" },
  { id: "compact", label: "Compact" },
  { id: "blue-professional", label: "Blue Professional" },
] as const;

export type CvTemplate = (typeof CV_TEMPLATES)[number]["id"];
