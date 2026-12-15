---
title: 济大资料库
---

# :material-bookshelf: 济大资料库

按课程名或简称找资料。选中课程，在新标签页练习或下载。

<style>
.ujn-library { --library-muted: color-mix(in srgb, var(--ujn-ink) 78%, var(--ujn-surface)); margin: 1.2rem 0; overflow-wrap: anywhere; }
.ujn-library__panel { border-radius: .75rem; padding: clamp(.75rem, 3vw, 1.15rem); background: var(--ujn-soft); border: 1px solid var(--ujn-border); }
.ujn-library__title, .ujn-library__group { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; justify-content: space-between; }
.ujn-library small, .ujn-library__status { font-size: .7rem; color: var(--library-muted, var(--ujn-ink)); }
.ujn-library input::placeholder { color: var(--library-muted, var(--ujn-ink)); }
.ujn-library__controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; margin-top: .6rem; }
.ujn-library__controls input { min-width: 0; border: 1px solid var(--ujn-border); border-radius: .5rem; padding: .45rem .65rem; font: inherit; font-size: 16px; color: var(--ujn-ink); background: var(--ujn-surface); }
.ujn-library__controls input, .ujn-library .md-button { min-height: 2.35rem; }
.ujn-library button { cursor: pointer; font-family: inherit; }
.ujn-library__status { margin-top: .45rem; }
.ujn-library__retry, .ujn-library__more { margin-top: .65rem; }
.ujn-library__results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .65rem; }
.ujn-library__results:not(:empty) { margin-top: .75rem; }
.ujn-library__course { display: grid; gap: .15rem .6rem; grid-template-columns: minmax(0, 1fr) auto; align-items: center; padding: .8rem .9rem; border: 1px solid var(--ujn-border); border-radius: .65rem; background: var(--ujn-surface); }
.ujn-library__course:hover, .ujn-library__course:focus-visible { border-color: currentColor; }
.ujn-library__course small { grid-column: 1 / -1; }
.ujn-library__course span { grid-column: 2; grid-row: 1; font-size: .74rem; font-weight: 650; }
.ujn-library__group { margin-top: 1.1rem; padding-top: 1rem; border-top: 1px solid var(--ujn-border); }
.ujn-library__group small { display: block; }
.ujn-library__group b { white-space: nowrap; user-select: all; }
[data-md-color-scheme="slate"] .ujn-library { --library-muted: var(--ujn-ink); }
[data-md-color-scheme="slate"] .ujn-library :is(.md-button:not(:hover, :focus), .ujn-library__course) { color: #a5c2ff; }
</style>

<div class="ujn-library" data-ujn-library>
  <section class="ujn-library__panel" aria-labelledby="library-title">
    <div class="ujn-library__title"><strong id="library-title">课程目录</strong><small hidden>搜索词只在本页使用</small></div>
    <div class="ujn-library__controls" role="search" hidden>
      <input type="search" aria-label="课程名或简称" aria-describedby="library-status" placeholder="如操作系统、OS" autocomplete="off" maxlength="100" spellcheck="false">
      <button type="button" class="md-button">清空</button>
    </div>
    <div class="ujn-library__status" id="library-status" role="status" aria-live="polite">请启用 JavaScript 查看课程目录，或加入下方的 QQ 群查找资料。</div>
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

<script src="../../javascripts/library.js?v=20261212-3" defer></script>
