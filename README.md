# Zotero 笔记工作台 | Notes Workbench

[中文](#chinese) · [English](#english)

<a name="chinese"></a>
## 中文

[下载插件 · Download XPI](https://github.com/HUANGWennan/zotero-outline-keys/releases/latest)

大纲快捷键、缩进辅助线、Shift+Enter 注释、节点评论与标题公式整合到同一个插件。可在工具菜单中选择模块。升级沿用原插件 ID。请先停用独立标题公式插件，避免重复处理。

**2.0.0** 点击三角折叠或展开整支。⌘⇧↑ / ↓ 移动分支，行中回车把后半段拆到同级节点。跨层拖动会调整子树层级。超过六级的层级存放在 H6 的 id 中，其他编辑器可能只能显示六级。

Zotero 10/11：在标题上操作大纲，不把正文列表误当成导图节点。没有账号、网络服务或 API 成本，不改 Zotero 数据库结构。

1. 在论文下新建「条目笔记」，把第一行设为一级标题，如「文献总结｜作者与年份」。或给笔记加「大纲编辑」标签。
2. 把第一个节点设为二级标题，后续标题级别由快捷键维护。普通段落、列表和公式仍由 Zotero 编辑器控制。
3. **新输入保持普通正文。** 把光标放在一段纯文字内按 Tab，就会将该段作为最近标题的下一级节点。不会把图片或行内数学硬转成标题。
4. 在 **标题正文（H2–H6）** 内：Enter 在整支之后新建同级标题；Tab 降到上一同级分支下；Shift+Tab 提到父分支后。Shift+Enter 进入节点注释，Esc 返回。
5. 用鼠标悬停在标题上，拖标题左侧的「⠿」手柄，或选中整个标题的文字后拖动。放到另一标题上半部或下半部，分别移动到其整支前方或后方，整支的正文、子节点、图片和公式一起移动。Better Notes 左侧大纲拖动同样以整支为单位。
6. 关闭和重新打开笔记，内容仍为 Zotero 原生标题、正文、公式和嵌入图片。Better Notes 的树状大纲与思维导图使用同一组标题。普通笔记、一级标题、系统修饰键和中文输入法选词不拦截。
7. Zotero → 工具 → 插件 → 齿轮 → 从文件安装插件，选择 zotero-outline-keys-2.0.0.xpi。禁用插件会恢复原有按键，已写入的笔记不受影响。

### 节点评论

- 将鼠标移到标题上，点击节点右侧的评论按钮。也可以把光标置于节点并按 `⌘⇧M`（macOS）。
- 未解决的评论显示在笔记中。在浮窗右上角点击圆形对勾，可隐藏评论并取消节点高亮，但不删除内容。重新打开评论浮窗并再次点击对勾可恢复。删除单条跟评与删除整组评论是独立操作，均会确认。
- 未输入内容时点别处即可关闭。未保存的草稿不会因点别处而丢失。评论作为结构化内容保存在 Zotero 笔记中，不是外部评论服务。旧版或不装插件的编辑器可能会显示原始评论块。

### 构建与测试

在仓库根目录执行 `cd addon && zip -X ../zotero-outline-keys-2.0.0.xpi manifest.json bootstrap.js settings.js heading-math.js`。测试前回到仓库根目录。`node --check addon/bootstrap.js` 检查语法。macOS 的 `node tests/comments/test-headless.cjs` 在临时配置中测试评论隐藏、恢复、回复、删除和保存。完整集成测试需要 Node.js 和 Better Notes，使用 `BN_XPI=/path/to/better-notes.xpi node test-headless.cjs`。

---

<a name="english"></a>
## English

[下载插件 · Download XPI](https://github.com/HUANGWennan/zotero-outline-keys/releases/latest)

Version 2 integrates outline editing, guides, annotations, comments and heading math. Disable standalone heading math before enabling this build.

Install the XPI in Zotero 10 or 11 via Tools → Plugins → Install Plugin From File. The plugin ID is unchanged. Choose modules under Tools, then reopen the note. No account or network service is required.

Click the disclosure triangle to fold descendants. Use Cmd+Shift+Up/Down to reorder branches. Levels 7–64 use an H6 id and may appear flat in other editors.

Opt in by adding the note tag `大纲编辑` or starting its H1 title with `文献总结`.
With the caret in an H2–H6 title, Enter inserts a sibling after its entire branch,
Tab nests the branch under the previous sibling, or turns a plain paragraph into a child heading; Shift+Tab lifts the branch after
its parent. Use the hover grip or drag a fully selected heading to move its whole branch; the Better Notes outline calls the same action. Headings and embedded content remain standard Zotero note data.

Enter inside a title splits it into siblings. Shift+Enter opens the annotation and Esc returns. Drop on the top or bottom half of a heading to move before or after its branch. Disabling the plugin restores the standard keyboard behavior and preserves saved notes.

### Node comments

- Hover over a heading and click the comment button, or use `Cmd+Shift+M` on macOS.
- The top-right circled check hides a resolved comment and removes the node highlight without deleting its content. Open the comment popover and toggle it again to reopen the thread. Deleting a reply and deleting the entire thread are separate, confirmed actions.
- Click away to dismiss an empty popover; unsaved drafts are kept. Comment data lives in the Zotero note rather than an external service. Editors without the add-on may display the underlying comment block.

### Build and verification

`node --check addon/bootstrap.js` checks JavaScript syntax. On macOS, `node tests/comments/test-headless.cjs` creates a real saved test note in an isolated Zotero profile and verifies hide, reopen, reply, deletion, and persistence. Set `BN_XPI` to the path of a local Better Notes XPI to include it in the test. No personal Zotero library is opened.

`BN_XPI=/path/to/better-notes.xpi node test-headless.cjs` runs the integration test on a disposable local Zotero profile, using the installed Zotero app and creating only synthetic notes. Nothing is synced.

Build with `cd addon && zip -X ../zotero-outline-keys-2.0.0.xpi manifest.json bootstrap.js settings.js heading-math.js`. The macOS integration test requires Better Notes and Node.js. Disable any older private build first.
