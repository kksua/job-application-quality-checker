import {useState} from "react";
import {fireEvent,render,screen,within,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {test,expect,vi} from "vitest";
import {CvPreview} from "./CvPreview";
import {ProfilePhoto} from "./ProfilePhoto";
import type {StructuredCv} from "./types/cv";

const cv:StructuredCv={
 personalInfo:{fullName:"Test Candidate",email:"test@example.com",phone:null,location:"Paris",linkedin:"https://linkedin.com/in/example",github:"https://github.com/example",portfolio:"https://example.com",photoUrl:"data:image/jpeg;base64,photo"},
 headline:"Frontend Developer",summary:"Builds accessible applications.",
 experience:[],education:[],languages:[],certifications:[],
 projects:[{name:"Application",subtitle:null,organization:null,location:null,dates:{startDate:"2026",endDate:null},description:null,bullets:[],technologies:[],url:"https://github.com/example/application"}],
 awards:[{title:"Hackathon",organization:null,date:"2026",placement:null,description:"Built a useful application.",bullets:["First result.","Second result."]}],
 skillGroups:[],
};
function editor(){
 const host=document.createElement("div");document.body.append(host);
 const changed=vi.fn();
 function Editor(){
  const [value,setValue]=useState(cv);
  return <CvPreview controlsHost={host} cv={value} onCvChange={next=>{changed(next);setValue(next)}}/>;
 }
 render(<Editor/>);
 return {host,changed};
}
async function section(person:ReturnType<typeof userEvent.setup>,host:HTMLElement,name:string){
 const tools=within(host);
 await person.click(tools.getByRole("tab",{name:"Layout"}));
 await person.click(tools.getByRole("button",{name}));
}

test("profile photo and contact link labels appear in preview and PDF markup",async()=>{
 const person=userEvent.setup();
 const {host,changed}=editor();
 await section(person,host,"Profile");
 for(const [label,text] of [["GitHub","Code"],["LinkedIn","Connect"],["Portfolio","My work"]]){
  fireEvent.change(within(within(host).getByRole("group",{name:label+" link"})).getByLabelText("Label"),{target:{value:text}});
 }
 const preview=within(screen.getByRole("region",{name:"CV preview"}));
 expect(preview.getByRole("link",{name:"Code"})).toHaveAttribute("href","https://github.com/example");
 expect(preview.getByRole("link",{name:"Connect"})).toHaveAttribute("href","https://linkedin.com/in/example");
 expect(preview.getByRole("link",{name:"My work"})).toHaveAttribute("href","https://example.com/");
 expect(preview.getByAltText("Profile photo")).toHaveAttribute("src",cv.personalInfo.photoUrl);
 await person.click(screen.getByRole("button",{name:"Export PDF"}));
 const exported=[...document.querySelectorAll("iframe")].at(-1)!.contentDocument!;
 expect(exported.querySelector(".cv-profile-photo")).toHaveAttribute("src",cv.personalInfo.photoUrl);
 expect(exported.querySelector('a[href="https://github.com/example"]')).toHaveTextContent("Code");
 expect(changed.mock.lastCall?.[0].personalInfo.githubLabel).toBe("Code");
 await person.click(within(host).getByRole("button",{name:"Delete photo"}));
 expect(preview.queryByAltText("Profile photo")).toBeNull();
 host.remove();
});
test("project labels change display text while title linking remains optional",async()=>{
 const person=userEvent.setup();const {host}=editor();
 await section(person,host,"Projects");
 await person.click(within(host).getByRole("button",{name:"Edit Project entry 1"}));
 fireEvent.change(within(host).getByLabelText("Label"),{target:{value:"Source code"}});
 const preview=within(screen.getByRole("region",{name:"CV preview"}));
 expect(preview.getByRole("link",{name:"Source code"})).toHaveAttribute("href",cv.projects[0].url);
 await person.click(within(host).getByLabelText("Show link in title"));
 expect(preview.getByRole("link",{name:"Application"})).toHaveAttribute("href",cv.projects[0].url);
 expect(preview.queryByRole("link",{name:"Source code"})).toBeNull();
 host.remove();
});
test("award descriptions and details have formatting tools and export real ordered lists",async()=>{
 const person=userEvent.setup();const {host}=editor();
 await section(person,host,"Awards");await person.click(within(host).getByRole("button",{name:"Edit Award entry 1"}));
 const description=within(host).getByRole("textbox",{name:"Description"});
 await person.click(within(description.closest(".cv-rich-text-editor") as HTMLElement).getByRole("button",{name:"Bold text"}));
 expect(within(host).getAllByRole("textbox",{name:"Description"})).toHaveLength(1);
 expect(description).toHaveTextContent("First result.");
 await person.click(within(description.closest(".cv-rich-text-editor") as HTMLElement).getByRole("button",{name:"Numbered list"}));
 const award=document.querySelector('[data-section="awards"]')!;
 expect(award).toHaveTextContent("Built a useful application.");
 expect(award.querySelectorAll("ol li")).toHaveLength(3);
 expect(within(host).queryByLabelText("Bullet 1")).toBeNull();
 await person.click(screen.getByRole("button",{name:"Export PDF"}));
 const exported=[...document.querySelectorAll("iframe")].at(-1)!.contentDocument!;
 expect(exported.querySelectorAll('[data-section="awards"] ol li')).toHaveLength(3);
 host.remove();
});
test("profile upload rejects unsupported files without replacing the photo",async()=>{
 const change=vi.fn();render(<ProfilePhoto value={null} onChange={change}/>);
 fireEvent.change(screen.getByLabelText("Upload profile photo"),{target:{files:[new File(["svg"],"photo.svg",{type:"image/svg+xml"})]}});
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("JPG, PNG or WebP"));
 expect(change).not.toHaveBeenCalled();
});

