---
title: 我的课表
description: 可从 LexSched 导入教务课表，也可按校历录入单双周课程、考试和个人日程。批量导入课表、临时调课、跳过停课周、检查时间冲突、导出到系统日历。
hide: [toc, footer]
---

# 我的课表

<div class="ujn-planner" data-ujn-timetable>
  <p data-schedule-loading>正在载入本机课表。需要启用 JavaScript 才能使用课表。<a href="../../school-calendar/">查看校历</a></p>
  <section aria-label="日程管理" data-planner-ready hidden>
    <div class="plan-toolbar">
      <div class="plan-views" role="group" aria-label="显示方式">
        <button type="button" data-view="day" aria-pressed="true">按天</button>
        <button type="button" data-view="week" aria-pressed="false">整周</button>
        <button type="button" data-view="list" aria-pressed="false">全部</button>
      </div>
      <button type="button" id="lexsched" data-lexsched class="plan-button" aria-haspopup="dialog">教务导入</button>
      <button type="button" id="new" data-new class="plan-button plan-primary" aria-haspopup="dialog">
        <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-plus"/></svg>添加日程
      </button>
    </div>
    <div class="plan-imported" data-last-import hidden>
      <span role="status"></span><button type="button" data-undo-import>撤销导入</button>
    </div>
    <div data-planner-panel>
      <div class="plan-week" data-week-panel>
        <div class="plan-header">
          <button type="button" class="ujn-icon-button" data-earlier aria-label="上一周">
            <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-chevron"/></svg>
          </button>
          <div role="status"><strong data-week-label></strong><small data-week-dates></small></div>
          <button type="button" class="ujn-icon-button" data-later aria-label="下一周">
            <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-chevron"/></svg>
          </button>
        </div>
        <div class="plan-dates" role="group" aria-label="选择日期" data-week-days></div>
        <div class="plan-jump">
          <select aria-label="选择学期和教学周" data-plan-week></select>
          <button type="button" class="plan-button" data-now>回到今天</button>
          <button type="button" class="plan-button" data-print-week hidden>打印本周</button>
        </div>
      </div>
      <div class="plan-title"><h2 data-list-label></h2><span data-total></span></div>
      <div data-events></div>
      <div data-other-days></div>
    </div>
    <div class="plan-files">
      <a href="../../school-calendar/">查看校历</a>
      <a href="../study/">找自习空档</a>
      <button type="button" data-transfer aria-haspopup="dialog">导入与备份</button>
      <button type="button" data-download aria-haspopup="dialog">
        <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-download"/></svg>导出日历
      </button>
    </div>
    <p class="plan-meta">周次与节次按<a href="../../school-calendar/">学校校历和作息表</a>计算，使用北京时间。日程保存在本浏览器。通过 LexSched 在线导入时，登录信息由第三方处理。换设备前请下载备份，导出日历时可按周、学期或日期筛选，选择提醒并生成 .ics 文件。</p>
  </section>
  <dialog class="ujn-dialog plan-edit" aria-labelledby="plan-dialog-title" data-pagefind-ignore>
    <form method="dialog" autocomplete="off">
      <header>
        <h2 id="plan-dialog-title">添加日程</h2>
        <button class="ujn-icon-button" type="button" aria-label="关闭" data-cancel><svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-close"/></svg></button>
      </header>
      <div class="plan-fields">
        <div data-edit-scope hidden>
          <div class="plan-views" role="group" aria-label="修改或删除的范围">
            <button type="button" data-scope="one" aria-pressed="true">仅本次</button>
            <button type="button" data-scope="all" aria-pressed="false">全部周次</button>
          </div>
          <p class="plan-meta" data-scope-help></p>
        </div>
        <label>名称<input name="title" maxlength="60" required placeholder="课程名、考试科目或其他事项" autofocus></label>
        <label>任课教师（选填）<input name="teacher" maxlength="80" placeholder="任课教师姓名"></label>
        <label>地点（选填）<input name="place" maxlength="80" placeholder="如十教 302，可直接查看教室"></label>
        <div class="plan-pair plan-type">
          <label>类型<select name="kind"><option value="course">课程</option><option value="exam">考试</option><option value="task">事项</option></select></label>
          <label data-rule>重复<select name="repeat"><option value="once">不重复</option><option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option></select></label>
          <label data-single>日期<input name="date" type="date" min="1900-01-01" max="2199-12-31" required></label>
        </div>
        <div data-recurring hidden>
          <div class="plan-pair">
            <label>学期<select name="term"></select></label>
            <label>星期<select name="weekday"></select></label>
          </div>
          <div class="plan-pair">
            <label>从第几周<select name="first"></select></label>
            <label>到第几周<select name="last"></select></label>
          </div>
          <p class="plan-meta" data-period role="status"></p>
          <div class="plan-weeks" data-week-picker>
            <button type="button" data-choose-weeks aria-expanded="false" aria-controls="plan-selected-weeks">自选上课周</button>
            <div id="plan-selected-weeks" hidden>
              <p class="plan-meta">点选周次即可跳过或恢复该周。</p>
              <div role="group" aria-label="保留的教学周" data-week-options></div>
              <button type="button" data-restore-weeks>恢复范围内全部周次</button>
            </div>
          </div>
        </div>
        <div class="plan-lesson">
          <label data-campus-periods hidden>按节次填时间<select name="lesson"><option value="">自定义时间</option></select></label>
          <div data-lesson-range></div>
        </div>
        <div class="plan-pair">
          <label>开始时间<input type="time" name="start" required></label>
          <label>结束时间<input type="time" name="end" required></label>
        </div>
        <div class="plan-quick" role="group" aria-label="复用常用时段" data-slots hidden></div>
        <p class="plan-preview" role="status" data-plan-preview hidden></p>
        <p role="alert" data-warning hidden></p>
      </div>
      <div class="plan-buttons">
        <button type="button" class="plan-button" data-remove hidden>删除</button>
        <button type="button" class="plan-button" data-cancel>取消</button>
        <button type="submit" class="plan-button plan-primary">保存日程</button>
      </div>
    </form>
  </dialog>
  <dialog class="ujn-dialog plan-transfer" data-transfer-dialog aria-labelledby="transfer-title" data-pagefind-ignore>
    <header>
      <h2 id="transfer-title">导入与备份</h2>
      <button class="ujn-icon-button" type="button" aria-label="关闭" data-transfer-close><svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-close"/></svg></button>
    </header>
    <div class="plan-fields" data-transfer-source>
      <div class="transfer-methods" role="group" aria-label="课表来源">
        <button type="button" data-method="lexsched" aria-pressed="false">教务导入</button>
        <button type="button" data-method="file" aria-pressed="true">表格与备份</button>
      </div>
      <label data-choose-term hidden>对应学期<select data-import-term></select></label>
      <div data-lexsched-source hidden>
        <div class="transfer-heading">
          <strong>LexSched 教务课表</strong>
          <a href="https://gitee.com/AS_hqy/LexSched" target="_blank" rel="noopener noreferrer">查看源码 ↗</a>
        </div>
        <p class="plan-meta" data-lexsched-term></p>
        <div class="lex-privacy">
          <strong>由第三方 LexSched 登录教务系统</strong>
          <p>学号和教务密码将直接发给 <b>api.lexsched.yanghx.fun</b>。公开版后端通过 HTTP 访问教务系统，调试日志含会话信息，存在泄露风险。无法确认线上服务的安全配置，建议优先使用本地文件。</p>
          <p>校园通不保存账号、密码或会话。只在你确认预览后，才将所选课程加入本机课表。</p>
        </div>
        <button type="button" data-lexsched-consent class="plan-button">已了解风险，继续到 LexSched</button>
        <div data-lexsched-login></div>
        <button type="button" data-use-file class="plan-button">使用本地文件，无需登录</button>
      </div>
      <div data-file-source>
        <div class="transfer-heading">
          <strong>批量导入课程</strong>
          <button type="button" data-template>下载模板</button>
        </div>
        <label data-choose-sheet hidden>工作表<select data-import-sheet></select></label>
        <label>粘贴表格，每行一门课
          <span class="plan-meta">课程名、星期、开始时间、结束时间、周次、重复、地点。带表头可调换列顺序，也可用“节次”一列写第 1–2 节。</span>
          <textarea rows="4" data-paste maxlength="150000" autocomplete="off" spellcheck="false" placeholder="例如  高等数学,周一,1,2,1-16,单周,十教"></textarea>
        </label>
        <p class="plan-meta" data-transfer-term></p>
        <div class="transfer-actions">
          <button type="button" class="plan-button" data-pick>选择本地文件</button>
          <input type="file" accept=".xlsx,.csv,.tsv,.txt,.json" data-file hidden>
          <button type="button" data-example>试用示例</button>
        </div>
        <p data-file-info class="plan-meta">支持 Excel / WPS 的 XLSX、UTF-8 编码的 CSV、TSV、TXT、校园通课表备份和 LexSched 课程 JSON。文件仅在本机读取，最大 8 MB。</p>
        <div class="transfer-backup">
          <strong>换设备</strong>
          <p class="plan-meta">下载全部日程的 JSON 备份，在新设备上选择该文件即可恢复。文件内含个人时间和地点。也可以<a href="../backup/">一起备份收藏与首页设置</a>。</p>
          <button type="button" class="plan-button" data-backup>下载课表备份</button>
        </div>
      </div>
    </div>
    <div class="plan-fields" data-transfer-preview hidden>
      <strong data-import-count></strong>
      <p class="plan-meta" data-import-info></p>
      <ol data-import-rows></ol>
    </div>
    <div class="transfer-footer">
      <p role="alert" data-transfer-error hidden></p>
      <div class="plan-buttons">
        <button type="button" data-transfer-close class="plan-button">取消</button>
        <button type="button" data-return class="plan-button" hidden>返回修改</button>
        <button type="button" data-read class="plan-button plan-primary">预览导入</button>
        <button type="button" data-apply class="plan-button plan-primary" hidden>确认导入</button>
      </div>
    </div>
  </dialog>
  <dialog class="ujn-dialog cal-download" aria-labelledby="export-title" data-export-dialog data-pagefind-ignore>
    <header>
      <h2 id="export-title">导出到系统日历</h2>
      <button type="button" class="ujn-icon-button" data-export-cancel aria-label="关闭导出选项"><svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-close"/></svg></button>
    </header>
    <form method="dialog" autocomplete="off">
      <div class="cal-content">
        <label>导出范围<select name="range" aria-label="导出范围"></select></label>
        <div class="cal-pair" data-custom-dates hidden>
          <label>起始日期<input type="date" name="from" min="1900-01-01" max="2199-12-31" required disabled></label>
          <label>结束日期<input type="date" name="through" min="1900-01-01" max="2199-12-31" required disabled></label>
        </div>
        <div class="cal-pair">
          <label>日程类型
            <select name="kind" aria-label="日程类型">
              <option value="">全部类型</option>
              <option value="course">仅课程</option>
              <option value="exam">仅考试</option>
              <option value="task">仅事项</option>
            </select>
          </label>
          <label>日历提醒
            <select name="reminder" aria-label="日历提醒">
              <option value="0">不设置</option>
              <option value="5">提前 5 分钟</option>
              <option value="10">提前 10 分钟</option>
              <option value="15">提前 15 分钟</option>
              <option value="30">提前 30 分钟</option>
              <option value="60">提前 1 小时</option>
            </select>
          </label>
        </div>
        <label class="cal-toggle"><input type="checkbox" name="location" checked>包含上课和活动地点</label>
        <div class="cal-preview" role="status" aria-atomic="true">
          <strong data-cal-count></strong><span data-cal-span></span>
        </div>
        <p>在手机或电脑日历中打开 .ics 文件。提醒和同步由日历应用管理。课表变动后需要重新导出，重复导入可能产生重复日程。</p>
        <p role="alert" data-cal-alert hidden></p>
      </div>
      <div class="cal-footer">
        <button type="button" data-export-cancel>取消</button>
        <button type="submit" data-export-apply>
          <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-download"/></svg>下载 .ics
        </button>
      </div>
    </form>
  </dialog>
  <dialog class="ujn-dialog plan-room" aria-labelledby="plan-room-title" data-pagefind-ignore>
    <header>
      <h2 id="plan-room-title">第10教学楼</h2>
      <button type="button" class="ujn-icon-button" aria-label="关闭楼层图" data-close-room><svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-close"/></svg></button>
    </header>
    <div class="room-board">
      <div class="room-grid" role="group" aria-label="楼层示意图"></div>
      <div class="room-info" role="status"></div>
    </div>
    <div class="room-sources">
      <span>位置以现场门牌为准。</span>
      <button type="button" data-room-origin></button>
    </div>
  </dialog>
</div>
