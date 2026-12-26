import 'element-plus/theme-chalk/base.css';
import 'element-plus/theme-chalk/el-icon.css';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-input.css';
import './styles/theme.css';
import { enhance, linkData, releaseDetached } from './runtime.js';
import TopNavigation from './components/TopNavigation.vue';
import MobileDock from './components/MobileDock.vue';
import ContextToolbar from './components/ContextToolbar.vue';
import SavedPanel from './components/SavedPanel.vue';

export function mountShell(page, saved, personal) {
  releaseDetached();
  if (!page.isConnected) return false;
  const top = document.querySelector('.md-header .md-tabs .md-grid');
  if (top) enhance(top, TopNavigation, { links: linkData(top, 'a.md-tabs__link') });
  const dock = document.querySelector('.ujn-dock');
  if (dock) enhance(dock, MobileDock, { links: linkData(dock, ':scope > a'), saved });
  const context = page.querySelector('.ujn-context');
  if (context) {
    const preferences = personal.records('reader-v1', item => ['normal', 'large', 'larger'].includes(item?.size)
      && typeof item.loose === 'boolean');
    enhance(context, ContextToolbar, { links: linkData(context, ':scope > a'), saved, page, preferences });
  }
  const dialog = document.getElementById('ujn-saved');
  if (dialog && !dialog.open) enhance(dialog.querySelector('.ujn-saved__body'), SavedPanel, { saved, dialog });
  saved.bindPage();
  return true;
}
