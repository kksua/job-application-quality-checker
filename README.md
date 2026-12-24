<p align="center">
  <img
    src="https://readme-typing-svg.demolab.com?font=Space+Grotesk&weight=700&size=36&pause=1500&color=6C5FC7&center=true&vCenter=true&width=950&lines=Job+Application+Quality+Checker"
    alt="Job Application Quality Checker"
  />
</p>

<p align="center">
  A full-stack CV analysis tool that compares a candidate CV with a job description, checks ATS readiness, identifies skill gaps, generates AI-assisted improvements and exports CV as a pdf.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-6C5FC7?style=for-the-badge&logo=react&logoColor=white" />
  <img src="https://img.shields.io/badge/TypeScript-8B7FE8?style=for-the-badge&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/FastAPI-6C5FC7?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/OpenAI-8B7FE8?style=for-the-badge&logo=openai&logoColor=white" />
</p>

---

**Live application:**  [Joblyst](https://joblyst-ai.vercel.app/)

**Demo video:**  




https://github.com/user-attachments/assets/c53f4dab-907a-4e45-b1d4-6d99ffcf4a66



> The demo shows the workflow from CV analysis to structured editing, AI tailoring and bullet rewriting.

---

## About the Project

Job Application Quality Checker is a full-stack application designed to help candidates understand how well their CV matches a specific job description and improve it before applying.

Users can paste or upload a CV, analyse it against a target role, review ATS readiness and skill gaps, generate AI-assisted improvements, edit the structured CV and export the final version.

---

## Main Features

- Guest access and [optional Supabase sign-in](docs/accounts.md) with email or Google. Guests can export a PDF before leaving. Signed-in users can save up to five editable CVs in [My CVs](docs/accounts.md#set-up-my-cvs), with private PDF storage and automatic saving after the first save.

- CV vs job description analysis using plain text or pdf as input
- Weighted job-match score 
- ATS readiness analysis
- AI-generated job-specific headline and summary
- Edit text directly in the uploaded PDF layout or switch to one of seven Joblyst templates
- Review and approve AI improvements for selected passages, undo edits, and check fit before download
- Review individual Emma suggestions before applying them
- Compare original and edited match scores, ATS readiness and skill counts
- AI bullet rewriting for experience and projects
- Text-area editing for CV sections
- Six monochrome A4 CV templates with natural multi-page layout, section ordering, rename/delete controls, sidebar placement, rich-text formatting and undo in the scrollable Edit panel below the chat
- PDF CV export that retains the selected template and layout settings

---

## Tech Stack


<p>
  <img src="https://img.shields.io/badge/Frontend-6C5FC7?style=for-the-badge&logoColor=white" />
  &nbsp;&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;   React · TypeScript · Vite · Vitest · CSS
</p>

<p>
  <img src="https://img.shields.io/badge/Backend-8B7FE8?style=for-the-badge&logoColor=white" />
  &nbsp;&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;   Python 3.11+ · FastAPI · Pydantic · pytest · Ruff · mypy
</p>

<p>
  <img src="https://img.shields.io/badge/AI-9B8FE0?style=for-the-badge&logoColor=white" />
  &nbsp;&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;   OpenAI API · Structured AI Responses · Prompt-Based CV Tailoring · Fact-Preservation Guardrails
</p>

<p>
  <img src="https://img.shields.io/badge/DevOps-B8AEF0?style=for-the-badge&logoColor=white" />
  &nbsp;&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;   Git · GitHub · GitHub Actions · Vercel
</p>

---

## Installation

### Clone the repository
```bash
git clone https://github.com/kksua/job-application-quality-checker.git
cd job-application-quality-checker
```

### Backend setup
```bash
cd backend
python3.12 -m venv .venv312
source .venv312/bin/activate
python -m pip install -e ".[dev]"
uvicorn app.main:app --reload
```

The API runs at `http://127.0.0.1:8000`.

Run the frontend in a second terminal from the repository root. Vite proxies
`/api` to the backend. The default configuration supports analysis, manual
editing, comparison, local saving and PDF export without an OpenAI key.
For live AI, see [production setup and safeguards](docs/production.md).
Use separate credentials and a separate Redis database for development.

Core checks:

```bash
ruff format --check .
ruff check .
mypy app
pytest
```

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

The app runs at `http://127.0.0.1:5173`.

Keep `VITE_API_BASE_URL` unset for same-origin requests. If using a separate
API origin, configure CORS and check that the browser accepts the visitor cookie.

Core checks:

```bash
npm run build
npm run lint
npm run test:run
```

---

## Original CV editor

Upload a text-based PDF, enter a job description and click **Analyse Application**.
The extracted text box is for correcting analysis input. To change the actual PDF,
choose **Original CV** in the **Templates** tab, select a passage on the rendered page
and edit it using the formatting toolbar. Changes appear automatically. Use
**Improve with AI** to review and accept a rewrite of the selection, or
**Restore original** to reset it. Undo/redo sits beside **Edit your CV**.
Click outside the selection controls or press Escape to deselect.
Each AI action uses the same allowance as template editing.

Use **Re-run analysis** to refresh the main results for the edited CV without
resetting the editor. **Compare results** retains the initial analysis as its baseline,
including when the CV is saved and reopened.
PDF reading order can differ from the extracted input for multiple columns.
**Export PDF** downloads a PDF with the edited text in place. If text is too
long, shorten it, reduce the size or select a template with flexible layout.
Check links and formatting in the downloaded file. Editing visible text does
not change hyperlink destinations and is not a secure redaction tool.

Switch designs with the same selector. Unique matching text carries across designs.
Ambiguous changes and formatting remain local to the current design.
Use **Export CV** to download the edited PDF or open the print dialog for a template.

## Limitations and future improvements

- Text-based PDFs only. Check extracted text, especially multi-column layouts. Scans require OCR.
- Original editing supports horizontal text on up to ten standard, unrotated PDF pages under the 5 MB upload limit. Nested or unsupported layouts fall back to templates.
- PDFium renders pages; pypdf patches selected text while preserving the original font resource and character encoding for text-only edits. Original font metrics keep edits within the existing lines. Embedded subsets cannot display characters they do not contain; these edits report an error instead of silently substituting a font. Explicit bold/italic changes may use a standard PDF font. Complex scripts and automatic page reflow are not supported in this mode.
- Reanalysis scores the visible preview text. Check the exported document before applying.
- Joblyst leaves earlier browser saves untouched. Saved CVs use the signed-in account. Existing browser drafts are not imported.
- Future work includes DOCX import and multilingual tailoring.

Context-aware repetition checks and configurable thresholds are documented in [Repetition review](docs/repetition.md).

Quantification, paragraph boundaries and optional contact checks: [Writing checks](docs/writing-checks.md).

Experience scoring details and configuration: [Experience relevance](docs/experience-relevance.md).
