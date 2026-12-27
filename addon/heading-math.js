"use strict";
function bindHeadingMath(instance){
  const win=instance._iframeWindow.wrappedJSObject;
  const core=win._currentEditorInstance?._editorCore;
  if(!core?.view)return;
  const schema=core.view.state.schema,h=schema.nodes.heading;
  if(!h.contentMatch.matchType(schema.nodes.math_inline)){
    const expr=h.spec.content;
    if(!expr.endsWith(")*"))throw Error("Unexpected heading schema");
    const expanded=expr.slice(0,-2)+" | math_inline)*";
    h.contentMatch=h.contentMatch.constructor.parse(expanded,schema.nodes);
    h.spec.content=expanded;
    const raw=core.options.value;
    if(typeof raw==="string" && /<h[1-6]\b[^>]*>(?:(?!<\/h[1-6]>)[\s\S])*?<span class="math"/i.test(raw) && !core.docChanged){
      if(!core.readOnly) core.applyExternalChanges(Components.utils.cloneInto({html:raw},instance._iframeWindow),false);
      else if(schema.cached.domParser){
        const doc=win.document.implementation.createHTMLDocument("");
        doc.body.innerHTML=raw;
        const parsed=schema.cached.domParser.parse(doc.body);
        const v=core.view;
        v.updateState(v.state.apply(v.state.tr.replaceWith(0,v.state.doc.content.size,parsed.content).setMeta("addToHistory",false)));
      }
    }
  }
}
