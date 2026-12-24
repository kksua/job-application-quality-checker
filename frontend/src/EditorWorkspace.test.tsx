import { useState } from "react";
import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { test, expect, vi } from "vitest";
import { EditorWorkspace } from "./EditorWorkspace";
import { FloatingAssistant } from "./FloatingAssistant";
import { focusCvContent } from "./workspaceEvents";

test("collapsing editing preserves controls and preview zoom stays outside document markup",async()=>{
  const person=userEvent.setup();
  render(<EditorWorkspace tools={<label>Draft<input defaultValue="Original"/></label>}
    suggestions={<p>A margin note</p>} assistant={null} saveControls={<button>Save CV</button>}
    onToolsHost={vi.fn()} onExportHost={vi.fn()}>
    <article className="cv-preview-page" style={{width:"210mm",height:"297mm"}}><span className="cv-preview-editable">Document</span></article>
  </EditorWorkspace>);
  await person.clear(screen.getByLabelText("Draft"));await person.type(screen.getByLabelText("Draft"),"Edited");
  await person.click(screen.getByRole("button",{name:"Close editing panel"}));
  expect(screen.getByLabelText("Draft").closest("aside")).toHaveAttribute("inert");
  await person.click(screen.getByRole("button",{name:"Open editing panel"}));
  expect(screen.getByLabelText("Draft")).toHaveValue("Edited");
  await person.click(screen.getByRole("button",{name:"Zoom in"}));
  expect(screen.getByLabelText("Zoom percentage")).toHaveTextContent("110%");
  expect(document.querySelector(".cv-preview-page")).toHaveStyle({width:"210mm",height:"297mm"});
  expect(document.querySelector(".cv-preview-page")?.getAttribute("style")).not.toContain("zoom");
  await person.click(screen.getByRole("button",{name:"Fit to width"}));
  expect(screen.getByRole("button",{name:"Fit to width"})).toHaveAttribute("aria-pressed","true");
  await person.click(screen.getByRole("button",{name:"Close suggestions panel"}));
  expect(screen.getByRole("button",{name:"Open suggestions"})).toHaveAttribute("aria-expanded","false");
  fireEvent(window,new Event("joblyst:open-suggestions"));
  expect(screen.getByRole("button",{name:"Close suggestions"})).toHaveAttribute("aria-expanded","true");
  focusCvContent("Document");
  await waitFor(()=>expect(document.querySelector(".cv-preview-editable")).toHaveAttribute("data-suggestion-highlight","true"));
});

test("Emma opens on request, preserves draft and conversation when minimised, and dismisses greeting",async()=>{
  const person=userEvent.setup();
  function Conversation(){const [message,setMessage]=useState("");return <label>Your CV edit request<textarea value={message} onChange={event=>setMessage(event.target.value)}/></label>}
  render(<FloatingAssistant><Conversation/></FloatingAssistant>);
  expect(screen.queryByRole("dialog")).toBeNull();
  await person.click(screen.getByRole("button",{name:"Hi, I’m Emma. Need help refining your CV?"}));
  const popup=screen.getByRole("dialog",{name:"Emma · CV assistant"});
  await person.type(within(popup).getByLabelText("Your CV edit request"),"Keep this draft");
  await person.click(within(popup).getByRole("button",{name:"Minimise Emma chat"}));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Hi, I’m Emma. Need help refining your CV?")).toBeNull();
  await person.click(screen.getByRole("button",{name:"Open Emma chat"}));
  expect(screen.getByLabelText("Your CV edit request")).toHaveValue("Keep this draft");
  await person.keyboard("{Escape}");
  await waitFor(()=>expect(screen.getByRole("button",{name:"Open Emma chat"})).toHaveFocus());
});

test("outside clicks deselect all suggestion highlights and their active card", async()=>{
  const {HighlightCvButton}=await import("./HighlightCvButton");
  render(<EditorWorkspace tools={<div className="pdf-inspector"><input aria-label="Selected text control"/></div>}
    suggestions={<article><HighlightCvButton label="repeated React" text="React" mode="word"/></article>}
    assistant={null} saveControls={null} onToolsHost={vi.fn()} onExportHost={vi.fn()}>
    <article className="cv-preview-page">
      <p>React experience</p><p>React project</p><div aria-label="Blank page area"/>
    </article>
  </EditorWorkspace>);
  const button=screen.getByRole("button",{name:"Highlight repeated React in CV"});
  fireEvent.click(button);
  await waitFor(()=>expect(document.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(2));
  expect(button.closest("article")).toHaveAttribute("data-active-suggestion","true");
  fireEvent.pointerDown(screen.getByText("React experience"));
  fireEvent.pointerDown(screen.getByLabelText("Selected text control"));
  expect(document.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(2);
  fireEvent.pointerDown(screen.getByLabelText("Blank page area"));
  expect(document.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(0);
  expect(button.closest("article")).not.toHaveAttribute("data-active-suggestion");
  expect(screen.queryByRole("button",{name:"Clear CV highlights"})).not.toBeInTheDocument();
  fireEvent.click(button);
  await waitFor(()=>expect(document.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(2));
  fireEvent.keyDown(document,{key:"Escape"});
  expect(document.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(0);
});
