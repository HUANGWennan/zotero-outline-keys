/* Zotero 10; this add-on does not change the note format or call a network service. */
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

function enabled(item) {
  return Boolean(item && !item.deleted && item.isNote?.());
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
    ${any}:not(.zotero-continuous-guides):not(.zotero-notes-no-guides) > :is(h2,h3,h4,h5,h6)::after {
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
    ${any} ${comm} {
      background:color-mix(in srgb,#ffca28 10%,transparent);
      border-inline-start:2px solid #ba8c16; padding:.28rem .7rem;
      margin-block:.25rem .65rem; font-size:.92em; font-style:normal;
    }
    ${any} ${comm}.outline-comment-resolved, ${any} ${comm} > p.outline-comment-history-hidden {display:none !important;}
    ${any} ${comm} > p {margin-block:.18rem; white-space:pre-wrap;}
    ${any} ${comm} > p:first-child:has(> a[href="${COMMENT_MARK}"]) {display:none !important;}
    ${any} ${comm} a[href="${REPLY_MARK}"] {color:inherit; text-decoration:none; pointer-events:none; opacity:.72;}
    ${any} ${node}.outline-comment-active-anchor {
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
    .zotero-outline-comment-popup .outline-comment-thread { white-space:pre-wrap; overflow:auto; max-height:min(28vh,14rem); overflow-wrap:anywhere; margin-block:.35rem; }
    .zotero-outline-comment-popup textarea[hidden], .zotero-outline-comment-popup button[hidden], .zotero-outline-comment-popup .outline-comment-thread[hidden] {display:none !important;}
    .zotero-outline-comment-popup textarea {
      box-sizing:border-box; width:100%; min-height:78px; resize:vertical; background:Field; color:FieldText;
      padding:6px; border:1px solid color-mix(in srgb,CanvasText 30%,Canvas); border-radius:4px; font:inherit;
    }
    .zotero-outline-comment-popup .outline-comment-header,
    .zotero-outline-comment-popup .outline-comment-actions { display:flex; align-items:center; gap:8px; }
    .zotero-outline-comment-popup .outline-comment-header { justify-content:space-between; min-block-size:28px; }
    .zotero-outline-comment-popup .outline-comment-actions { flex-wrap:nowrap; justify-content:flex-end; margin-block-start:7px; }
    .zotero-outline-comment-popup button {
      appearance:none; border:1px solid color-mix(in srgb,CanvasText 29%,Canvas);
      background:color-mix(in srgb,CanvasText 7%,Canvas); color:CanvasText;
      border-radius:5px; padding:4px 8px; font:inherit; line-height:1.25; cursor:pointer; white-space:nowrap;
    }
    .zotero-outline-comment-popup button:hover { background:color-mix(in srgb,CanvasText 14%,Canvas); }
    .zotero-outline-comment-popup button:focus-visible {outline:2px solid AccentColor; outline-offset:2px;}
    .zotero-outline-comment-popup .outline-comment-primary { background:AccentColor; color:AccentColorText; border-color:AccentColor; }
    .zotero-outline-comment-popup .outline-comment-primary:hover { filter:brightness(.90); background:AccentColor; }
    .zotero-outline-comment-popup .outline-comment-resolve {
      display:grid; place-items:center; inline-size:28px; block-size:28px; padding:3px;
      color:color-mix(in srgb,CanvasText 52%,Canvas); border-color:transparent; background:transparent;
    }
    .zotero-outline-comment-popup .outline-comment-resolve[aria-pressed="true"] {
      color:light-dark(#167640,#69d393); background:color-mix(in srgb,currentColor 12%,transparent);
    }
    .zotero-outline-comment-popup .outline-comment-resolve svg { inline-size:19px; block-size:19px; pointer-events:none; }
    .zotero-outline-comment-popup .outline-comment-thread button { margin-inline-start:7px; }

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
  // Keep the overlay outside ProseMirror but inside its scrolling content.
  const host=dom.parentElement, layer=doc.createElement("div");
  const anchor=win.getComputedStyle(host).position==="static";
  if(anchor)host.classList.add(id+"-anchor");
  layer.style.cssText="position:absolute;top:0;left:0;width:100%;height:0;pointer-events:none;overflow:clip;overflow-anchor:none;z-index:2";
  host.appendChild(layer);
  svg.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;color:CanvasText";
  ink.setAttribute("fill","none");ink.setAttribute("stroke","currentColor");
  ink.setAttribute("stroke-opacity",".20");ink.setAttribute("stroke-width","1");
  svg.appendChild(ink);layer.appendChild(svg);doc.head.appendChild(sheet);
  dom.classList.add(id);
  let timer=null, disposed=false, lastSheet="";
  const levelOf=e=>/^H[1-6]$/.test(e.tagName)?logicalDepth(Number(e.tagName[1]),e.id):0;
  const folded=new WeakSet(), buttons=new Map();
  const foldStyle=doc.createElement("style");
  foldStyle.textContent=`
    .${id}-anchor {position:relative;}
    .${id}-toggle {position:absolute;pointer-events:auto;z-index:99999;display:grid;place-items:center;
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
      layer.appendChild(b);buttons.set(el,b);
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
      const origin=layer.getBoundingClientRect();
      const minY=0, maxY=Math.max(0,v.bottom-origin.top);
      layer.style.height=maxY+"px";
      const rtl=win.getComputedStyle(dom).direction==="rtl";
      const gap=.55*parseFloat(win.getComputedStyle(doc.documentElement).fontSize);
      const stack=[], pieces=[];
      let prior=null;
      const close=a=>{
        if(!prior || !a.child || a.depth===1)return; // H1 labels the whole note, not an outline branch.
        const top=Math.max(minY,a.start), bottom=Math.min(maxY,prior.bottom);
        if(bottom<=top+1 || a.x<=0 || a.x>=origin.width)return;
        pieces.push(`M${a.x} ${top.toFixed(1)}V${bottom.toFixed(1)}`);
      };
      for(const el of rows){
        const depth=levelOf(el), box=el.getBoundingClientRect();
        const r={top:box.top-origin.top,bottom:box.bottom-origin.top,
          left:box.left-origin.left,right:box.right-origin.left,height:box.height};
        if(r.height<=0)continue; // hidden comment, placeholder
        if(depth) while(stack.length&&stack.at(-1).depth>=depth)close(stack.pop());
        for(const a of stack)a.child=true;
        if(depth){
          if(branches.has(el)){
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

  return {schedule,release(){
    disposed=true;if(timer!==null)clearTimeout(timer);
    mo?.disconnect();ro?.disconnect();
    doc.removeEventListener("selectionchange",schedule);
    dom.removeEventListener("input",schedule);
    doc.removeEventListener("load",schedule,true);
    win.removeEventListener("resize",schedule);
    if(anchor)host.classList.remove(id+"-anchor");
    prune();foldStyle.remove();layer.remove();sheet.remove();dom.classList.remove(id,"zotero-continuous-guides");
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
    if(!local||!local.outline||!enabled(editor._item,local.view))return previous.call(this,editor,source,target,placement);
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
const RESOLVED_MARK = "#zotero-outline-comment-resolved";
const REPLY_MARK = "#zotero-outline-comment-reply";
const HISTORY_STATE = /^【飞书历史评论 · (已解决|原文已删除)】$/;
function manuallyResolved(node) {
  let found=false;
  node?.firstChild?.forEach(c=>{if(c.marks.some(m=>m.type.name==="link"&&m.attrs.href===RESOLVED_MARK))found=true;});
  return found;
}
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
function installNodeComments(instance,view,iframe,interactive=true) {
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
  const dirty=()=>{
    const field=panel?.querySelector("textarea");
    return !!field && field.value!==field.defaultValue;
  };
  const embedder=iframe.browsingContext?.embedderElement || iframe.frameElement;
  const outerDoc=embedder?.ownerDocument;
  // The embedding document can see a retargeted pointer event for the
  // editor browser. Only the editor document knows the actual hit target.
  const pointerWithin=(ev,element)=>{
    if(!element)return false;
    if(ev.composedPath?.().includes(element) || element.contains(ev.target))return true;
    if(!ev.isTrusted || element.hidden)return false;
    const r=element.getBoundingClientRect();
    return r.width>0 && r.height>0 && ev.clientX>=r.left && ev.clientX<r.right &&
      ev.clientY>=r.top && ev.clientY<r.bottom;
  };
  const outsideEditor=ev=>{
    if(!panel || dirty() || pointerWithin(ev,embedder))return;
    close();
  };
  const nodeAtElement = el => {
    if(!el?.isConnected || !view.dom.contains(el)) return null;
    try {return anchorAt(view.state.doc.resolve(view.posAtDOM(el,0)));} catch (_) {return null;}
  };
  const markerSelector=`blockquote:has(> p:first-child > a[href="${COMMENT_MARK}"])`;
  const refreshComments=()=>{
    // These are presentation-only attributes; keep the editor from reparsing
    // them as changes to the user’s note.
    const domObserver=view.domObserver;
    domObserver?.flush();
    domObserver?.stop();
    try {
    const anchors=new Set();
    for(const block of view.dom.querySelectorAll(markerSelector)){
      const children=Array.from(block.children);
      const header=children.shift();
      let historical=false, active=0;
      for (const line of children){
        const mode=HISTORY_STATE.exec(line.textContent.trim());
        if(mode)historical=mode[1]==="已解决";
        else if(line.querySelector(`a[href="${REPLY_MARK}"]`))historical=false;
        line.classList.toggle("outline-comment-history-hidden",historical);
        if(!historical&&line.textContent.trim())active++;
      }
      const resolved=!!header?.querySelector(`a[href="${RESOLVED_MARK}"]`)||(!active&&children.length>0);
      block.classList.toggle("outline-comment-resolved",resolved);
      if(!resolved){
        let candidate=block.previousElementSibling;
        if(candidate?.matches(`blockquote:has(> p > a[href="${ANNOTATION_MARK}"])`))candidate=candidate.previousElementSibling;
        if(candidate?.matches(selector))anchors.add(candidate);
      }
    }
    for(const old of view.dom.querySelectorAll(".outline-comment-active-anchor")){
      if(!anchors.has(old))old.classList.remove("outline-comment-active-anchor");
    }
    for(const candidate of anchors)candidate.classList.add("outline-comment-active-anchor");
    } finally {domObserver?.start();}
  };
  let raf=0;
  const watcher=new win.MutationObserver(()=>{if(!raf)raf=win.requestAnimationFrame(()=>{raf=0;refreshComments();});});
  watcher.observe(view.dom,Components.utils.cloneInto({childList:true,subtree:true,characterData:true},iframe));
  refreshComments();
  if(!interactive){
    trigger.remove();
    return {release(){
      watcher.disconnect();if(raf)win.cancelAnimationFrame(raf);
      view.domObserver?.stop();
      try{for(const el of view.dom.querySelectorAll(".outline-comment-active-anchor"))el.classList.remove("outline-comment-active-anchor");}
      finally{view.domObserver?.start();}
    }};
  }
  const changeResolved=(located,value)=>{
    if(!located||!view.dom.isContentEditable||!enabled(instance._item,view))return false;
    const {state}=view,{schema}=state,target=markerAfter(state.doc,located,COMMENT_MARK);
    if(!target.node)return false;
    const blocks=new iframe.wrappedJSObject.Array();
    const span=new iframe.wrappedJSObject.Array();
    span.push(markerText(schema,iframe,COMMENT_MARK));
    if(value){
      const link=schema.marks.link.create(Components.utils.cloneInto({href:RESOLVED_MARK},iframe));
      const marks=new iframe.wrappedJSObject.Array(); marks.push(link);
      span.push(schema.text("已解决",marks));
    }
    blocks.push(schema.nodes.paragraph.create(null,span));
    for(let j=1;j<target.node.childCount;j++)blocks.push(target.node.child(j));
    try{
      const replacement=schema.nodes.blockquote.create(null,blocks);
      const tr=state.tr;
      const head=target.node.firstChild;
      tr.replaceWith(target.end+1,target.end+1+head.nodeSize,replacement.firstChild);
      view.dispatch(tr);
      queueOutlineSave(instance); refreshComments();
      return true;
    }catch(e){Zotero.logError(e);return false;}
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
    if (!panel || !anchor?.isConnected) {if(panel&&!dirty())close();return;}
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
    const wasResolved=manuallyResolved(present);
    panel=doc.createElement("div");
    panel.className="zotero-outline-comment-popup";
    panel.setAttribute("role","dialog");
    panel.setAttribute("aria-label","节点评论");
    const header=doc.createElement("div");
    header.className="outline-comment-header";
    const title=doc.createElement("strong");
    title.textContent="节点评论";
    const small=doc.createElement("div");
    small.className="heading-preview";
    small.textContent=a.node.textContent;
    const input=doc.createElement("textarea");
    input.setAttribute("aria-label",present?"跟评内容":"评论内容");
    input.placeholder=present?"写跟评…":"写评论…";
    input.hidden=wasResolved;
    const remove=(first,last,whole)=>{
      if(input.value!==input.defaultValue){input.setCustomValidity("请先保存或撤销草稿。");input.reportValidity();return;}
      const located=nodeAtElement(anchor), {state}=view;
      if(!located||!view.dom.isContentEditable||!enabled(instance._item,view))return;
      const target=markerAfter(state.doc,located,COMMENT_MARK);
      if(!target.node||!present?.eq(target.node)){close();return;}
      if(!win.confirm(whole?"删除此评论以及全部跟评？":"删除这条跟评？")||state!==view.state)return;
      let start=target.end, end=start+target.node.nodeSize;
      if(!whole){
        start++;end=start;
        for(let j=0;j<last;j++){const sz=target.node.child(j).nodeSize; if(j<first)start+=sz;end+=sz;}
      }
      view.dispatch(state.tr.delete(start,end));queueOutlineSave(instance);refreshComments();
      const previous=anchor;
      close();
      if(!whole)open(previous,false);
    };
    const thread=doc.createElement("div");
    thread.className="outline-comment-thread";
    thread.hidden=!present || wasResolved;
    const groups=[];
    if(present){
      let group={start:1,lines:[],reply:false};
      for(let j=1;j<present.childCount;j++){
        const row=present.child(j), line=row.textContent;
        const reply=row.firstChild?.marks.some(m=>m.type.name==="link"&&m.attrs.href===REPLY_MARK);
        if(reply||HISTORY_STATE.test(line)){
          if(group.lines.length)groups.push({...group,end:j});
          group={start:j,lines:[],reply};
        }
        group.lines.push(line);
      }
      if(group.lines.length)groups.push({...group,end:present.childCount});
    }
    for(const group of groups){
      const section=doc.createElement("div");
      section.textContent=group.lines.join("\n");
      if(group.reply){
        const del=doc.createElement("button");del.type="button";del.textContent="删除跟评";
        del.addEventListener("click",()=>remove(group.start,group.end,false));section.appendChild(del);
      }
      thread.appendChild(section);
    }
    const bar=doc.createElement("div");
    bar.className="outline-comment-actions";
    const save=doc.createElement("button"), resolve=doc.createElement("button");
    resolve.type="button";resolve.hidden=!present;resolve.className="outline-comment-resolve";
    resolve.setAttribute("aria-pressed",String(wasResolved));
    resolve.title=wasResolved?"已解决，点击重新打开":"标记为已解决";
    resolve.setAttribute("aria-label",wasResolved?"重新打开":"已解决");
    const check=doc.createElementNS(svg.namespaceURI,"svg");
    check.setAttribute("viewBox","0 0 24 24");check.setAttribute("aria-hidden","true");
    const shape=doc.createElementNS(svg.namespaceURI,"path");
    shape.setAttribute("d","M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M8 12l2.6 2.7L16 9");
    shape.setAttribute("fill","none");shape.setAttribute("stroke","currentColor");
    shape.setAttribute("stroke-width","1.8");shape.setAttribute("stroke-linecap","round");
    shape.setAttribute("stroke-linejoin","round");check.appendChild(shape);resolve.appendChild(check);
    resolve.addEventListener("click",()=>{
      if(input.value!==input.defaultValue){input.setCustomValidity("请先保存或撤销草稿。");input.reportValidity();return;}
      const node=anchor;
      const located=nodeAtElement(node);
      const current=located && markerAfter(view.state.doc,located,COMMENT_MARK).node;
      if(!current || !present?.eq(current))return;
      if(changeResolved(located,!wasResolved)){
        close();
        if(open(node,false))panel.querySelector(".outline-comment-resolve")?.focus();
      }
    });
    save.type="button";save.className="outline-comment-primary";
    save.textContent=present?"发表跟评":"保存";save.hidden=wasResolved;
    const del=doc.createElement("button");
    del.type="button";del.hidden=!present;del.textContent="删除评论";
    del.addEventListener("click",()=>remove(0,0,true));
    header.append(title,resolve);bar.append(save,del);
    panel.append(header,small,thread,input,bar);doc.body.appendChild(panel);position();
    const store=()=>{
      const located=nodeAtElement(anchor), entry=input.value.trim();
      if(!located||!enabled(instance._item,view)) {input.setCustomValidity("暂时无法定位评论，请保留草稿。");input.reportValidity();return;}
      // Never silently delete a previously saved comment.
      if(wasResolved)return;
      if(!entry){input.setCustomValidity(present?"请输入跟评内容。":"请输入评论内容。");input.reportValidity();return;}
      const {state}=view, {schema}=state, target=markerAfter(state.doc,located,COMMENT_MARK);
      if (Boolean(present)!==Boolean(target.node) || (present && !present.eq(target.node))) {
        input.setCustomValidity("这条评论已在别处更新，请保留你的草稿并重新打开。");input.reportValidity();return;
      }
      const blocks=new iframe.wrappedJSObject.Array();
      if(present){
        const stamp=new Date().toISOString();
        const marks=new iframe.wrappedJSObject.Array();
        marks.push(schema.marks.link.create(Components.utils.cloneInto({href:REPLY_MARK},iframe)));
        blocks.push(schema.nodes.paragraph.create(null,schema.text("【跟评 · "+stamp+"】",marks)));
      }else blocks.push(schema.nodes.paragraph.create(null,markerText(schema,iframe,COMMENT_MARK)));
      for(const line of entry.split(/\r?\n/))blocks.push(schema.nodes.paragraph.create(null,line?schema.text(line):null));
      const tr=state.tr;
      try {
        if(target.node)tr.insert(target.end+target.node.nodeSize-1,blocks);
        else tr.insert(target.end,schema.nodes.blockquote.create(null,blocks));
        view.dispatch(tr);queueOutlineSave(instance);
        close();
      } catch(e){Zotero.logError(e);input.setCustomValidity("保存失败，评论仍保留在输入框。");input.reportValidity();}
    };
    input.addEventListener("input",()=>input.setCustomValidity(""));
    save.addEventListener("click",store);
    panel.addEventListener("mousedown",ev=>{if(ev.target.closest?.("button"))ev.preventDefault();});
    panel.addEventListener("keydown",ev=>{
      const send=ev.key==="Enter" && (ev.metaKey||ev.ctrlKey);
      if(ev.isComposing || (ev.key!=="Escape"&&!send))return;
      ev.preventDefault();ev.stopPropagation();
      if(send)store();else if(!dirty())close();
    });
    if(edit&&!wasResolved)input.focus();
    return true;
  };
  const openAtCursor=()=>{
    const a=anchorAt(view.state.selection.$from);
    if(!a||!view.state.selection.empty)return false;
    return open(view.nodeDOM(a.at),true);
  };
  const outside=ev=>{
    if(panel&&!pointerWithin(ev,panel)&&!pointerWithin(ev,trigger)&&!dirty())close();
  };
  trigger.addEventListener("mousedown",ev=>ev.preventDefault());
  trigger.addEventListener("click",ev=>{
    ev.preventDefault();ev.stopPropagation();
    const target=hovered;
    hideTrigger();
    if(target)open(target,true);
  });
  doc.addEventListener("pointermove",move,true);
  doc.documentElement.addEventListener("pointerleave",hideTrigger);
  doc.addEventListener("pointerdown",outside,true);
  outerDoc?.addEventListener("pointerdown",outsideEditor,true);
  win.addEventListener("resize",position);
  win.addEventListener("scroll",position,true);
  return {openAtCursor,release(){
    close();
    watcher.disconnect();if(raf)win.cancelAnimationFrame(raf);
    view.domObserver?.stop();
    try{for(const el of view.dom.querySelectorAll(".outline-comment-active-anchor"))el.classList.remove("outline-comment-active-anchor");}
    finally{view.domObserver?.start();}
    doc.removeEventListener("pointermove",move,true);
    doc.documentElement.removeEventListener("pointerleave",hideTrigger);
    trigger.remove();
    doc.removeEventListener("pointerdown",outside,true);
    outerDoc?.removeEventListener("pointerdown",outsideEditor,true);
    win.removeEventListener("resize",position);
    win.removeEventListener("scroll",position,true);
  }};
}

function browserKey(instance, view, event) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
      event.ctrlKey || event.altKey) return false;
  if (!view?.dom.isContentEditable || view.composing || !enabled(instance._item, view)) return false;
  const target=targets.get(instance);
  if (event.metaKey) {
    if(target?.outline && event.shiftKey && ["ArrowUp","ArrowDown"].includes(event.key)) {
      try {
        const handled=moveSibling(view,instance._iframeWindow,event.key==="ArrowUp"?-1:1);
        if(handled) queueOutlineSave(instance);
        return handled;
      } catch(e) { Zotero.logError(e); return false; }
    }
    if (!(event.shiftKey && event.key.toLowerCase()==="m")) return false;
    return target?.comments?.openAtCursor?.() || false;
  }
  if (!["Tab","Enter","Escape"].includes(event.key)) return false;
  targets.get(instance)?.indent?.refresh();
  const key = event.shiftKey && event.key!=="Escape" ? "Shift+"+event.key : event.key;
  try {
    const handled=key==="Shift+Enter" || key==="Escape"
      ? target?.annotations && gotoNodeAnnotation(view,key,instance._iframeWindow)
      : target?.outline && applyOutlineKey(view,key,instance._iframeWindow);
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
// Match the existing local Text Assistant bridge protocol, but take the
// selection directly from the note editor, independent of the AI sidebar.
let noteSelectionWrites=Promise.resolve();
function installTextAssistantSelection(view,iframe,fixtureDirectory) {
  if (!Zotero.isMac) return ()=>{};
  const root=view.dom, doc=root.ownerDocument, win=doc.defaultView;
  const home=PathUtils.homeDir || Services.dirsvc.get("Home",Components.interfaces.nsIFile).path;
  const dir=fixtureDirectory || PathUtils.join(home,"Library","Application Support","LocalTextHelper","ZoteroSelection");
  const path=PathUtils.join(dir,"selection.json");
  let nonce="", last="", pending=0, expire=0;
  const enqueue=fn=>{ noteSelectionWrites=noteSelectionWrites.then(fn).catch(e=>Zotero.debug("Local text selection: "+e.name)); };
  const clear=()=>{
    win.clearTimeout(expire); expire=0;
    const owned=nonce; nonce=""; last="";
    if (!owned) return;
    enqueue(async()=>{
      if(!await IOUtils.exists(path))return;
      const current=JSON.parse(await IOUtils.readUTF8(path));
      if(current.nonce===owned)await IOUtils.remove(path,{ignoreAbsent:true});
    });
  };
  const sync=()=>{
    const selected=doc.getSelection();
    if(!selected || selected.isCollapsed || !root.contains(selected.anchorNode) || !root.contains(selected.focusNode)){
      clear();return;
    }
    const text=String(selected).trim();
    if(!text || text.length>24000){clear();return;}
    if(text===last&&nonce)return;
    nonce=win.crypto.randomUUID();last=text;
    const record={pid:Services.appinfo.processID,nonce,text,timestamp:Date.now()/1000};
    win.clearTimeout(expire);expire=win.setTimeout(clear,60000);
    enqueue(async()=>{
      if(nonce!==record.nonce || !await IOUtils.exists(dir) || nonce!==record.nonce)return;
      await IOUtils.writeUTF8(path,JSON.stringify(record),{tmpPath:PathUtils.join(dir,"note-"+record.nonce+".tmp")});
    });
  };
  const schedule=()=>{win.clearTimeout(pending);pending=win.setTimeout(sync,140);};
  doc.addEventListener("selectionchange",schedule);
  root.addEventListener("pointerup",schedule);
  return ()=>{
    doc.removeEventListener("selectionchange",schedule);
    root.removeEventListener("pointerup",schedule);
    win.clearTimeout(pending);clear();
  };
}
async function bind(instance) {
  const iframe = instance?._iframeWindow;
  if (!iframe) return;
  await instance._initPromise;
  if (!running || !Zotero.Notes._editorInstances.includes(instance) || targets.has(instance)) return;
  try{bindHeadingMath(instance);}catch(e){Zotero.logError(e);}
  const view = iframe.wrappedJSObject?._currentEditorInstance?._editorCore?.view;
  if (!view) return;
  const previous = view.props.handleKeyDown;
  const handler = (_view, event) => browserKey(instance, view, event) || (previous?.(view,event) ?? false);
  const props = Components.utils.cloneInto({handleKeyDown:handler},iframe,{cloneFunctions:true});
  view.setProps(props);
  const target={view,fn:view.props.handleKeyDown,previous,iframe,outline:notesFeature("outline-edit"),
    annotations:notesFeature("annotations"),commentControls:notesFeature("comments")};
  targets.set(instance,target);
  target.indent=installVisualIndent(instance,view);
  target.releaseImage=installImageResize(instance,view,iframe);
  try{if(notesFeature("guides"))target.guide=installContinuousGuides(instance,view,iframe);else view.dom.classList.add("zotero-notes-no-guides");}catch(e){Zotero.logError(e);}
  target.comments=installNodeComments(instance,view,iframe,target.commentControls);
  try{target.releaseTextSelection=installTextAssistantSelection(view,iframe);}catch(e){Zotero.logError(e);}
  if(target.outline)target.releaseDrag=installDrag(instance,view,iframe);
  hookBetterNotes();
}
function unbind(instance) {
  if(saveTimers.has(instance)){clearTimeout(saveTimers.get(instance));saveTimers.delete(instance);}
  const t = targets.get(instance);
  targets.delete(instance);
  if (!t) return;
  t.view.dom.classList.remove("zotero-notes-no-guides");
  try{t.releaseImage?.();}catch(_){}
  try{t.releaseTextSelection?.();}catch(_){}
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

/* Image loads and external updates use Zotero's system transactions. Two open
 * editors can otherwise bounce missing/natural width and height back and forth.
 * Ignore only automatic size-only saves; real edits and intentional resizing
 * retain the native save path, undo history and notifier behavior. */
let priorImageSave, guardedImageSave;
const explicitImageResize = new WeakMap();
function withoutEmbeddedImageDimensions(html) {
  if (typeof html !== "string") return html;
  return html.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, tag => {
    const attr = /\s+([^\s=/>]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
    const attrs = Array.from(tag.matchAll(attr));
    if (!attrs.some(a => a[1].toLowerCase() === "data-attachment-key")) return tag;
    return tag.replace(attr, (whole,name) => /^(width|height)$/i.test(name) ? "" : whole);
  });
}
function isAutomaticImageSizeOnly(before, after, system, explicit) {
  if (system !== true || explicit || typeof before !== "string" || typeof after !== "string") return false;
  if (before === after) return true;
  if (!before.includes("data-attachment-key") || !after.includes("data-attachment-key")) return false;
  return withoutEmbeddedImageDimensions(before.trim()) === withoutEmbeddedImageDimensions(after.trim());
}
function installImageSaveGuard() {
  const proto = Zotero.EditorInstance?.prototype;
  if (!proto || typeof proto._save !== "function" || guardedImageSave) return;
  priorImageSave = proto._save;
  guardedImageSave = async function(noteData, system, ...rest) {
    const intentional = explicitImageResize.get(this);
    try {
      if (this._item?.isNote?.() && isAutomaticImageSizeOnly(
          this._item.getNote(), noteData?.html, system, intentional)) return;
    } catch (e) { Zotero.logError(e); }
    const result = await priorImageSave.call(this, noteData, system, ...rest);
    if (intentional && explicitImageResize.get(this) === intentional) explicitImageResize.delete(this);
    return result;
  };
  proto._save = guardedImageSave;
}
function releaseImageSaveGuard() {
  const proto = Zotero.EditorInstance?.prototype;
  if (proto?._save === guardedImageSave && priorImageSave) proto._save = priorImageSave;
  guardedImageSave = undefined;
}

async function startup({rootURI}) {
  for(const file of ["heading-math.js","settings.js"])Services.scriptloader.loadSubScript(rootURI+file,globalThis,"UTF-8");
  running = true;
  await Zotero.uiReadyPromise;
  if (!running) return;
  for(const win of Zotero.getMainWindows())mountNotesMenu(win);
  installImageSaveGuard();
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
  releaseImageSaveGuard();
  for(const win of Zotero.getMainWindows())onMainWindowUnload({window:win});
  const notes = Zotero.Notes;
  if (notes?.registerEditorInstance === register && oldRegister) notes.registerEditorInstance = oldRegister;
  if (notes?.unregisterEditorInstance === unregister && oldUnregister) notes.unregisterEditorInstance = oldUnregister;
  for (const instance of targets.keys()) unbind(instance);
  if(bnHook?.api.moveHeading===bnHook?.fn && bnHook)bnHook.api.moveHeading=bnHook.previous;
  bnHook=undefined;
}
function install() {}
function uninstall() {}
function installImageResize(instance,view,iframe){
  const dom=view.dom, doc=dom.ownerDocument, win=doc.defaultView;
  const box=doc.createElement("div"), grip=doc.createElement("div"), label=doc.createElement("span");
  box.style.cssText="display:none;position:fixed;pointer-events:none;outline:1px solid #4285ec;z-index:100001";
  grip.className="wn-image-resize";
  grip.title="拖动调整图片大小（按 Esc 取消）";
  grip.style.cssText="position:absolute;bottom:-3px;right:-3px;width:14px;height:14px;border:2px solid white;border-radius:4px;background:#2674de;pointer-events:auto;cursor:nwse-resize;box-shadow:0 1px 4px #0004;user-select:none";
  label.style.cssText="position:absolute;bottom:6px;right:18px;padding:3px 6px;background:#143158dd;color:white;border-radius:4px;font:12px system-ui;white-space:nowrap;display:none";
  box.append(grip,label);doc.body.appendChild(box);
  let img=null, drag=null;
  function hide(){
    drag=img=null;box.style.display=label.style.display="none";box.style.background="";
  }
  function locate(el){
    if(!dom.contains(el)||!dom.isContentEditable||!view.editable)return;
    let p=view.posAtDOM(el,0,-1);
    for(const pos of [p,p-1]){
      if(pos<0||pos>=view.state.doc.content.size)continue;
      const node=view.state.doc.nodeAt(pos);
      if(node?.type.name==="image"&&view.nodeDOM(pos)?.contains(el))return {pos,node};
    }
  }
  function hover(ev){
    if(drag||grip.contains(ev.target))return;
    const el=ev.target.closest?.("img");
    if(ev.buttons||!el||!locate(el))return hide();
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height)return hide();
    img=el;
    Object.assign(box.style,{display:"block",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px"});
  }
  function down(ev){
    if(!img||ev.button!==0)return;
    const found=locate(img);
    if(!found)return hide();
    ev.preventDefault();ev.stopPropagation();
    const r=img.getBoundingClientRect();
    drag={...found,x:ev.clientX,y:ev.clientY,width:r.width,ratio:img.naturalWidth?img.naturalHeight/img.naturalWidth:r.height/r.width,
      max:Math.max(r.width,dom.getBoundingClientRect().right-r.left-2)};
    box.style.background="rgba(66,133,236,.16)";
  }
  function move(ev){
    if(!drag)return;
    ev.preventDefault();ev.stopPropagation();
    const d=drag,dx=ev.clientX-d.x,dy=ev.clientY-d.y;
    if(!d.w&&Math.hypot(dx,dy)<3)return;
    d.w=Math.round(Math.min(d.max,Math.max(24,d.width+(Math.abs(dx)>=Math.abs(dy)?dx:dy/d.ratio))));
    d.h=Math.max(1,Math.round(d.w*d.ratio));
    box.style.width=d.w+"px";box.style.height=d.h+"px";
    label.textContent=d.w+" × "+d.h;label.style.display="block";
  }
  function up(ev){
    if(!drag)return;
    move(ev);
    const d=drag, found=locate(img);
    hide();
    if(!d.w||found?.pos!==d.pos||!found.node.eq(d.node))return;
    const attrs=Components.utils.cloneInto({...d.node.attrs,width:d.w,height:d.h},iframe);
    explicitImageResize.set(instance, {});
    view.dispatch(view.state.tr.setNodeMarkup(d.pos,null,attrs,d.node.marks));
    queueOutlineSave(instance);
  }
  function key(ev){
    if(drag&&ev.key==="Escape"){ev.preventDefault();ev.stopPropagation();hide();}
    else if(!drag)hide();
  }
  const hooks=[[doc,"mouseover",hover],[grip,"mousedown",down],[win,"mousemove",move],[win,"mouseup",up],
    [win,"keydown",key],[win,"scroll",hide],[win,"resize",hide],[win,"blur",ev=>{if(ev.target===win)hide();}],
    [doc,"mousedown",ev=>{if(!grip.contains(ev.target))hide();}],[doc,"mouseout",ev=>{if(!drag&&!ev.relatedTarget)hide();}]];
  for(const [obj,event,fn] of hooks)obj.addEventListener(event,fn,true,true);
  return ()=>{for(const [obj,event,fn] of hooks)obj.removeEventListener(event,fn,true);box.remove();};
}
