import type { Snapshot } from "./api/documents";
import { preview } from "./original";

// Only the first page is needed for the gallery. Never upload the rendered full page.
export async function thumbnail(snapshot: Snapshot): Promise<string | null> {
  try {
    let source: HTMLImageElement | HTMLCanvasElement;
    if (snapshot.pdf?.active) {
      const current = document.querySelector<HTMLImageElement>(
        '.pdf-sheet img[alt="Original CV page 1"]',
      );
      if (current?.naturalWidth) source = current;
      else {
        const { file, edits } = snapshot.pdf;
        const result = await preview(file, edits, 0);
        const image = new Image();
        image.src = "data:image/png;base64," + result.image;
        await image.decode();
        source = image;
      }
    } else {
      const page = document.querySelector<HTMLElement>(
        "#tailor .cv-preview-page",
      );
      if (!page?.offsetWidth) return null;
      const { toCanvas } = await import("html-to-image");
      source = await toCanvas(page, {
        pixelRatio: 1,
        canvasWidth: 480,
        canvasHeight: Math.round((480 * page.offsetHeight) / page.offsetWidth),
        skipFonts: true,
        style: { transform: "none", boxShadow: "none", "--cv-highlight-background":"transparent", "--cv-highlight-outline":"transparent" } as Partial<CSSStyleDeclaration>,
        filter: (node) =>
          !(node instanceof HTMLImageElement) ||
          node.src.startsWith("data:image/"),
      });
    }
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    const width =
      source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const height =
      source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    canvas.height = Math.min(640, Math.round((canvas.width * height) / width));
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.height) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", 0.76);
    return image.length <= 100000 ? image : null;
  } catch {
    return null;
  }
}
