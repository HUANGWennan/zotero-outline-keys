/* Zotero 10; this add-on does not change the note format or call a network service. */
const TAG = "大纲编辑";
const PREFIX = /^\s*(?:文献总结|Zotero 原生总结)/;
const targets = new Map();
let oldRegister, oldUnregister, register, unregister;
let running = false;
let bnHook;
const MIME = "application/x-zotero-outline-branch";
const MAX_DEPTH=64;
const DEPTH_ID=/^zoutline-depth-([0-9]+)--(.*)$/;
function logicalDepth(level,id) {
  const m=level===6 && DEPTH_ID.exec(id||"");
  const n=m?Number(m[1]):level;
  return n>=7&&n<=MAX_DEPTH?n:level;
}
function headingAttrs(attrs,depth,iframe) {
  const m=DEPTH_ID.exec(attrs.id||"");
  const original=m?(m[2].startsWith("generated-")?null:m[2]):attrs.id;
  const id=depth>6?"zoutline-depth-"+depth+"--"+(original||m?.[2]||"generated-"+Zotero.Utilities.randomString(16)):original;
  return Components.utils.cloneInto({...attrs,level:Math.min(depth,6),id:id||null},iframe);
}

function enabled(item, view) {
  const first = view.state.doc.firstChild;
  return Boolean(item && !item.deleted && item.isNote() &&
    (item.hasTag?.(TAG) || (first?.type.name === "heading" && PREFIX.test(first.textContent))));
}

const INDENT_CLASS = "zotero-outline-visual-indent";
function installVisualIndent(instance, view) {
  const doc = view.dom.ownerDocument;
  const css = doc.createElement("style");
  const headingSel = `.primary-editor.${INDENT_CLASS} > :is(h1,h2,h3,h4,h5,h6)`;
  const childSel = `.primary-editor.${INDENT_CLASS} > :is(h2,h3,h4,h5,h6)`;
  const any = `.primary-editor.${INDENT_CLASS}`;
  const anno = `blockquote:has(> p > a[href="${ANNOTATION_MARK}"])`;
  const comm = `blockquote:has(> p > a[href="${COMMENT_MARK}"])`;
  const node = `:is(h1,h2,h3,h4,h5,h6,li > p:first-child)`;
  css.textContent = Array.from({length:5}, (_,i) =>
    `.${INDENT_CLASS} > h${i+2} { --zotero-outline-gutter: ${(i+1)*1.5}rem; margin-inline-start: var(--zotero-outline-gutter) !important; }`
  ).join("\n") + Array.from({length:5},(_,i)=>
    `\n${any} > h${i+2} + ${anno} { margin-inline-start: ${(i+1)*1.5}rem; }`
  ).join("") + `
    /* Better Notes draws its H-level badge here. Hide only the badge. */
    ${headingSel}::before { content: "" !important; opacity: 0 !important; }
    ${childSel} { position: relative; }
    /* Purely visual gutter, extending through the surrounding half-line space. */
    ${any}:not(.zotero-continuous-guides) > :is(h2,h3,h4,h5,h6)::after {
      content: ""; position: absolute; pointer-events: none;
      inset-block: -.5rem; inset-inline-start: calc(1.5rem - var(--zotero-outline-gutter));
      inline-size: calc(var(--zotero-outline-gutter) - 1.5rem);
      background-image: repeating-linear-gradient(to right, transparent 0 .75rem,
        currentColor .75rem calc(.75rem + 1px), transparent calc(.75rem + 1px) 1.5rem);
      opacity: .20;
    }
    ${any} ${anno} {
      border-inline-start: 1px solid color-mix(in srgb,currentColor 26%,transparent);
      background: transparent; font-size: .94em; font-style: normal;
      padding-inline-start:.8rem; margin-block:.3rem .7rem;
    }
    ${any} ${anno} > p { color:color-mix(in srgb,currentColor 76%,transparent); margin-block:.18rem; }
    ${any} ${anno} a[href="${ANNOTATION_MARK}"] { color:inherit; text-decoration:none; pointer-events:none; }
    ${any} ${comm} { display:none !important; }
    ${any} ${node}:has(+ blockquote > p > a[href="${COMMENT_MARK}"], + blockquote + blockquote > p > a[href="${COMMENT_MARK}"]) {
      background-color:color-mix(in srgb,#ffca28 22%,transparent);
      box-shadow:inset 0 -1px color-mix(in srgb,#c98b00 70%,transparent);
      border-radius:2px;
    }
    .zotero-outline-comment-hover {
      position:fixed; z-index:100099; display:grid; place-items:center;
      width:26px; height:26px; padding:3px; cursor:pointer;
      border-radius:5px; border:0; color:CanvasText;
      background:Canvas; box-shadow:0 0 0 1px color-mix(in srgb,CanvasText 12%,transparent);
    }
    .zotero-outline-comment-hover[hidden] { display:none !important; }
    .zotero-outline-comment-hover:hover {
      color:AccentColor; box-shadow:0 0 0 1px AccentColor;
    }
    .zotero-outline-comment-hover svg { width:17px; height:17px; pointer-events:none; }
    .zotero-outline-comment-popup {
      position:fixed; z-index:100100; box-sizing:border-box; inline-size:min(315px,calc(100vw - 16px));
      max-block-size:calc(100vh - 16px); overflow:auto; padding:10px;
      color:CanvasText; background:Canvas; border:1px solid color-mix(in srgb,CanvasText 26%,Canvas);
      border-top:3px solid #e2af23; border-radius:7px; box-shadow:0 5px 20px rgba(0,0,0,.2);
      font:13px system-ui,sans-serif;
    }
    .zotero-outline-comment-popup .heading-preview { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; opacity:.68; margin-block:6px; }
    .zotero-outline-comment-popup textarea {
      box-sizing:border-box; width:100%; min-height:78px; resize:vertical; background:Field; color:FieldText;
      padding:6px; border:1px solid color-mix(in srgb,CanvasText 30%,Canvas); border-radius:4px; font:inherit;
    }
    .zotero-outline-comment-popup button { margin-inline-end:6px; margin-top:5px; }
    `;
  css.textContent += Array.from({length:MAX_DEPTH-6},(_,i)=>{
    const depth=i+7;
    return `.${INDENT_CLASS} > h6[id^="zoutline-depth-${depth}--"] { --zotero-outline-gutter: ${(depth-1)*1.5}rem; margin-inline-start:min(var(--zotero-outline-gutter),65%) !important; }`;
  }).join("\n");
  doc.head.appendChild(css);
  const refresh = () => view.dom.classList.toggle(INDENT_CLASS, enabled(instance._item,view));
  refresh();
  return {
    refresh,
    release() {
      css.remove();
      view.dom.classList.remove(INDENT_CLASS);
    },
  };
}

