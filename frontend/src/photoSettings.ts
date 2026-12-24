import type { PhotoSettings } from "./types/cv";

export function getPhotoSettings(value?: unknown): PhotoSettings {
  const source = value && typeof value === "object"
    ? value as Partial<PhotoSettings> : {};
  const number = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value)) : fallback;
  return {
    visible: source.visible !== false,
    fit: source.fit === "contain" ? "contain" : "cover",
    size: number(source.size, 80, 40, 120),
    aspectRatio: number(source.aspectRatio, 1, 0.5, 2),
  };
}