test("photo visibility and applied settings survive in CV data and PDF markup",async()=>{
 const person=userEvent.setup();const {host,changed}=editor();
 await section(person,host,"Profile");
 const preview=within(screen.getByRole("region",{name:"CV preview"}));
 await person.click(within(host).getByRole("button",{name:"Hide photo"}));
 expect(preview.queryByAltText("Profile photo")).toBeNull();
 expect(changed.mock.lastCall?.[0].personalInfo.photoUrl).toBe(cv.personalInfo.photoUrl);
 expect(changed.mock.lastCall?.[0].personalInfo.photoSettings.visible).toBe(false);
 await person.click(within(host).getByRole("button",{name:"Show photo"}));
 await person.click(within(host).getByRole("button",{name:"Edit photo"}));
 let popup=within(screen.getByRole("dialog",{name:"Edit profile photo"}));
 await person.click(popup.getByRole("button",{name:"Contain"}));
 await person.click(popup.getByRole("button",{name:"Cancel"}));
 expect(preview.getByAltText("Profile photo")).toHaveStyle({objectFit:"cover"});
 await person.click(within(host).getByRole("button",{name:"Edit photo"}));
 popup=within(screen.getByRole("dialog",{name:"Edit profile photo"}));
 await person.click(popup.getByRole("button",{name:"Contain"}));
 await person.click(popup.getByRole("button",{name:"Increase photo size"}));
 await person.click(popup.getByRole("button",{name:"Portrait"}));
 await person.click(popup.getByRole("button",{name:"Apply photo"}));
 expect(preview.getByAltText("Profile photo")).toHaveStyle({objectFit:"contain"});
 expect(changed.mock.lastCall?.[0].personalInfo.photoSettings).toEqual({visible:true,fit:"contain",size:81,aspectRatio:0.75});
 await person.click(screen.getByRole("button",{name:"Export PDF"}));
 const exported=[...document.querySelectorAll("iframe")].at(-1)!.contentDocument!;
 expect(exported.querySelector(".cv-profile-photo")).toHaveStyle({objectFit:"contain"});
 expect((exported.querySelector(".cv-preview-header") as HTMLElement).style.getPropertyValue("--cv-photo-width")).toBe("81pt");
 host.remove();
});