let nextGuideId=0;
function installContinuousGuides(instance, view, iframe) {
  const dom=view.dom, doc=dom.ownerDocument, win=doc.defaultView;
  const id="zotero-branch-guide-host-"+(++nextGuideId);
  const ns="http://www.w3.org/2000/svg";
  const sheet=doc.createElement("style"), svg=doc.createElementNS(ns,"svg"), ink=doc.createElementNS(ns,"path");
  svg.classList.add("zotero-branch-guide-layer");
  svg.setAttribute("aria-hidden","true");
  svg.style.cssText="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;z-index:2;color:CanvasText";
  ink.setAttribute("fill","none");ink.setAttribute("stroke","currentColor");
  ink.setAttribute("stroke-opacity",".20");ink.setAttribute("stroke-width","1");
  svg.appendChild(ink);doc.body.appendChild(svg);doc.head.appendChild(sheet);
  dom.classList.add(id);
  let timer=null, disposed=false, lastSheet="";
  const levelOf=e=>/^H[1-6]$/.test(e.tagName)?logicalDepth(Number(e.tagName[1]),e.id):0;
  const folded=new WeakSet(), buttons=new Map();
  const foldStyle=doc.createElement("style");
  foldStyle.textContent=`
    .${id}-toggle {position:fixed;z-index:99999;display:grid;place-items:center;
      padding:0;border:0;border-radius:4px;background:transparent;color:CanvasText;
      opacity:.62;cursor:pointer;font:13px/1 system-ui;user-select:none;}
    .${id}-toggle:hover {opacity:1;background:rgba(128,128,128,.18);}
    @media print {.${id}-toggle{display:none!important}}
  `;
  doc.head.appendChild(foldStyle);
  const prune=(keep=new Set())=>{
    for(const [el,b] of buttons)if(!keep.has(el)){b.remove();buttons.delete(el);}
  };
  const toggle=el=>{
    if(!dom.isSameNode(el.parentElement))return;
    try{
      const rows=Array.from(dom.children), i=rows.indexOf(el), depth=levelOf(el);
      if(i<0||!depth)return;
      let end=i+1;
      while(end<rows.length&&(!levelOf(rows[end])||levelOf(rows[end])>depth))end++;
      if(folded.has(el)){
        for(let j=i;j<end;j++)folded.delete(rows[j]);
      }else{
        const state=view.state, sel=state.selection;
        const start=view.posAtDOM(el,0)+view.state.doc.resolve(view.posAtDOM(el,0)).parent.content.size;
        const stop=end===rows.length?state.doc.content.size+1:view.posAtDOM(rows[end],0)-1;
        if(sel.to>start&&sel.from<stop){
          view.dispatch(state.tr.setSelection(sel.constructor.near(state.doc.resolve(start),-1)));
        }
        folded.add(el);
      }
      if(timer!==null)clearTimeout(timer);
      draw();
    }catch(err){Zotero.logError(err);}
  };
  const place=(el,r,rtl,gap)=>{
    let b=buttons.get(el);
    if(!b){
      b=doc.createElement("button");b.type="button";b.tabIndex=-1;
      b.className=id+"-toggle";
      b.addEventListener("mousedown",ev=>ev.preventDefault(),true,true);
      b.addEventListener("click",ev=>{ev.preventDefault();ev.stopPropagation();toggle(el);},true,true);
      doc.body.appendChild(b);buttons.set(el,b);
    }
    const closed=folded.has(el),size=Math.max(14,Math.min(20,gap*2.2));
    const style=win.getComputedStyle(el);
    const line=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.35;
    b.style.width=b.style.height=size+"px";
    b.style.left=Math.max(0,rtl?r.right:r.left-size-1)+"px";
    b.style.top=(r.top+(parseFloat(style.paddingTop)||0)+(Math.min(line,r.height)-size)/2)+"px";
    if(b.getAttribute("aria-expanded")===String(!closed))return;
    b.textContent=closed?(rtl?"◀":"▶"):"▼";
    b.title=closed?"展开全部下级":"收起全部下级";
    b.setAttribute("aria-expanded",String(!closed));
    b.setAttribute("aria-label",b.title+" "+el.textContent.slice(0,50));
  };
  const draw=()=>{
    timer=null;
    if(disposed)return;
    try {
      if (!enabled(instance._item,view) || !dom.isConnected) {
        prune();dom.classList.remove("zotero-continuous-guides");ink.removeAttribute("d");
        if(lastSheet){sheet.textContent="";lastSheet="";}
        return;
      }
      const rows=Array.from(dom.children);
      const bodyRules=new Map(), branches=new Set(), keep=new Set(), hide=[];
      let parent=null, hiddenUnder=0;
      for(let i=0;i<rows.length;i++){
        const row=rows[i], h=levelOf(row);
        if(h){
          if(parent&&h>levelOf(parent))branches.add(parent);
          parent=row;
        }else if(parent&&(row.textContent.trim()||row.querySelector("img,math-display,table,hr,video,svg")||row.matches("math-display,hr,table"))){
          branches.add(parent);
        }
      }
      // Reopen ancestors when Tab, a drop or a navigation command moves the caret inside.
      if(buttons.size && view.state.selection.empty){
        const head=view.state.selection.$head;
        let row=head.depth?view.nodeDOM(head.before(1)):null;
        let level=row&&levelOf(row)||MAX_DEPTH+1;
        for(row=row?.previousElementSibling;row;row=row.previousElementSibling){
          const h=levelOf(row);
          if(h&&h<level){folded.delete(row);level=h;if(h===1)break;}
        }
      }
      for(let i=0;i<rows.length;i++){
        const row=rows[i],h=levelOf(row);
        if(h&&h<=hiddenUnder)hiddenUnder=0;
        if(hiddenUnder)hide.push(i+1);
        else if(folded.has(row)){
          if(branches.has(row))hiddenUnder=h;
          else folded.delete(row);
        }
      }
      for(let i=0,level=0;i<rows.length;i++){
        const h=levelOf(rows[i]);
        if(h)level=h;
        if(level>1 && !h){
          if(!bodyRules.has(level))bodyRules.set(level,[]);
          bodyRules.get(level).push(i+1);
        }
      }
      // Shift the blocks under their heading only in this editor. No saved
      // indentation, DOM decoration inside the note, or format changes.
      let value=Array.from(bodyRules,([level,idx])=>idx.map(n=>`.${id} > :nth-child(${n}):not(:is(h1,h2,h3,h4,h5,h6))`).join(",") + `{--zotero-outline-gutter:${(level-1)*1.5}rem; margin-inline-start: min(var(--zotero-outline-gutter), 65%) !important;}`).join("\n");
      if(hide.length)value+="\n@media screen {"+hide.map(n=>"."+id+" > :nth-child("+n+")").join(",")+"{display:none!important}}";
      if(value!==lastSheet){sheet.textContent=value;lastSheet=value;}
      const v=dom.getBoundingClientRect();
      let minY=Math.max(0,v.top), maxY=Math.min(win.innerHeight,v.bottom);
      for(let e=dom.parentElement;e&&e!==doc.body;e=e.parentElement){
        if(!/auto|scroll|clip|hidden/.test(win.getComputedStyle(e).overflowY))continue;
        const r=e.getBoundingClientRect();
        minY=Math.max(minY,r.top);maxY=Math.min(maxY,r.bottom);
      }
      const rtl=win.getComputedStyle(dom).direction==="rtl";
      const gap=.55*parseFloat(win.getComputedStyle(doc.documentElement).fontSize);
      const stack=[], pieces=[];
      let prior=null;
      const close=a=>{
        if(!prior || !a.child || a.depth===1)return; // H1 labels the whole note, not an outline branch.
        const top=Math.max(minY,a.start), bottom=Math.min(maxY,prior.bottom);
        if(bottom<=top+1 || a.x<=0 || a.x>=win.innerWidth)return;
        pieces.push(`M${a.x} ${top.toFixed(1)}V${bottom.toFixed(1)}`);
      };
      for(const el of rows){
        const depth=levelOf(el), r=el.getBoundingClientRect();
        if(r.height<=0)continue; // hidden comment, placeholder
        if(depth) while(stack.length&&stack.at(-1).depth>=depth)close(stack.pop());
        for(const a of stack)a.child=true;
        if(depth){
          if(branches.has(el)&&r.top>=minY-2&&r.top<maxY){
            place(el,r,rtl,gap);keep.add(el);
          }
          const left=rtl?r.right:r.left;
          stack.push({depth,start:r.bottom+2,x:Math.floor(left+(rtl?gap:-gap))+.5,child:false});
        }
        prior=r;
      }
      prune(keep);while(stack.length)close(stack.pop());
      ink.setAttribute("d",pieces.join(" "));
      dom.classList.add("zotero-continuous-guides");
    }catch(e){
      dom.classList.remove("zotero-continuous-guides"); ink.removeAttribute("d");
      if(lastSheet){sheet.textContent="";lastSheet="";}
      Zotero.logError(e);
    }
  };
  const schedule=()=>{if(!disposed&&timer===null)timer=setTimeout(draw,22);};
  draw();
  let mo=null,ro=null;
  try{
    mo=new win.MutationObserver(Components.utils.exportFunction(schedule,iframe));
    mo.observe(dom,Components.utils.cloneInto({childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["id"]},iframe));
  }catch(e){Zotero.logError(e);}
  try{
    ro=new win.ResizeObserver(Components.utils.exportFunction(schedule,iframe));
    ro.observe(dom);
  }catch(e){Zotero.logError(e);}
  doc.addEventListener("selectionchange",schedule);
  dom.addEventListener("input",schedule);
  doc.addEventListener("load",schedule,true);
  win.addEventListener("resize",schedule);
  win.addEventListener("scroll",schedule,true);
  return {schedule,release(){
    disposed=true;if(timer!==null)clearTimeout(timer);
    mo?.disconnect();ro?.disconnect();
    doc.removeEventListener("selectionchange",schedule);
    dom.removeEventListener("input",schedule);
    doc.removeEventListener("load",schedule,true);
    win.removeEventListener("resize",schedule);
    win.removeEventListener("scroll",schedule,true);
    prune();foldStyle.remove();svg.remove();sheet.remove();dom.classList.remove(id,"zotero-continuous-guides");
  }};
}

