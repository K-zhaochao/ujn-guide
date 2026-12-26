---
title: 图书馆自习助手
description: 结合济南大学图书馆常规开放时段和本机课表查找连续自习空档，预留往返时间，安排自习、查看签到时间、约座入口与双校区位置。
hide: [toc, footer]
---

<div class="study-title" markdown>

# 自习助手

[去学校约座 ↗](https://seat.ujn.edu.cn/){ .study-book target="_blank" rel="noopener noreferrer" }

</div>

<div class="study" data-ujn-study data-pagefind-ignore>
  <p data-study-loading>请启用 JavaScript 以比对本机课表。离线可排自习，确认座位需前往学校预约系统。</p>
  <div data-study-ready hidden>
    <div class="study-head">
      <div class="study-campus" role="group" aria-label="选择图书馆">
        <button type="button" id="main" data-study-campus="main" aria-pressed="true">主校区</button>
        <button type="button" id="shungeng" data-study-campus="shungeng" aria-pressed="false">舜耕校区</button>
      </div>
      <a href="../../site-guide/map/" data-study-map>
        <svg class="ujn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.8"/></svg>
        图书馆位置
      </a>
    </div>
    <div class="study-days" role="group" aria-label="未来七天，按北京时间" data-study-days></div>
    <div class="study-grid">
      <section class="study-options" aria-label="筛选可用时间">
        <div class="study-query">
          <label>自习时长
            <select aria-label="自习时长" data-study-duration>
              <option value="30">30 分钟</option>
              <option value="45">45 分钟</option>
              <option value="60" selected>1 小时</option>
              <option value="90">1 小时 30 分</option>
              <option value="120">2 小时</option>
              <option value="150">2 小时 30 分</option>
              <option value="180">3 小时</option>
            </select>
          </label>
          <label>单程预留
            <select aria-label="单程预留" data-study-walk>
              <option value="0">不预留</option>
              <option value="5">5 分钟</option>
              <option value="10" selected>10 分钟</option>
              <option value="15">15 分钟</option>
              <option value="20">20 分钟</option>
              <option value="30">30 分钟</option>
            </select>
          </label>
        </div>
        <div class="study-caption"><h2 data-study-date>可安排时间</h2><span data-study-amount></span></div>
        <div class="study-track" data-study-track aria-hidden="true"></div>
        <div class="study-scale" aria-hidden="true"><span>07:00</span><span>12:00</span><span>17:00</span><span>22:00</span></div>
        <div class="study-key"><span>可安排</span><span>日程、预留或不可用</span></div>
        <div data-study-gaps class="study-gaps" role="group" aria-label="连续空档"></div>
        <p class="study-note" data-study-summary></p>
        <p class="study-note" data-study-special hidden></p>
        <a class="study-timetable" href="../timetable/" data-study-plan>查看当天课表</a>
      </section>
      <section class="study-choose" aria-label="安排一次自习">
        <div class="study-choice" data-study-choice>
          <div class="study-summary">
            <span class="study-kicker" data-study-target></span>
            <strong data-study-clock></strong>
            <svg viewBox="0 0 102 78" aria-hidden="true">
              <path d="M4 63 48 48l48 14-45 14Z" fill="#3678d5" opacity=".14"/>
              <path d="M5 53h74v12H5z" fill="#2471df"/>
              <path d="M12 48h66v10H12z" fill="#d2edff"/>
              <path d="M9 44h65v8H9z" fill="#1a9f96"/>
              <path d="M15 34h50v10H15z" fill="#68cec6"/>
              <circle cx="68" cy="33" r="27" fill="#236add"/>
              <circle cx="68" cy="33" r="22" fill="#fff"/>
              <path d="M68 17v16l11 7" fill="none" stroke="#173c79" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="68" cy="33" r="3.5" fill="#ff9b23"/>
              <path d="m26 4 2 8 8 2-8 2-2 8-2-8-8-2 8-2Z" fill="#ffb445"/>
            </svg>
          </div>
          <div class="study-parts" data-study-parts role="group" aria-label="快速选择开始时间"></div>
          <label class="study-start">开始时间<select aria-label="开始时间" data-study-start></select></label>
          <p class="study-note" data-study-arrive></p>
          <button class="study-save" type="button" data-study-add>加入我的课表</button>
          <p class="study-note">仅记录在本机。请另行前往学校系统预约座位。</p>
        </div>
        <div class="study-empty" data-study-empty hidden>
          <h2>这个时长暂时排不下</h2>
          <p data-study-reason></p>
          <button class="study-save" type="button" data-study-next>查看下个空档</button>
        </div>
        <div class="study-receipt" data-study-result hidden>
          <h2 data-study-result-heading tabindex="-1">已加入课表</h2>
          <strong data-study-result-time></strong>
          <p data-study-result-tip></p>
          <a class="study-save" data-study-open href="../timetable/">在课表中查看</a>
          <a class="study-reserve" href="https://seat.ujn.edu.cn/" target="_blank" rel="noopener noreferrer">去学校约座 ↗</a>
          <div class="study-actions">
            <button type="button" data-study-again>再排一次</button>
            <button type="button" data-study-undo>撤销添加</button>
          </div>
        </div>
        <p class="study-note" data-study-status role="status" aria-atomic="true"></p>
      </section>
    </div>
  </div>
</div>

## 时间怎么计算

- 根据本机课表和图书馆常规阅览时段 **7:00–22:00** 估算，避开周二 **12:00–16:00** 闭馆时段。以北京时间为准。课程、考试和事项都会占用时间，每项前后留出选定的单程时间，今天还会预留从现在出发的时间。
- 这些是你课表上的空档。余座、签到和实际开放情况请看学校系统。舜耕校区各室、假期和临时调整请留意[图书馆通知 ↗](https://library.ujn.edu.cn/){ target="_blank" rel="noopener noreferrer" }。
- 馆方允许提前 1 天预约，每次最短 30 分钟。可提前 45 分钟签到，超过开始时间 15 分钟未签到会被取消预约并记为违约。预约结束前 60 分钟内，后续时段空闲时可申请续约，最长 120 分钟。

<nav aria-label="图书馆服务" class="study-references" markdown>

[座位预约规则 ↗](https://library.ujn.edu.cn/bgfw/zwyy.htm){ target="_blank" rel="noopener noreferrer" }
[主校区开放时间 ↗](https://library.ujn.edu.cn/rgzn/kfsj.htm){ target="_blank" rel="noopener noreferrer" }
[主校区找书](../site-guide/main-campus/library-shelves.md)
[主校区问答](../site-guide/main-campus/library-faq.md)
[舜耕校区问答](../site-guide/shungeng-campus/library-faq.md)

</nav>
