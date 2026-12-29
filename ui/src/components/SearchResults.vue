<script setup>
import { ElButton, ElIcon } from 'element-plus';
import { Position } from '@element-plus/icons-vue';
defineProps({ state: Object });
</script>

<template>
  <li v-if="state.direct.length" class="md-search-result__item ujn-search-direct">
    <a v-for="(shortcut, i) in state.direct" :key="i" class="md-search-result__link" :href="shortcut.url"
       :target="shortcut.external ? '_blank' : undefined" :rel="shortcut.external ? 'noopener noreferrer' : undefined"
       :aria-label="shortcut.external ? shortcut.label + ' ' + shortcut.title + '，在新标签页打开' : undefined">
      <span>{{ shortcut.label }}</span>{{ shortcut.title }}{{ shortcut.external ? ' ↗' : '' }}
    </a>
  </li>
  <li v-for="(row, index) in state.rows" :key="index" class="md-search-result__item">
    <a class="md-search-result__link" :href="row.href">
      <article class="md-search-result__article md-search-result__article--document">
        <span v-if="row.section" class="ujn-search-section">{{ row.section }}</span>
        <h1 class="md-search-result__title"><span v-if="row.decoration" aria-hidden="true" class="ujn-ornament">{{ row.decoration }}</span>{{ row.title }}</h1>
        <p v-if="row.pieces.length" class="md-search-result__teaser">
          <template v-for="(piece, i) in row.pieces" :key="i">
            <mark v-if="piece.highlight">{{ piece.text }}</mark>
            <template v-else>{{ piece.text }}</template>
          </template>
        </p>
      </article>
    </a>
    <div v-if="row.parts.length" class="campus-result-sections">
      <a v-for="part in row.parts" :key="part.url" :href="part.url" :title="part.original || part.title">
        <ElIcon aria-hidden="true"><Position /></ElIcon>
        <span>{{ part.title }}</span>
      </a>
    </div>
  </li>
  <li v-if="state.remaining" class="md-search-result__item">
    <ElButton id="pagefind-search-more" text class="md-search-result__link ujn-pill"
              :disabled="state.busy" @click="state.next()">
      {{ state.busy ? '加载中…' : '加载更多（剩余 ' + state.remaining + ' 条）' }}
    </ElButton>
  </li>
</template>

<style>
.md-search .campus-result-sections {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  padding: 0 .95rem .5rem;
  gap: .3rem;
}
.md-search .campus-result-sections a {
  display: inline-flex;
  flex: 0 1 auto;
  max-width: 100%;
  min-width: 0;
  min-height: 36px;
  align-items: center;
  gap: .28rem;
  color: var(--ujn-action);
  border-radius: var(--ujn-field);
  background: var(--ujn-soft);
  padding: .22rem .5rem;
  font: 550 .66rem/1.55 var(--ujn-ui-font);
}
.md-search .campus-result-sections .el-icon { flex: none; }
.md-search .campus-result-sections span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.md-search .campus-result-sections a:hover { box-shadow: inset 0 0 0 1px var(--ujn-action); }
.md-search .md-search-result__item:has(.campus-result-sections) {
  border-bottom: 1px solid var(--ujn-border);
}
.md-search-result__list .md-search-result__item:has(.campus-result-sections) > a.md-search-result__link {
  border-bottom: 0;
  padding-bottom: .38rem;
}
</style>