function outlineBlocks(doc) {
  const blocks = [];
  for (let j=0, at=0; j<doc.childCount; j++) {
    const node=doc.child(j);
    blocks.push({node,at,level:node.type.name==="heading"?logicalDepth(node.attrs.level,node.attrs.id):0});
    at+=node.nodeSize;
  }
  return blocks;
}

function branchEnd(blocks,i,level) {
  for (let j=i+1;j<blocks.length;j++)
    if (blocks[j].level && blocks[j].level<=level) return j;
  return blocks.length;
}

function planOutlineMove(blocks,source,target,placement) {
  const a=blocks[source]?.level, b=blocks[target]?.level;
  if (!(a>=2 && b>=1) || source===target ||
      !["before","after","child"].includes(placement) ||
      (b===1 && placement!=="child")) return false;
  const end=branchEnd(blocks,source,a);
  if(target>=source && target<end) return false;
  const level=placement==="child"?b+1:b, delta=level-a;
  if(level>MAX_DEPTH || blocks.slice(source,end).some(x=>x.level && x.level+delta>MAX_DEPTH)) return false;
  const destIndex=placement==="before"?target:branchEnd(blocks,target,b);
  if (destIndex>source && destIndex<end) return false;
  return {end,delta,destIndex};
}
function moveOutline(view,iframe,source,target,placement,caretOffset=null) {
  const {state}=view, doc=state.doc, blocks=outlineBlocks(doc);
  const plan=planOutlineMove(blocks,source,target,placement);
  if(!plan)return false;
  const {end,delta,destIndex}=plan;
  if (delta===0 && (destIndex===source || destIndex===end)) return true;
  const pos=i=>blocks[i]?.at??doc.content.size;
  let branch=doc.content.cut(pos(source),pos(end));
  if(delta) for(let i=source;i<end;i++){
    const {node,level}=blocks[i];
    if(!level)continue;
    const attrs=headingAttrs(node.attrs,level+delta,iframe);
    branch=branch.replaceChild(i-source,node.type.create(attrs,node.content,node.marks));
  }
  const tr=state.tr.delete(pos(source),pos(end));
  const dest=tr.mapping.map(pos(destIndex),1);
  tr.insert(dest,branch);
  tr.setSelection(caretOffset===null
    ? state.selection.constructor.near(tr.doc.resolve(dest+1),1)
    : state.selection.constructor.create(tr.doc,dest+1+caretOffset));
  view.dispatch(tr.scrollIntoView());
  return true;
}

