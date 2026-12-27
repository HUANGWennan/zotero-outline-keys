"use strict";
const MODULE_FLAGS=[
  ["outline-edit","大纲快捷键与分支拖动"],
  ["guides","大纲缩进辅助线"],
  ["annotations","Shift+Enter 节点注释"],
  ["comments","节点评论按钮与快捷键"],
];
const NOTES_MENU="outline-keys-workbench";
function notesFeature(k){return Zotero.Prefs.get("outlineKeys.workbench."+k)!==false;}
function mountNotesMenu(win){
  const doc=win?.document,pop=doc?.getElementById("menu_ToolsPopup");
  if(!pop||doc.getElementById(NOTES_MENU))return;
  const menu=doc.createXULElement("menu");menu.id=NOTES_MENU;menu.setAttribute("label","笔记工作台");
  const list=doc.createXULElement("menupopup");
  for(const [flag,label] of MODULE_FLAGS){
    const item=doc.createXULElement("menuitem");
    item.setAttribute("label",label);item.setAttribute("type","checkbox");
    item.setAttribute("checked",String(notesFeature(flag)));
    item.addEventListener("command",()=>Zotero.Prefs.set("outlineKeys.workbench."+flag,item.getAttribute("checked")==="true"));
    list.addEventListener("popupshowing",()=>item.setAttribute("checked",String(notesFeature(flag))));
    list.appendChild(item);
  }
  list.appendChild(doc.createXULElement("menuseparator"));
  const hint=doc.createXULElement("menuitem");hint.setAttribute("disabled","true");
  hint.setAttribute("label","重新打开笔记后应用全部设置；已有标题公式始终保留");
  list.appendChild(hint);menu.appendChild(list);pop.appendChild(menu);
}
function onMainWindowLoad({window}){mountNotesMenu(window);}
function onMainWindowUnload({window}){window?.document.getElementById(NOTES_MENU)?.remove();}
