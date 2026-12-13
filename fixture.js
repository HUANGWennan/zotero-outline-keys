const productionStartup = startup;
const stage=(s)=>IOUtils.writeUTF8(PathUtils.join(PathUtils.profileDir,"stage.txt"),s);
startup = async function(...args) {
  try {
    await productionStartup(...args);
    let seed = '<div data-schema-version="9"><h1>文献总结 · fixture</h1><h2>A</h2><p>A body</p><h2>B</h2><pre class="math">$$p_i/\\lambda_i$$</pre><h3>B child</h3><p>child body</p><h2>C</h2><p><strong>plain paragraph</strong></p></div>';
    const n = new Zotero.Item('note');
    n.libraryID = Zotero.Libraries.userLibraryID;
    n.setNote(seed); await n.saveTx();
    await stage("Before open");
    const e = await Zotero.Notes.open(n.id);
    await e._initPromise;
    await stage("Opened");
    await new Promise(r=>setTimeout(r,50));
    if (!targets.has(e)) throw Error('editor not bound');
    const w = e._iframeWindow.wrappedJSObject;
    const v = w._currentEditorInstance._editorCore.view;
    for (let i=0;i<50 && v.state.doc.childCount<7;i++) await new Promise(r=>setTimeout(r,50));
    const bytes = await IOUtils.read(PathUtils.join(PathUtils.profileDir,'fixture.png'));
    const f = await Zotero.Attachments.importEmbeddedImage({blob:new Blob([bytes],{type:'image/png'}),parentItemID:n.id});
    const png=v.state.schema.nodes.image.create(Components.utils.cloneInto({attachmentKey:f.key,width:240,height:110},e._iframeWindow));
    for(let j=0, offset=0; j<v.state.doc.childCount;j++){
      const block=v.state.doc.child(j);
      if(block.textContent==='child body'){v.dispatch(v.state.tr.insert(offset+1+block.content.size,png));break;}
      offset+=block.nodeSize;
    }
    const events=[];
    const outline = () => {
      let rows=[];
      for(let i=0;i<v.state.doc.childCount;i++){const x=v.state.doc.child(i);rows.push([x.type.name,x.attrs.level||null,x.textContent]);}
      return rows;
    };
    const clickKey = (title, key, extra={}) => {
      let at;
      for(let p=0,i=0;i<v.state.doc.childCount;i++){
        const node=v.state.doc.child(i);
        if(['heading','paragraph'].includes(node.type.name)&&node.textContent===title) at=p+1;
        p+=node.nodeSize;
      }
      if (!Number.isInteger(at)) throw Error('Missing heading '+title);
      const sel=v.state.selection.constructor.create(v.state.doc, at);
      v.dispatch(v.state.tr.setSelection(sel));
      const event = new w.KeyboardEvent('keydown',Components.utils.cloneInto({key,bubbles:true,cancelable:true,...extra},e._iframeWindow));
      v.dispatchEvent(event);
      const bubble=!event.defaultPrevented;
      const rows=outline();
      events.push({key,blocked:!bubble,rows});
      return !bubble;
    };
    function assert(cond,msg){ if(!cond) throw Error(msg+' '+JSON.stringify(events)); }
    function levels(){return outline().filter(x=>x[0]==='heading').map(x=>[x[1],x[2]])}
    const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
    const formula = () => {
      let result;
      for(let i=0;i<v.state.doc.childCount;i++){const x=v.state.doc.child(i);if(x.type.name==='math_display')result=x.textContent;}
      return result;
    };
    function headingX(title) {
      const el=Array.from(v.dom.children).find(x=>/^H[1-6]$/.test(x.tagName)&&x.textContent===title);
      return el.getBoundingClientRect().left;
    }
    const baseX=headingX("B"), childX=headingX("B child"), siblingX=headingX("C");
    const element=t=>Array.from(v.dom.children).find(x=>/^H[1-6]$/.test(x.tagName)&&x.textContent===t);
    const guide=()=>v.dom.ownerDocument.querySelector(".zotero-branch-guide-layer");
    const path=()=>guide()?.querySelector("path").getAttribute("d")||"";
    const rails=()=>Array.from(path().matchAll(/M([\d.]+) ([\d.]+)V([\d.]+)/g),m=>m.slice(1).map(Number));
    const y=t=>element(t).getBoundingClientRect();
    const badge=w.getComputedStyle(element("B child"),"::before");
    assert(badge.content==='""' && badge.opacity==="0", "Better Notes heading badge not hidden");
    await Zotero.Promise.delay(120);
    assert(guide() && !v.dom.contains(guide()) && guide().style.pointerEvents==="none","guide must be outside editable note");
    const stepAt=(a,b)=>rails().some(([x,y1,y2])=>Math.abs(y1-(a.bottom+2))<1 && y2>=b.bottom-1);
    const math0=v.dom.querySelector("math-display")?.getBoundingClientRect();
    assert(!rails().some(([x])=>x<headingX("文献总结 · fixture")),"document title still has an outer guide");
    assert(math0 && stepAt(y("B"),math0) && stepAt(y("B"),y("B child")),"continuous guide did not cross formula to its descendants: "+path());
    assert(rails().some(([x,y1,y2])=>Math.abs(y1-(y("B").bottom+2))<1 && y2<y("C").top),"branch guide did not stop before next sibling");
    assert(clickKey("B","Enter",{shiftKey:true}),"Shift+Enter did not open annotation");
    assert(v.state.selection.$from.parent.type.name==="paragraph" && v.state.selection.$from.parent.textContent==="注：","caret not inside annotation");
    assert(v.state.selection.$from.parentOffset===2,"annotation caret not after label");
    v.dispatch(v.state.tr.insertText("自写备注"));
    const keyAtCaret=(key,extra={})=>{
      const e0=new w.KeyboardEvent("keydown",Components.utils.cloneInto({key,bubbles:true,cancelable:true,...extra},e._iframeWindow));
      v.dispatchEvent(e0);return e0.defaultPrevented;
    };
    assert(keyAtCaret("Escape"),"Escape did not return to title");
    assert(v.state.selection.$from.parent.textContent==="B","Escape returned to a different node");
    assert(clickKey("B","Enter",{shiftKey:true}),"Shift+Enter cannot reopen existing annotation");
    assert(v.state.selection.$from.parent.textContent==="注：自写备注","second Shift+Enter did not reuse annotation");
    assert(keyAtCaret("Escape"),"Escape after reopen failed");
    await stage("Before key events");
    const m=formula();
    assert(m && m.includes('lambda'), 'formula missing '+JSON.stringify(outline()));
    assert(clickKey('B','Tab'), 'Tab did not fire');
    assert(equal(levels().slice(1),[[2,'A'],[3,'B'],[4,'B child'],[2,'C']]),'nest branch');
    const step=headingX("B")-baseX;
    assert(step>=16 && Math.abs(headingX("B child")-childX-step)<1, "Tab did not visibly indent the branch");
    assert(Math.abs(headingX("C")-siblingX)<1, "Tab also indented an unrelated branch");
    await Zotero.Promise.delay(110);
    assert(stepAt(y("B"),y("B child")),"guide did not refresh after Tab: "+path());
    assert(clickKey('B','Tab',{shiftKey:true}), 'Shift+Tab did not fire');
    assert(equal(levels().slice(1),[[2,'A'],[2,'B'],[3,'B child'],[2,'C']]),'lift branch');
    assert(Math.abs(headingX("B")-baseX)<1 && Math.abs(headingX("B child")-childX)<1, "Shift+Tab did not restore visual indent");
    await Zotero.Promise.delay(110);
    assert(stepAt(y("B"),y("B child")),"guide did not refresh after Shift+Tab: "+path());
    assert(clickKey('B','Enter'), 'Enter did not fire');
    assert(equal(levels().slice(1),[[2,'A'],[2,'B'],[3,'B child'],[2,''],[2,'C']]),'Enter inserted above children');
    assert(formula()===m,'formula changed');
    v.dispatch(v.state.tr.insertText('B sibling'));
    assert(clickKey('plain paragraph','Tab'),'Tab did not convert paragraph');
    assert(equal(levels().slice(-2),[[2,'C'],[3,'plain paragraph']]),'new paragraph node not nested');
    assert(v.dom.querySelector('h3 strong')?.textContent==='plain paragraph','formatting dropped');
    assert(Math.abs(headingX("plain paragraph")-headingX("C")-step)<1, "new node not visually indented");
    await stage("Verified visual indent step: "+step+" CSS px");
    function pos(t){return outline().findIndex(x=>x[0]==='heading'&&x[2]===t);}
    assert(!moveOutline(v,e._iframeWindow,pos('B'),pos('B child'),'after'),'allowed own-subtree drop');
    assert(moveOutline(v,e._iframeWindow,pos('B'),pos('C'),'after'),'branch move failed');
    assert(equal(levels().slice(1),[[2,'A'],[2,'B sibling'],[2,'C'],[3,'plain paragraph'],[2,'B'],[3,'B child']]),'branch move order');
    assert(formula()===m,'formula lost after drop');
    assert(Boolean(v.dom.ownerDocument.querySelector('button[title="拖动整个大纲分支"]')),'drag grip not attached to native doc');
    const headingEl=t=>Array.from(v.dom.children).find(el=>el.textContent===t&&/^H[1-6]$/.test(el.tagName));
    const fire=(el,type,opts={})=>{
      const init=new w.Object(); Object.assign(init,opts,{bubbles:true,cancelable:true});
      const ev=new w[opts.dataTransfer?'DragEvent':'MouseEvent'](type,init);
      return el.dispatchEvent(ev);
    };
    const choose=headingEl('B sibling'), to=headingEl('B');
    fire(choose,'mousemove');
    const grip=v.dom.ownerDocument.querySelector('button[title="拖动整个大纲分支"]');
    assert(grip.style.display==='block','hover did not identify heading '+JSON.stringify({connected:choose.isConnected,mode:e.viewMode,p:v.posAtDOM(choose,0),dp:v.state.doc.resolve(v.posAtDOM(choose,0)).depth,editable:v.dom.isContentEditable,enabled:enabled(n,v)}));
    const dt=new w.DataTransfer();
    fire(grip,'dragstart',{dataTransfer:dt});
    assert(dt.types.includes(MIME),'drag did not register branch');
    const box=to.getBoundingClientRect();
    fire(to,'drop',{dataTransfer:dt,clientY:box.bottom+2});
    assert(equal(levels().slice(1),[[2,'A'],[2,'C'],[3,'plain paragraph'],[2,'B'],[3,'B child'],[2,'B sibling']]),'DOM drag moved only title or wrong subtree');
    const fromEl=headingEl('B'), toEl=headingEl('A');
    const fromPos=v.posAtDOM(fromEl,0), fromEnd=fromPos+'B'.length;
    v.dispatch(v.state.tr.setSelection(v.state.selection.constructor.create(v.state.doc,fromPos,fromEnd)));
    const dt2=new w.DataTransfer();
    fire(fromEl,'dragstart',{dataTransfer:dt2});
    assert(dt2.types.includes(MIME),'selected heading drag did not register branch');
    fire(toEl,'drop',{dataTransfer:dt2,clientY:toEl.getBoundingClientRect().bottom+2});
    assert(equal(levels().slice(1),[[2,'A'],[2,'B'],[3,'B child'],[2,'C'],[3,'plain paragraph'],[2,'B sibling']]),'whole heading text drag');
    if(Zotero.BetterNotes?.api?.editor){
      hookBetterNotes();
      assert(bnHook && Zotero.BetterNotes.api.editor.moveHeading===bnHook.fn,'Better Notes hook not active');
      e.saveSync();
      for(let i=0;i<60 && !n.getNote().includes('B sibling');i++)await new Promise(r=>setTimeout(r,50));
      const tree=await Zotero.BetterNotes.api.note.getNoteTree(n);
      const model=name=>tree.first(node=>node.model.name===name);
      assert(model('B')&&model('C'),'Better Notes outline cannot find fixture headings');
      Zotero.BetterNotes.api.editor.moveHeading(e,model('B'),model('C'),'after');
      assert(equal(levels().slice(1),[[2,'A'],[2,'C'],[3,'plain paragraph'],[2,'B'],[3,'B child'],[2,'B sibling']]),'Better Notes drag did not move branch');
    }
    e.saveSync();
    await stage("Saved");
    const expectOrder=levels().map(x=>x[1]).filter(Boolean);
    const actualOrder=()=>[...n.getNote().matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g)].map(x=>x[1].replace(/<[^>]*>/g,'')).filter(Boolean);
    for(let i=0;i<60 && !equal(actualOrder(),expectOrder);i++) await new Promise(r=>setTimeout(r,50));
    const stored=n.getNote();
    assert(equal(actualOrder(),expectOrder),'native save failed to retain moved order: '+stored);
    assert(stored.includes('class="math"') && stored.includes('B sibling') && stored.includes('child body') && stored.includes(f.key), 'native save or embedded image failed '+stored);
    assert(!browserKey(e,v,{key:'Enter',isComposing:true}), 'IME Enter intercepted');
    assert(stored.includes("#zotero-outline-annotation") && stored.includes("自写备注"),"annotation was not persisted");
    assert(headingEl("B").nextElementSibling?.tagName==="BLOCKQUOTE","drag did not keep annotation with its node");
    const trigger=v.dom.ownerDocument.querySelector(".zotero-outline-comment-hover");
    assert(trigger?.hidden && !v.dom.contains(trigger),"hover button leaked into note body");
    w.getSelection().collapse(headingEl("B").firstChild,0);
    headingEl("B").dispatchEvent(new w.MouseEvent("pointermove",{bubbles:true}));
    assert(!trigger.hidden,"hover did not reveal comment button");
    trigger.click();
    assert(trigger.hidden && v.dom.ownerDocument.querySelector(".heading-preview")?.textContent==="B","button failed to open the hovered node");
    v.dom.ownerDocument.querySelector(".zotero-outline-comment-popup button:last-child").click();
    assert(clickKey("B","M",{metaKey:true,shiftKey:true}),"comment shortcut was not handled");
    const pop=()=>v.dom.ownerDocument.querySelector(".zotero-outline-comment-popup");
    let input=pop()?.querySelector("textarea");assert(input,"comment popup not shown");
    input.value="核对式（3）\n比较两种口径";
    pop().querySelector("button").click();
    assert(!pop(),"comment popup did not close after saving");
    const comment=headingEl("B").nextElementSibling.nextElementSibling;
    assert(comment?.querySelector('a[href="#zotero-outline-comment"]'),"comment marker not encoded as native note content");
    assert(w.getComputedStyle(comment).display==="none","comment duplicated in editor flow");
    assert(w.getComputedStyle(headingEl("B")).backgroundColor!=="rgba(0, 0, 0, 0)","node not highlighted");
    fire(headingEl("B"),"click");
    input=pop()?.querySelector("textarea");
    assert(input?.value==="核对式（3）\n比较两种口径","click did not reopen the comment");
    pop().querySelectorAll("button")[1].click();
    e.saveSync();
    for(let tries=0;tries<45&&!n.getNote().includes("比较两种口径");tries++)await Zotero.Promise.delay(80);
    assert(n.getNote().includes("#zotero-outline-comment") && n.getNote().includes("比较两种口径"),"comment did not persist");
    const checkedTree=await Zotero.BetterNotes.api.note.getNoteTreeFlattened(n);
    assert(!checkedTree.some(a=>/自写备注|比较两种口径/.test(a.model.name)),"annotation or comment became a guide node");
    const off = new Zotero.Item('note'); off.libraryID=Zotero.Libraries.userLibraryID;
    off.setNote(seed.replace('文献总结 · fixture','普通笔记')); await off.saveTx();
    const ee=await Zotero.Notes.open(off.id); await ee._initPromise;
    const offW=ee._iframeWindow.wrappedJSObject;
    const offView=offW._currentEditorInstance._editorCore.view;
    // The native editor may itself handle Tab; the outline handler must ignore ordinary notes.
    assert(!browserKey(ee,offView,{key:"Enter",shiftKey:true}),"ordinary editor Shift+Enter intercepted");
    assert(!enabled(off,offView),'ordinary note was opted in');
    const cr=new Zotero.Collection(); cr.libraryID=Zotero.Libraries.userLibraryID; cr.name="Demo";await cr.saveTx();
    const blank=new Zotero.Item("note"); blank.libraryID=cr.libraryID; blank.setCollections([cr.id]); blank.addTag(TAG);
    blank.setNote('<div data-schema-version="9"><p>new course paragraph</p><p>next topic</p></div>');await blank.saveTx();
    const ce=await Zotero.Notes.open(blank.id);await ce._initPromise;await Zotero.Promise.delay(80);
    const cw=ce._iframeWindow.wrappedJSObject, cv=cw._currentEditorInstance._editorCore.view;
    assert(enabled(blank,cv),"tagged note should opt in");
    const setTab=pos=>{
      cv.dispatch(cv.state.tr.setSelection(cv.state.selection.constructor.create(cv.state.doc,pos)));
      const ev=new cw.KeyboardEvent("keydown",Components.utils.cloneInto({key:"Tab",bubbles:true,cancelable:true},ce._iframeWindow));
      cv.dispatchEvent(ev);
      assert(ev.defaultPrevented,"course paragraph was not converted");
    };
    setTab(1);setTab(cv.state.doc.child(0).nodeSize+1);
    for(let j=0;j<40&&!blank.getNote().includes("<h2");j++)await Zotero.Promise.delay(80);
    const newTree=await Zotero.BetterNotes.api.note.getNoteTreeFlattened(blank);
    assert(newTree.some(v=>v.model.name==="new course paragraph"&&v.model.level===1),"course root missing from Better Notes map");
    assert(newTree.some(v=>v.model.name==="next topic"&&v.model.level===2),"Tab child missing from Better Notes map");
    await IOUtils.writeUTF8(PathUtils.join(PathUtils.profileDir,'result.txt'),'ok '+JSON.stringify({version:Zotero.version,betterNotesHook:!!bnHook,dragGrip:true,wholeTitleDrag:true,events,stored}));
  } catch(e) {
    await IOUtils.writeUTF8(PathUtils.join(PathUtils.profileDir,'result.txt'),'error '+e.stack+' '+e.message);
  }
};