// Swap whole sibling branches without changing their parent or heading depth.
function moveSibling(view, iframe, direction) {
  const {state}=view, sel=state.selection, p=sel.$from;
  if(!sel.empty || p.depth!==1 || p.parent.type.name!=="heading") return false;
  const blocks=outlineBlocks(state.doc), i=p.index(0), level=blocks[i]?.level;
  if(!(level>=2 && level<=MAX_DEPTH)) return false;
  let j;
  if(direction<0) {
    j=i-1;
    while(j>=0 && (!blocks[j].level || blocks[j].level>level)) j--;
  } else {
    j=branchEnd(blocks,i,level);
  }
  // A shallower heading is the parent's boundary, not a sibling.
  if(blocks[j]?.level!==level) return true;
  return moveOutline(view,iframe,i,j,direction<0?"before":"after",p.parentOffset);
}

function paragraphToHeading(view, iframe, p, blocks) {
  const {state}=view, doc=state.doc, index=p.index(0), par=p.parent;
  const ht=state.schema.nodes.heading;
  if (!par.textContent.trim() || !ht.validContent(par.content)) return false;
  // Chosen level makes a new child of the nearest heading. Do not let
  // existing child branches unexpectedly become children of the new node.
  let parent=index-1;
  while(parent>=0 && !blocks[parent].level) parent--;
  const parentLevel=parent>=0?blocks[parent].level:(index===0?0:1);
  if(parentLevel>=MAX_DEPTH) return false;
  const level=parentLevel+1;
  let dest=index+1;
  for(let j=index+1;j<blocks.length;j++){
    if (!blocks[j].level) continue;
    if(blocks[j].level>level) dest=branchEnd(blocks,parent,parentLevel);
    break;
  }
  const at=i=>blocks[i]?.at??doc.content.size;
  const node=ht.create(headingAttrs(par.attrs,level,iframe),par.content,par.marks);
  let tr=state.tr, from=at(index);
  if(dest===index+1) tr.replaceWith(from,at(index+1),node);
  else {
    tr.delete(from,at(index+1));
    from=tr.mapping.map(at(dest),1);
    tr.insert(from,node);
  }
  tr.setSelection(state.selection.constructor.create(tr.doc,from+1+p.parentOffset));
  view.dispatch(tr.scrollIntoView());
  return true;
}

