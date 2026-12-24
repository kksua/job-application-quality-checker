// Preserve semantic paragraph and list boundaries for analysis of the visible CV.
export function readCvPreviewText(root:HTMLElement):string {
  const blocks=new Set(["DIV","P","H1","H2","H3","H4","H5","H6","HEADER","SECTION","ARTICLE","UL","OL"]);
  function read(node:Node):string {
    if(node.nodeType===Node.TEXT_NODE)return node.textContent??"";
    if(!(node instanceof Element))return "";
    if(["BUTTON","SCRIPT","STYLE","SVG"].includes(node.tagName)||node.getAttribute("aria-hidden")==="true")return "";
    if(node.tagName==="BR")return "\n";
    const text=Array.from(node.childNodes).map(read).join("");
    if(node.tagName==="LI"){
      const metadata=node.closest('.cv-preview-header,[data-section="skills"],[data-section="languages"],[data-section="certifications"]');
      return metadata?`\n${text.trim()}\n\n`:`- ${text.trim()}\n`;
    }
    return blocks.has(node.tagName)?`\n${text.trim()}\n`:text;
  }
  return read(root).replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
}
