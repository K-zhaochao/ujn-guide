---
title: 济大资料库
---

# :material-bookshelf: 济大资料库

按课程名或简称查找，也可以筛选有试卷、题目或文件的课程。点击课程会在新标签页打开资料站。

<style>
.ujn-library { margin: 1rem 0; overflow-wrap: anywhere; line-height: 1.55; }
.ujn-library__panel { border-radius: .8rem; padding: clamp(.65rem, 2vw, 1rem); background: var(--ujn-soft); border: 1px solid var(--ujn-border); }
.ujn-library__title, .ujn-library__group { display: flex; flex-wrap: wrap; gap: .45rem; align-items: center; justify-content: space-between; }
.ujn-library small, .ujn-library__status { font-size: .68rem; color: var(--ujn-muted); }
.ujn-library__controls, .ujn-library__filters { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .45rem; }
.ujn-library__controls { margin-top: .65rem; }
.ujn-library__filters { grid-column: 1 / -1; grid-template-columns: minmax(0, 1fr) minmax(0, .8fr); }
.ujn-library__controls :is(input, select) {
  min-width: 0; width: 100%; border: 1px solid color-mix(in srgb, var(--ujn-muted) 60%, transparent);
  min-height: 44px; border-radius: .5rem; padding: .4rem .55rem; font: inherit; font-size: 16px;
  color: var(--ujn-ink); background-color: var(--ujn-surface); text-overflow: ellipsis;
}
.ujn-library__controls input::placeholder { color: var(--ujn-muted); opacity: 1; }
.ujn-library__controls select:focus-visible { outline: 2px solid var(--ujn-action); outline-offset: 2px; }
.ujn-library button { cursor: pointer; font-family: inherit; }
.md-typeset .ujn-library .md-button { min-height: 44px; color: var(--ujn-action); border-color: var(--ujn-ring); background: var(--ujn-surface); }
.md-typeset .ujn-library .md-button:is(:hover, :focus-visible) { color: var(--ujn-surface); background: var(--ujn-action); border-color: var(--ujn-action); }
.md-typeset .ujn-library__controls button { grid-column: 2; grid-row: 1; padding-inline: .8rem; border-width: 1px; }
.ujn-library__status { margin-top: .55rem; }
.ujn-library__source { display: block; margin-top: .18rem; }
.ujn-library__retry, .ujn-library__more { margin-top: .65rem; }
.ujn-library__results, .ujn-library__loading {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: .6rem;
}
.ujn-library__results:not(:empty), .ujn-library__loading { margin-top: .65rem; }
.ujn-library__course, .ujn-library__loading > span {
  display: grid; gap: .15rem .4rem; grid-template-columns: minmax(0, 1fr) auto; align-content: start;
  padding: .75rem; border: 1px solid var(--ujn-border); border-radius: .65rem; background: var(--ujn-surface);
}
.ujn-library__course { grid-template-rows: auto auto 1fr; transition: border-color .16s, box-shadow .16s; }
.ujn-library__course:is(:hover, :focus-visible) { border-color: currentColor; box-shadow: 0 3px 10px #233b7212; }
.ujn-library__course strong { color: var(--ujn-ink); line-height: 1.45; }
.ujn-library__course > small { grid-column: 1 / -1; }
.ujn-library__course > span { grid-column: 2; grid-row: 1; font-size: .68rem; font-weight: 650; white-space: nowrap; }
.ujn-library__counts { align-self: end; margin-top: .35rem; padding-top: .45rem; border-top: 1px solid var(--ujn-border); font-variant-numeric: tabular-nums; }
.ujn-library__counts span { white-space: nowrap; }
.ujn-library__counts .has-material { color: var(--ujn-ink); }
.ujn-library__counts .has-material b { color: var(--ujn-action); font-size: .85rem; }
.ujn-library__loading > span { display: block; min-height: 5.5rem; }
.ujn-library__loading > span::before, .ujn-library__loading > span::after {
  content: ""; display: block; height: .72rem; width: 48%; background: var(--ujn-border); border-radius: .25rem;
}
.ujn-library__loading > span::after { width: 84%; margin-top: 1.5rem; }
@media (prefers-reduced-motion: no-preference) {
  .ujn-library__loading > span { animation: ujn-library-pulse .95s ease-in-out infinite alternate; }
  @keyframes ujn-library-pulse { from { opacity: .55; } to { opacity: 1; } }
}
.ujn-library__group { margin-top: 1.1rem; padding-top: 1rem; border-top: 1px solid var(--ujn-border); }
.ujn-library__group small { display: block; }
.ujn-library__group b { white-space: nowrap; user-select: all; }
@media (min-width: 800px) {
  .ujn-library__controls { grid-template-columns: minmax(10rem, 1fr) minmax(12rem, 1.3fr) auto; }
  .ujn-library__filters { grid-column: 2; grid-row: 1; }
  .md-typeset .ujn-library__controls button { grid-column: 3; }
}
</style>

<div class="ujn-library" data-ujn-library>
  <section class="ujn-library__panel" aria-labelledby="library-title">
    <div class="ujn-library__title"><strong id="library-title">课程目录</strong><small hidden>搜索词只在本页使用</small></div>
    <div class="ujn-library__controls" role="search" hidden>
      <input type="search" aria-label="课程名或简称" aria-describedby="library-status" placeholder="如操作系统、OS" autocomplete="off" maxlength="100" spellcheck="false">
      <div class="ujn-library__filters">
        <select name="category" aria-label="课程分类" aria-controls="library-results">
          <option value="">全部分类</option>
        </select>
        <select name="resource" aria-label="资料类型" aria-controls="library-results">
          <option value="">全部资料</option>
          <option value="papers">有试卷</option>
          <option value="questions">有题目</option>
          <option value="files">有文件</option>
        </select>
      </div>
      <button type="button" class="md-button" aria-label="重置搜索和筛选">重置</button>
    </div>
    <div class="ujn-library__status" id="library-status" role="status" aria-live="polite">请启用 JavaScript 查看课程目录，或加入下方的 QQ 群查找资料。</div>
    <small class="ujn-library__source" hidden></small>
    <div class="ujn-library__loading" aria-hidden="true" hidden><span></span><span></span><span></span></div>
    <button type="button" class="md-button ujn-library__retry" hidden>重新加载目录</button>
    <div class="ujn-library__results" id="library-results"></div>
    <button type="button" class="md-button ujn-library__more" aria-controls="library-results" hidden>加载更多课程</button>
  </section>
  <div class="ujn-library__group">
    <div>
      <strong>济南大学资料库交流群</strong>
      <small>QQ 群 <b>1135593460</b> · 非校方群聊</small>
      <small>可在群里询问、分享资料或勘误。</small>
    </div>
    <a class="md-button" href="https://qm.qq.com/q/ur1KpvaqT6" target="_blank" rel="noopener noreferrer">加入 QQ 群 ↗</a>
  </div>
</div>

<script src="../../javascripts/library.js?v=20261215-2" defer></script>
