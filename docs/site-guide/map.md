---
title: 校区地图
description: 在主校区和舜耕校区示意图上找教学楼、公寓、图书馆、快递站、运动场和食堂，查看地点实拍。
hide: [toc, footer]
---

# 校区地图

<div class="ujn-map" data-campus-map>
  <p data-map-state role="status">正在载入校园示意图，也可直接查看下方原图。</p>
  <div data-map-interactive hidden data-pagefind-ignore>
    <div class="map-toolbar">
      <div class="ujn-switch" role="group" aria-label="选择校区">
        <button id="main" type="button" data-campus="main" aria-pressed="true">主校区</button>
        <button id="shungeng" type="button" data-campus="shungeng" aria-pressed="false">舜耕校区</button>
      </div>
      <div class="ujn-finder__field" role="search">
        <input type="search" maxlength="64" autocomplete="off" enterkeyhint="search" placeholder="在校区里找，如十教、学12" aria-label="搜索当前校区地点">
        <button type="button" data-map-clear aria-label="清除地图搜索" hidden>×</button>
      </div>
    </div>
    <p class="map-count" role="status" data-map-count hidden></p>
    <div class="map-frame">
      <div class="map-viewport" tabindex="0" role="region" aria-label="校园示意图，可拖动或使用方向键平移。下方有地点列表。">
        <div class="map-layer"></div>
      </div>
      <div class="map-zoom" role="group" aria-label="控制地图">
        <button type="button" data-zoom="in" aria-label="放大地图">+</button>
        <button type="button" data-zoom="out" aria-label="缩小地图">−</button>
        <button type="button" data-zoom="fit" aria-label="查看全图">全图</button>
      </div>
      <button type="button" data-center title="回到所选地点" aria-label="回到所选地点">
        <svg class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="2"/></svg>
      </button>
    </div>
    <div class="map-current">
      <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-place"/></svg>
      <span role="status" data-map-current></span>
      <a data-map-detail><span>看实拍</span><svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-chevron"/></svg></a>
    </div>
    <div class="map-groups" role="group" aria-label="按类别找地点"></div>
    <div class="map-results" role="group" aria-label="地点列表"></div>
  </div>
  <p class="map-note">地图根据校园通原图绘制，仅供辨认相对位置。道路和出入口以现场为准。</p>
  <div class="map-originals">
    <a href="../../assets/images/地点通/济大主校区建筑/主校区地图.webp" target="_blank" rel="noopener">主校区原图 ↗</a>
    <a href="../../assets/images/地点通/济大舜耕校区建筑/舜耕校区地图.webp" target="_blank" rel="noopener">舜耕校区原图 ↗</a>
    <a href="https://www.ujn.edu.cn/info/1551/312102.htm" target="_blank" rel="noopener noreferrer">学校官网地图 ↗</a>
    <a href="../">更多地点</a>
  </div>
</div>