function applyOutlineKey(view, key, iframe) {
  const { state } = view;
  const { doc, selection } = state;
  const p = selection.$from;
  if (!selection.empty || p.depth !== 1) return false;
  const blocks=outlineBlocks(doc);
  if (p.parent.type.name==="paragraph") return key==="Tab" && paragraphToHeading(view,iframe,p,blocks);
  if (p.parent.type.name!=="heading") return false;
  const i = p.index(0);
  const level = blocks[i]?.level;
  if (!(level >= 2 && level <= MAX_DEPTH)) return false; // document title is not a branch
  const boundary = (start, depth) => {
    for (let j = start + 1; j < blocks.length; j++) {
      if (blocks[j].level && blocks[j].level <= depth) return j;
    }
    return blocks.length;
  };
  const at = i => blocks[i]?.at ?? doc.content.size;
  const end = boundary(i, level);
  const tr = state.tr;
  let caret;
  if (key === "Enter") {
    // Split the heading's inline fragment at the caret, retaining marks and
    // inline atoms. Keep existing descendants attached to the original node.
    const suffix = p.parent.content.cut(p.parentOffset);
    const h = state.schema.nodes.heading.create(headingAttrs({},level,iframe), suffix);
    if (p.parentOffset < p.parent.content.size) tr.delete(p.pos,p.end());
    const dest = tr.mapping.map(at(end),1);
    tr.insert(dest,h);
    caret = dest + 1;
  } else {
    const indent = key === "Tab";
    let relative = i - 1;
    while (relative >= 0 && (!blocks[relative].level || blocks[relative].level > (indent ? level : level - 1))) relative--;
    if (relative < 0 || blocks[relative].level !== (indent ? level : level - 1)) return true;
    if (!indent && level === 2) return true; // preserve H1
    if (indent && blocks.slice(i, end).some(x => x.level >= MAX_DEPTH)) return true;
    // A +/- 1 offset applies to ALL headings in the branch. Other nodes are
    // kept as the same ProseMirror objects, preserving images, math and links.
    let branch = doc.content.cut(at(i), at(end));
    for (let j=i; j<end; j++) {
      const { node, level: n } = blocks[j];
      if (!n) continue;
      const attrs = headingAttrs(node.attrs,n+(indent?1:-1),iframe);
      branch = branch.replaceChild(j-i, node.type.create(attrs, node.content, node.marks));
    }
    if (indent) {
      tr.replaceWith(at(i), at(end), branch);
      caret = at(i) + 1 + p.parentOffset;
    } else {
      const parentEnd = boundary(relative, level - 1);
      tr.delete(at(i), at(end));
      const dest = tr.mapping.map(at(parentEnd), 1);
      tr.insert(dest, branch);
      caret = dest + 1 + p.parentOffset;
    }
  }
  tr.setSelection(selection.constructor.create(tr.doc, caret));
  view.dispatch(tr.scrollIntoView());
  return true;
}
function installDrag(instance,view,iframe) {
  const doc=view.dom.ownerDocument, win=iframe;
  const handle=doc.createElement("button");
  handle.textContent="⠿";
  handle.type="button";
  handle.title="拖动整个大纲分支";
  handle.draggable=true;
  handle.tabIndex=-1;
  handle.style.cssText="position:fixed;display:none;z-index:100000;cursor:grab;width:20px;height:25px;padding:0;border:0;border-radius:3px;background:rgba(127,127,127,.18);color:inherit;font-size:17px;line-height:1";
  doc.body.appendChild(handle);
  const indicator=doc.createElement("div");
  indicator.style.cssText="position:fixed;display:none;pointer-events:none;z-index:100001;background:AccentColor;color:AccentColorText;height:3px;border-radius:3px";
  doc.body.appendChild(indicator);
  let node=-1, drag=null;
  const heading=el=>{
    const h=el?.closest?.("h1,h2,h3,h4,h5,h6");
    if (!h || !h.parentElement?.isSameNode(view.dom)) return null;
    // Mapping via position rather than visual DOM index: widget decorations
    // can introduce intervening elements.
    try {
      const p=view.state.doc.resolve(view.posAtDOM(h,0));
      if(p.depth===1&&p.parent.type.name==="heading")return {h,index:p.index(0)};
    } catch (_) {}
    return null;
  };
  const hover=ev=>{
    if(ev.target?.isSameNode?.(handle)||drag||ev.target?.className?.endsWith?.("-toggle"))return;
    const t=enabled(instance._item,view)?heading(ev.target):null;
    if(!t||t.h.tagName==="H1"){handle.style.display="none";node=-1;return;}
    const r=t.h.getBoundingClientRect();
    node=t.index;
    handle.style.left=Math.max(0,r.left-21-Math.max(14,Math.min(20,1.21*parseFloat(doc.defaultView.getComputedStyle(doc.documentElement).fontSize))))+"px";
    handle.style.top=(r.top+Math.max(0,(r.height-25)/2))+"px";
    handle.style.display="block";
  };
  const startBranch=(ev,source)=>{
    drag={source,document:view.state.doc};
    ev.dataTransfer.effectAllowed="move";
    ev.dataTransfer.setData(MIME,"local-outline-branch");
    ev.stopImmediatePropagation();
  };
  const start=ev=>{
    if(node<0||!enabled(instance._item,view)){ev.preventDefault();return;}
    startBranch(ev,node);
  };
  const startSelectedHeading=ev=>{
    if(!enabled(instance._item,view))return;
    const s=view.state.selection, a=s.$from,b=s.$to, t=heading(ev.target);
    if(!t||!a.sameParent(b)||s.empty||a.depth!==1||a.parent.type.name!=="heading"||
       a.parent.attrs.level<2||a.index(0)!==t.index||a.parentOffset!==0||b.parentOffset!==a.parent.content.size)return;
    // Dragging all text in a heading means the branch; a partial selection
    // keeps Zotero's normal behavior.
    startBranch(ev,t.index);
  };
  const finish=()=>{drag=null;node=-1;handle.style.display="none";indicator.style.display="none";};
  const targetAt=ev=>{
    const direct=heading(ev.target);
    let t=direct, place;
    if(direct){
      const r=t.h.getBoundingClientRect(), ratio=(ev.clientY-r.top)/Math.max(1,r.height);
      place=ratio<.25?"before":ratio>.75?"after":"child";
      // The title is a root: it can only receive children.
      if(t.h.tagName==="H1")place="child";
    }else{
      const outer=view.dom.getBoundingClientRect();
      if(!view.dom.contains(ev.target) && (ev.clientX<outer.left-30||ev.clientX>outer.right+30||ev.clientY<outer.top-20||ev.clientY>outer.bottom+20))return null;
      const rows=Array.from(view.dom.children).map(heading).filter(Boolean);
      const next=rows.find(x=>x.h.getBoundingClientRect().top>ev.clientY);
      if(next){t=next;place=t.h.tagName==="H1"?"child":"before";}
      else if(rows.length){t=rows.at(-1);place=t.h.tagName==="H1"?"child":"after";}
    }
    if(!t)return null;
    const blocks=outlineBlocks(view.state.doc);
    const plan=planOutlineMove(blocks,drag.source,t.index,place);
    if(!plan)return null;
    return {...t,place,plan,blocks};
  };
  const over=ev=>{
    if(!drag)return;
    ev.preventDefault();ev.stopImmediatePropagation();
    const t=targetAt(ev);
    ev.dataTransfer.dropEffect=t?"move":"none";
    if(!t){indicator.style.display="none";return;}
    const r=t.h.getBoundingClientRect();
    const child=t.place==="child";
    // Show the actual branch boundary, not just the heading's bottom.
    let y=r.top;
    if(t.place!=="before"){
      const at=t.blocks[t.plan.destIndex]?.at;
      const next=at===undefined?null:view.nodeDOM(at);
      y=next?.getBoundingClientRect?.().top??view.dom.getBoundingClientRect().bottom;
    }
    indicator.style.left=(r.left+(child?18:0))+"px";
    indicator.style.top=y+"px";
    indicator.style.width=Math.max(28,r.width-(child?18:0))+"px";
    indicator.style.display="block";
    indicator.style.height="3px";
  };
  const drop=ev=>{
    if(!drag)return;
    ev.preventDefault();ev.stopImmediatePropagation();
    const a=drag,t=targetAt(ev);finish();
    if(!t||!a.document.eq(view.state.doc)||!enabled(instance._item,view))return;
    try{if(moveOutline(view,iframe,a.source,t.index,t.place))queueOutlineSave(instance);}catch(e){Zotero.logError(e);}
  };
  const hide=()=>{if(!drag)handle.style.display="none";};
  const listeners=[[doc,"mousemove",hover],[handle,"dragstart",start],
    [view.dom,"dragstart",startSelectedHeading],[doc,"dragover",over],
    [doc,"drop",drop],[doc,"dragend",finish],[win,"blur",hide],[win,"scroll",hide]];
  for(const [target,name,fn] of listeners)target.addEventListener(name,fn,true,true);
  return ()=>{
    for(const [target,name,fn] of listeners)target.removeEventListener(name,fn,true);
    indicator.remove();handle.remove();
  };
}

