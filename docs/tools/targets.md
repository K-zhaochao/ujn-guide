---
title: 成绩规划
description: 输入平时分和期末占比，计算期末要考多少分。可用 Excel 或 WPS 成绩单按学期试算加权 GPA，再规划目标绩点。
hide: [footer, toc]
---

# 成绩规划

<div class="ujn-targets" data-targets>
  <p role="status" data-target-loading>正在载入试算工具。也可以按下方公式手动估算。</p>
  <div hidden data-target-ready data-pagefind-ignore>
    <div class="target-methods">
      <div class="ujn-switch" role="group" aria-label="选择试算方式">
        <button type="button" data-mode="exam" aria-pressed="true">期末要考多少分</button>
        <button type="button" data-mode="gpa" aria-pressed="false">目标 GPA</button>
      </div>
      <button type="button" class="grade-entry" id="grade-sheet" aria-haspopup="dialog" data-open-grades>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 9h18M8 13v3M12 15v1M16 12v4"/>
        </svg>
        从成绩单算 GPA <small>Excel / WPS</small>
      </button>
    </div>
    <div class="target-layout">
      <div class="target-inputs">
        <div class="target-heading">
          <strong data-input-title></strong>
          <button type="button" data-example>填入示例</button>
          <button type="button" data-clear hidden>清空</button>
        </div>
        <div data-fields></div>
        <p class="target-hint" data-help></p>
      </div>
      <div class="target-output">
        <svg class="target-art" viewBox="0 0 88 88" fill="none" aria-hidden="true">
          <circle cx="40" cy="48" r="36" fill="currentColor" opacity=".09"/>
          <circle cx="40" cy="48" r="27" fill="currentColor" opacity=".19"/>
          <circle cx="40" cy="48" r="15" fill="currentColor" opacity=".34"/>
          <circle cx="40" cy="48" r="6" fill="currentColor"/>
          <path d="M40 48 73 15" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
          <path d="m61 15 12-12v12h12L73 27H61z" fill="currentColor"/>
        </svg>
        <div role="status" aria-atomic="true">
          <strong data-result-label></strong>
          <div class="target-result" data-result></div>
          <p data-explain></p>
        </div>
        <div data-simulation hidden>
          <label for="target-estimate"><span data-range-label></span><b data-range-value></b></label>
          <input type="range" id="target-estimate" min="0" max="100" step="1">
          <div class="target-scale" aria-hidden="true"><span>0</span><span data-scale-max></span></div>
          <div class="target-preview" aria-live="polite"><span data-projection-title></span><strong data-projection></strong></div>
        </div>
      </div>
    </div>
    <p class="target-privacy">仅在本页试算，离开后不会保留成绩。实际结果以课程要求和教务系统为准。</p>
  </div>
</div>

<details class="target-formulas" markdown>
<summary>计算方法与适用范围</summary>

**期末成绩**适用于平时与期末两部分按比例加权的百分制课程。平时成绩填已折算到百分制的分数。所需期末分 =（目标总评 − 平时成绩 × 平时占比）÷ 期末占比，按整数分向上取整。若课程另设卷面及格线，仍须满足该要求。补考等特殊情况请查看[缓补考与重修须知](../green-book/academic/retake.md)。

**成绩单试算** 支持直接粘贴带表头的课程明细，或在本机打开 XLSX、CSV、TSV 和 TXT。请用教务系统中单门课程的学分与绩点。勾选计入范围，检查重复或特殊修读记录，再将平均绩点与计入学分带入目标 GPA。关闭面板即清除成绩单明细。

**目标 GPA** 按计入平均绩点的学分加权。所需新增平均绩点 =（目标 GPA × 总学分 − 当前 GPA × 已修学分）÷ 新增学分。按未舍入的目标估算，向上取到两位小数。已显示的 GPA 可能经过舍入，个别课程的绩点档位也会限制可取得的结果。

</details>

[成绩与绩点规则](../green-book/academic/score-rules.md)　[综测计算器](../green-book/scholarship/zongce-calculator.md)　[查看校历](../school-calendar/index.md)
