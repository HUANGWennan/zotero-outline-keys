# Zotero 大纲快捷键 | Zotero Outline Keys

[下载插件 · Download XPI](https://github.com/HUANGWennan/zotero-outline-keys/releases/download/v1.8.0/zotero-outline-keys-1.8.0.xpi)

**1.8.0** 点击三角折叠或展开整支。⌘⇧↑ / ↓ 移动分支，行中回车把后半段拆到同级节点。跨层拖动会调整子树层级。超过六级的层级存放在 H6 的 id 中，其他编辑器可能只能显示六级。

Zotero 10：在标题上操作大纲，不把正文列表误当成导图节点。没有账号、网络服务或 API 成本，不改 Zotero 数据库结构。

1. 在论文下新建「条目笔记」，把第一行设为一级标题，如「文献总结｜作者与年份」。或给笔记加「大纲编辑」标签。
2. 把第一个节点设为二级标题，后续标题级别由快捷键维护。普通段落、列表和公式仍由 Zotero 编辑器控制。
3. **新输入保持普通正文。** 把光标放在一段纯文字内按 Tab，就会将该段作为最近标题的下一级节点；不会把图片或行内数学硬转成标题。
4. 在 **标题正文（H2–H6）** 内：Enter 在整支之后新建同级标题；Tab 降到上一同级分支下；Shift+Tab 提到父分支后。Shift+Enter 进入节点注释，Esc 返回。
5. 用鼠标悬停在标题上，拖标题左侧的「⠿」手柄，或选中整个标题的文字后拖动。放到另一标题上半部或下半部，分别移动到其整支前方或后方，整支的正文、子节点、图片和公式一起移动。Better Notes 左侧大纲拖动同样以整支为单位。
6. 关闭和重新打开笔记，内容仍为 Zotero 原生标题、正文、公式和嵌入图片。Better Notes 的树状大纲与思维导图使用同一组标题。普通笔记、一级标题、系统修饰键和中文输入法选词不拦截。
7. Zotero → 工具 → 插件 → 齿轮 → 从文件安装插件，选择 zotero-outline-keys-1.8.0.xpi。禁用插件会恢复原有按键，已写入的笔记不受影响。

## English

Click the disclosure triangle to fold descendants. Use Cmd+Shift+Up/Down to reorder branches. Levels 7–64 use an H6 id and may appear flat in other editors.

Opt in by adding the note tag `大纲编辑` or starting its H1 title with `文献总结`.
With the caret in an H2–H6 title, Enter inserts a sibling after its entire branch,
Tab nests the branch under the previous sibling, or turns a plain paragraph into a child heading; Shift+Tab lifts the branch after
its parent. Use the hover grip or drag a fully selected heading to move its whole branch; the Better Notes outline calls the same action. Headings and embedded content remain standard Zotero note data.

`BN_XPI=/path/to/better-notes.xpi node test-headless.cjs` runs the integration test on a disposable local Zotero profile, using the installed Zotero app and creating only synthetic notes. Nothing is synced.

Build with `cd addon && zip -X ../zotero-outline-keys-1.8.0.xpi manifest.json bootstrap.js`. The macOS integration test requires Better Notes and Node.js. Disable any older private build first.