function hookBetterNotes() {
  const api=Zotero.BetterNotes?.api?.editor;
  if(!api||typeof api.moveHeading!=="function"||bnHook?.api===api)return;
  const previous=api.moveHeading;
  const fn=function(editor,source,target,placement){
    const local=targets.get(editor);
    if(!local||!enabled(editor._item,local.view))return previous.call(this,editor,source,target,placement);
    const s=source?.model,t=target?.model;
    if(!s||!t||s.link||t.link||s.level>MAX_DEPTH||t.level>MAX_DEPTH)return previous.call(this,editor,source,target,placement);
    const blocks=outlineBlocks(local.view.state.doc);
    const norm=x=>String(x??"").trim().replace(/\s+/g," ");
    const same=(row,m)=>row?.level===m.level&&norm(row.node.textContent)===norm(m.name);
    // Better Notes uses HTML line indices, which can differ from editor block
    // positions (e.g. multiline annotations, tables and formula blocks).
    const headings=blocks.map((row,index)=>({row,index})).filter(x=>x.row.level);
    const root=source.getPath?.()[0];
    const models=root?.all?.(x=>x.model.level>=1&&!x.model.link)||[];
    const ordered=models.length===headings.length && models.every((x,i)=>same(headings[i].row,x.model));
    const resolve=(model,treeNode)=>{
      if(ordered){
        const n=models.findIndex(x=>x===treeNode||x.model.id===model.id);
        if(n>=0)return headings[n].index;
      }
      const matches=headings.filter(x=>same(x.row,model));
      return matches.length===1?matches[0].index:-1;
    };
    const from=resolve(s,source),to=resolve(t,target);
    if(from<0||to<0)return;
    try{const result=moveOutline(local.view,local.iframe,from,to,placement);if(result)queueOutlineSave(editor);return result;}
    catch(e){Zotero.logError(e);}
  };
  try{api.moveHeading=fn;if(api.moveHeading===fn)bnHook={api,fn,previous};}
  catch(e){Zotero.logError(e);}
}

