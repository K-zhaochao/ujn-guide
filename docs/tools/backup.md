---
title: 备份与恢复
description: 在不同浏览器、电脑和手机间迁移个人课表、收藏、置顶电话、开学清单、校区偏好、界面主题和首页入口顺序。文件只在本机处理。
hide: [toc, footer]
---

# 备份与恢复

<div class="ujn-backup" data-ujn-backup data-pagefind-ignore>
  <div class="ujn-switch" role="group" aria-label="选择备份操作">
    <button type="button" data-operation="export" aria-pressed="true" disabled>导出备份</button>
    <button type="button" id="restore" data-operation="restore" aria-pressed="false" disabled>恢复备份</button>
  </div>
  <div data-backup-ready hidden>
    <div class="backup-heading">
      <strong data-backup-title>选择要带走的记录</strong>
      <button type="button" data-backup-all>全选</button>
    </div>
    <div data-backup-empty hidden>
      <svg class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h18v4H3zM5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg>
      <strong>本机还没有可导出的记录</strong>
      <p class="backup-muted">添加日程、收藏页面或调整主题、首页入口后，就能在这里备份。</p>
      <button type="button" data-backup-start>从已有备份恢复</button>
    </div>
    <div data-backup-select hidden>
      <input type="file" data-backup-file hidden accept="application/json,.json">
      <button type="button" data-backup-pick>选择备份文件</button>
      <div>
        <strong data-backup-name>请选择校园通导出的 JSON 文件</strong>
        <p class="backup-muted">也支持从“我的课表”单独导出的备份。</p>
      </div>
    </div>
    <div class="backup-list" role="group" aria-label="需要处理的记录" data-backup-list></div>
    <div data-backup-bottom>
      <button type="button" data-backup-apply disabled>下载备份</button>
      <p class="backup-muted" data-backup-rule></p>
    </div>
  </div>
  <p role="status" aria-atomic="true" tabindex="-1" data-backup-status>正在读取本机记录…</p>
</div>

**换设备时**，在原设备下载备份，把文件传给自己的新设备，再在新设备选择“恢复备份”。同一设备的不同浏览器之间也能这样迁移。

文件只在本机处理。备份是明文，可能包含上课时间、地点、任课教师和收藏，请妥善保管。AI 密钥、试算成绩、登录信息和[离线包](offline.md)均不会导出。

[我的课表](timetable.md)　[电话大全](../phone-book/index.md)　[新生指南](../campus-life/getting-started.md)　[个人数据说明](../disclaimer.md#privacy)