const ANNOTATION_MARK = "#zotero-outline-annotation";
const COMMENT_MARK = "#zotero-outline-comment";
function outlineMarker(node, mark) {
  const child=node?.firstChild?.firstChild;
  return node?.type.name==="blockquote" && child?.marks.some(m=>m.type.name==="link" && m.attrs.href===mark);
}
function markerText(schema,iframe,kind) {
  const mark=schema.marks.link.create(Components.utils.cloneInto({href:kind},iframe));
  const marks=new iframe.wrappedJSObject.Array();
  marks.push(mark);
  return schema.text(kind===ANNOTATION_MARK ? "注：" : "评论：",marks);
}
function anchorAt(pos) {
  const d=pos.depth;
  if (!d || !pos.parent.textContent.trim()) return null;
  const t=pos.parent.type.name;
  if (!(d===1 && t==="heading") &&
      !(t==="paragraph" && d>1 && pos.node(d-1).type.name==="listItem" && pos.index(d-1)===0)) return null;
  return {at:pos.before(d),end:pos.after(d),node:pos.parent};
}
function markerAfter(doc,anchor,kind) {
  let end=anchor.end;
  let next=doc.resolve(end).nodeAfter;
  if(kind===COMMENT_MARK && outlineMarker(next,ANNOTATION_MARK)){
    end+=next.nodeSize; next=doc.resolve(end).nodeAfter;
  }
  return {end,node:outlineMarker(next,kind)?next:null};
}
function gotoNodeAnnotation(view,key,iframe) {
  const {state}=view, p=state.selection.$from, {schema,doc}=state;
  if (!state.selection.empty) return false;
  if (key==="Escape") {
    for(let d=p.depth;d>=1;d--) {
      if (!outlineMarker(p.node(d),ANNOTATION_MARK)) continue;
      const prior=p.before(d), node=doc.resolve(prior).nodeBefore;
      if(!node?.isTextblock) return false;
      view.dispatch(state.tr.setSelection(state.selection.constructor.create(doc,prior-1)).scrollIntoView());
      return true;
    }
    return false;
  }
  const a=anchorAt(p);
  if(!a) return false;
  const {end,node}=markerAfter(doc,a,ANNOTATION_MARK);
  const tr=state.tr;
  if (!node) {
    const paragraph=schema.nodes.paragraph.create(null,markerText(schema,iframe,ANNOTATION_MARK));
    tr.insert(end,schema.nodes.blockquote.create(null,paragraph));
  }
  const here=node?end+1+node.content.size-1:end+2+"注：".length;
  tr.setSelection(state.selection.constructor.create(tr.doc,here));
  view.dispatch(tr.scrollIntoView());
  return true;
}
function installNodeComments(instance,view,iframe) {
  const doc=view.dom.ownerDocument, win=doc.defaultView;
  let panel=null, anchor=null, hovered=null;
  const selector="h1,h2,h3,h4,h5,h6,li > p:first-child";
  const trigger=doc.createElement("button");
  trigger.type="button";trigger.tabIndex=-1;trigger.hidden=true;
  trigger.className="zotero-outline-comment-hover";
  trigger.title="评论";trigger.setAttribute("aria-label","评论此节点");
  const svg=doc.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  const path=doc.createElementNS(svg.namespaceURI,"path");
  path.setAttribute("d","M3 4.5h18v12H14l-3.5 3.5v-3.5H3z M7 9.5h10");
  path.setAttribute("fill","none");path.setAttribute("stroke","currentColor");
  path.setAttribute("stroke-width","1.8");path.setAttribute("stroke-linejoin","round");
  svg.appendChild(path);trigger.appendChild(svg);doc.body.appendChild(trigger);
  const close=()=>{panel?.remove(); panel=null; anchor=null;};
  const nodeAtElement = el => {
    if(!el?.isConnected || !view.dom.contains(el)) return null;
    try {return anchorAt(view.state.doc.resolve(view.posAtDOM(el,0)));} catch (_) {return null;}
  };
  const hideTrigger=()=>{hovered=null;trigger.hidden=true;};
  const positionTrigger=()=>{
    if(!hovered?.isConnected || !view.dom.contains(hovered) || !view.dom.isContentEditable){
      hideTrigger();return;
    }
    const r=hovered.getBoundingClientRect();
    if(r.bottom<=0 || r.top>=win.innerHeight){hideTrigger();return;}
    trigger.style.left=Math.max(4,Math.min(r.right+7,win.innerWidth-31))+"px";
    trigger.style.top=Math.max(4,Math.min(r.top+1,win.innerHeight-30))+"px";
    trigger.hidden=false;
  };
  const move=ev=>{
    if(ev.buttons || win.getSelection()?.type==="Range") {hideTrigger();return;}
    if(trigger.contains(ev.target))return;
    const next=ev.target.closest?.(selector);
    if(next && next!==hovered && nodeAtElement(next) && view.dom.isContentEditable && enabled(instance._item,view)){
      hovered=next;positionTrigger();return;
    }
    if(!hovered || next===hovered)return;
    const r=hovered.getBoundingClientRect(), b=trigger.getBoundingClientRect();
    if(ev.clientX<r.left || ev.clientX>Math.max(r.right,b.right)+4 ||
       ev.clientY<r.top-4 || ev.clientY>Math.max(r.bottom,b.bottom)+4) hideTrigger();
  };
  const position = () => {
    positionTrigger();
    if (!panel || !anchor?.isConnected) {if(panel)close();return;}
    const r=anchor.getBoundingClientRect();
    const w=panel.offsetWidth,h=panel.offsetHeight;
    const left=r.right+w+12<=win.innerWidth ? r.right+10 :
      Math.max(6,Math.min(r.left+18,win.innerWidth-w-7));
    const top=r.right+w+12<=win.innerWidth ? r.top :
      (r.bottom+h+8<=win.innerHeight ? r.bottom+6 : r.top-h-6);
    panel.style.left=left+"px";
    panel.style.top=Math.max(4,Math.min(top,win.innerHeight-h-4))+"px";
  };
  const open=(el,edit)=>{
    const a=nodeAtElement(el);
    if(!a||!enabled(instance._item,view))return false;
    const present=markerAfter(view.state.doc,a,COMMENT_MARK).node;
    if(!edit&&!present)return false;
    if(panel){
      const current=panel.querySelector("textarea");
      if(anchor===el && (!edit||current.value!==current.defaultValue)){
        if(edit)current.focus();
        return true;
      }
      if(current.value!==current.defaultValue){current.focus();return true;}
    }
    close();anchor=el;
    panel=doc.createElement("div");
    panel.className="zotero-outline-comment-popup";
    panel.setAttribute("role","dialog");
    panel.setAttribute("aria-label","节点评论");
    const header=doc.createElement("strong");
    header.textContent="节点评论";
    const small=doc.createElement("div");
    small.className="heading-preview";
    small.textContent=a.node.textContent;
    const input=doc.createElement("textarea");
    input.setAttribute("aria-label","评论内容"); input.placeholder="写评论…";
    const current=[];
    if(present)for(let j=1;j<present.childCount;j++)current.push(present.child(j).textContent);
    input.defaultValue=current.join("\n");input.value=input.defaultValue;
    const bar=doc.createElement("div");
    const save=doc.createElement("button"), cancel=doc.createElement("button");
    save.type=cancel.type="button";save.textContent="保存";cancel.textContent="关闭";
    bar.append(save,cancel);panel.append(header,small,input,bar);doc.body.appendChild(panel);position();
    const store=()=>{
      const located=nodeAtElement(anchor), entry=input.value.trim();
      if(!located||!enabled(instance._item,view)) {close();return;}
      // Never silently delete a previously saved comment.
      if(!entry){input.setCustomValidity("请输入评论内容。");input.reportValidity();return;}
      const {state}=view, {schema}=state, target=markerAfter(state.doc,located,COMMENT_MARK);
      if (Boolean(present)!==Boolean(target.node) || (present && !present.eq(target.node))) {
        input.setCustomValidity("这条评论已在别处更新，请保留你的草稿并重新打开。");input.reportValidity();return;
      }
      const blocks=new iframe.wrappedJSObject.Array();
      blocks.push(schema.nodes.paragraph.create(null,markerText(schema,iframe,COMMENT_MARK)));
      for(const line of entry.split(/\r?\n/))blocks.push(schema.nodes.paragraph.create(null,line?schema.text(line):null));
      const note=schema.nodes.blockquote.create(null,blocks);
      const tr=state.tr;
      try {
        if(target.node)tr.replaceWith(target.end,target.end+target.node.nodeSize,note);
        else tr.insert(target.end,note);
        view.dispatch(tr);queueOutlineSave(instance);
        close();
      } catch(e){Zotero.logError(e);input.setCustomValidity("保存失败，评论仍保留在输入框。");input.reportValidity();}
    };
    input.addEventListener("input",()=>input.setCustomValidity(""));
    save.addEventListener("click",store);cancel.addEventListener("click",close);
    panel.addEventListener("keydown",ev=>{
      const send=ev.key==="Enter" && (ev.metaKey||ev.ctrlKey);
      if(ev.isComposing || (ev.key!=="Escape"&&!send))return;
      ev.preventDefault();ev.stopPropagation();
      if(send)store();else close();
    });
    if(edit)input.focus();
    return true;
  };
  const openAtCursor=()=>{
    const a=anchorAt(view.state.selection.$from);
    if(!a||!view.state.selection.empty)return false;
    return open(view.nodeDOM(a.at),true);
  };
  const click=ev=>{
    if(!enabled(instance._item,view)||!view.state.selection.empty||ev.target.closest?.("a,button"))return;
    const el=ev.target.closest?.("h1,h2,h3,h4,h5,h6,li > p:first-child");
    if(el)open(el,false);
  };
  const outside=ev=>{if(panel&&!panel.contains(ev.target)&&!anchor?.contains(ev.target)){
    // A typed draft is not dismissed by clicking elsewhere in the editor.
    const input=panel.querySelector("textarea");
    if(input.value===input.defaultValue)close();
  }};
  trigger.addEventListener("mousedown",ev=>ev.preventDefault());
  trigger.addEventListener("click",ev=>{
    ev.preventDefault();ev.stopPropagation();
    const target=hovered;
    hideTrigger();
    if(target)open(target,true);
  });
  view.dom.addEventListener("click",click);
  doc.addEventListener("pointermove",move,true);
  doc.documentElement.addEventListener("pointerleave",hideTrigger);
  doc.addEventListener("pointerdown",outside,true);
  win.addEventListener("resize",position);
  win.addEventListener("scroll",position,true);
  return {openAtCursor,release(){
    close();
    view.dom.removeEventListener("click",click);
    doc.removeEventListener("pointermove",move,true);
    doc.documentElement.removeEventListener("pointerleave",hideTrigger);
    trigger.remove();
    doc.removeEventListener("pointerdown",outside,true);
    win.removeEventListener("resize",position);
    win.removeEventListener("scroll",position,true);
  }};
}

function browserKey(instance, view, event) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
      event.ctrlKey || event.altKey) return false;
  if (!view?.dom.isContentEditable || view.composing || !enabled(instance._item, view)) return false;
  if (event.metaKey) {
    if(event.shiftKey && ["ArrowUp","ArrowDown"].includes(event.key)) {
      try {
        const handled=moveSibling(view,instance._iframeWindow,event.key==="ArrowUp"?-1:1);
        if(handled) queueOutlineSave(instance);
        return handled;
      } catch(e) { Zotero.logError(e); return false; }
    }
    if (!(event.shiftKey && event.key.toLowerCase()==="m")) return false;
    return targets.get(instance)?.comments?.openAtCursor() || false;
  }
  if (!["Tab","Enter","Escape"].includes(event.key)) return false;
  targets.get(instance)?.indent?.refresh();
  const key = event.shiftKey && event.key!=="Escape" ? "Shift+"+event.key : event.key;
  try {
    const handled=key==="Shift+Enter" || key==="Escape"
      ? gotoNodeAnnotation(view,key,instance._iframeWindow)
      : applyOutlineKey(view,key,instance._iframeWindow);
    if (handled) queueOutlineSave(instance);
    return handled;
  }
  catch (e) { Zotero.logError(e); return false; }
}
const saveTimers=new Map();
function queueOutlineSave(instance) {
  targets.get(instance)?.guide?.schedule();
  if(saveTimers.has(instance)) clearTimeout(saveTimers.get(instance));
  saveTimers.set(instance,setTimeout(()=>{
    saveTimers.delete(instance);
    if(running && Zotero.Notes._editorInstances.includes(instance)) {
      try{instance.saveSync();}catch(e){Zotero.logError(e);}
    }
  },160));
}
async function bind(instance) {
  const iframe = instance?._iframeWindow;
  if (!iframe) return;
  await instance._initPromise;
  if (!running || !Zotero.Notes._editorInstances.includes(instance) || targets.has(instance)) return;
  const view = iframe.wrappedJSObject?._currentEditorInstance?._editorCore?.view;
  if (!view) return;
  const previous = view.props.handleKeyDown;
  const handler = (_view, event) => browserKey(instance, view, event) || (previous?.(view,event) ?? false);
  const props = Components.utils.cloneInto({handleKeyDown:handler},iframe,{cloneFunctions:true});
  view.setProps(props);
  const target={view,fn:view.props.handleKeyDown,previous,iframe};
  targets.set(instance,target);
  target.indent=installVisualIndent(instance,view);
  try{target.guide=installContinuousGuides(instance,view,iframe);}catch(e){Zotero.logError(e);}
  target.comments=installNodeComments(instance,view,iframe);
  target.releaseDrag=installDrag(instance,view,iframe);
  hookBetterNotes();
}
function unbind(instance) {
  if(saveTimers.has(instance)){clearTimeout(saveTimers.get(instance));saveTimers.delete(instance);}
  const t = targets.get(instance);
  targets.delete(instance);
  if (!t) return;
  try {t.comments?.release();} catch (_) {}
  try {t.guide?.release();} catch (_) {}
  try {t.indent?.release();} catch (_) {}
  try {t.releaseDrag?.();} catch (_) {}
  try {
    if (t.view.props.handleKeyDown === t.fn) {
      const props = Components.utils.cloneInto({handleKeyDown:undefined},t.iframe);
      props.wrappedJSObject ? (props.wrappedJSObject.handleKeyDown=t.previous) : (props.handleKeyDown=t.previous);
      t.view.setProps(props);
    }
  } catch (_) {}
}
async function startup() {
  running = true;
  await Zotero.uiReadyPromise;
  if (!running) return;
  const notes = Zotero.Notes;
  oldRegister = notes.registerEditorInstance;
  oldUnregister = notes.unregisterEditorInstance;
  register = function(instance, ...args) {
    const result = oldRegister.call(this, instance, ...args);
    // Zotero registers during init, just before it assigns _iframeWindow.
    Promise.resolve().then(() => {
      if (running && notes._editorInstances.includes(instance)) return bind(instance);
    }).catch(Zotero.logError);
    return result;
  };
  unregister = function(instance, ...args) {
    unbind(instance);
    return oldUnregister.call(this, instance, ...args);
  };
  notes.registerEditorInstance = register;
  notes.unregisterEditorInstance = unregister;
  for (const instance of notes._editorInstances) bind(instance).catch(Zotero.logError);
}
function shutdown() {
  running = false;
  const notes = Zotero.Notes;
  if (notes?.registerEditorInstance === register && oldRegister) notes.registerEditorInstance = oldRegister;
  if (notes?.unregisterEditorInstance === unregister && oldUnregister) notes.unregisterEditorInstance = oldUnregister;
  for (const instance of targets.keys()) unbind(instance);
  if(bnHook?.api.moveHeading===bnHook?.fn && bnHook)bnHook.api.moveHeading=bnHook.previous;
  bnHook=undefined;
}
function install() {}
function uninstall() {}
