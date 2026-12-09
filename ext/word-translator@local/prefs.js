// 扩展设置界面（GNOME「扩展」App 里点齿轮打开）
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import { AI_PROVIDERS, getProvider, getProxyArgs, fetchModels } from './ai.js';

export default class WordTranslatorPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const settings = this.getSettings('org.gnome.shell.extensions.word-translator');
    let windowClosed = false;
    let fetchCancellable = null;
    let saveTimer = null;

    window.connect('close-request', () => {
      windowClosed = true;
      if (fetchCancellable) {
        fetchCancellable.cancel();
        fetchCancellable = null;
      }
      if (saveTimer) {
        GLib.source_remove(saveTimer);
        saveTimer = null;
      }
      return false;
    });

    const page = new Adw.PreferencesPage();
    window.add(page);

    // 弹窗尺寸
    const popupGroup = new Adw.PreferencesGroup({ title: '弹窗' });
    page.add(popupGroup);

    const addSizeRow = (title, key, lower, upper, step) => {
      const row = new Adw.SpinRow({
        title,
        adjustment: new Gtk.Adjustment({
          lower,
          upper,
          step_increment: step,
          value: settings.get_int(key),
        }),
      });
      row.connect('notify::value', () => {
        const v = Math.round(row.get_value());
        if (v !== settings.get_int(key)) settings.set_int(key, v);
      });
      popupGroup.add(row);
    };

    addSizeRow('宽度（px）', 'popup-width', 360, 1600, 20);
    addSizeRow('高度（px）', 'popup-height', 240, 1200, 20);

    // 翻译组
    const trGroup = new Adw.PreferencesGroup({ title: '翻译' });
    page.add(trGroup);

    const engineModes = [
      ['google', 'Google 翻译（免 key，失败降级腾讯）'],
      ['ai', 'AI 大模型翻译'],
    ];
    const engineModel = new Gtk.StringList();
    for (const [, label] of engineModes) engineModel.append(label);
    const engineRow = new Adw.ComboRow({
      title: '翻译引擎',
      subtitle: '手动选择传统翻译接口或下方配置的 AI 大模型',
      model: engineModel,
    });
    const currentMode = settings.get_string('translation-engine') || 'google';
    const modeIdx = engineModes.findIndex(([id]) => id === currentMode);
    engineRow.selected = modeIdx >= 0 ? modeIdx : 0;
    engineRow.connect('notify::selected', () => {
      const entry = engineModes[engineRow.selected];
      if (entry) settings.set_string('translation-engine', entry[0]);
    });
    trGroup.add(engineRow);

    const langRow = new Adw.ActionRow({ title: '目标语言' });
    const langCombo = new Gtk.ComboBoxText({ valign: Gtk.Align.CENTER });
    for (const [v, label] of [['zh-CN', '中文'], ['en', 'English'], ['ja', '日本語'], ['ko', '한국어']]) {
      langCombo.append(v, label);
    }
    langCombo.active_id = settings.get_string('target-lang');
    langRow.add_suffix(langCombo);
    langRow.activatable_widget = langCombo;
    langCombo.connect('changed', (c) => settings.set_string('target-lang', c.active_id || 'zh-CN'));
    trGroup.add(langRow);

    const proxyRow = new Adw.ActionRow({
      title: '代理地址',
      subtitle: '如 http://127.0.0.1:7897；留空则自动跟随 GNOME 系统代理（对 Google 和远程 AI 生效）',
    });
    const proxyEntry = new Gtk.Entry({
      text: settings.get_string('proxy'),
      valign: Gtk.Align.CENTER,
      width_chars: 26,
      placeholder_text: '留空不使用',
    });
    proxyRow.add_suffix(proxyEntry);
    proxyRow.activatable_widget = proxyEntry;
    proxyEntry.connect('changed', () => {
      if (saveTimer) GLib.source_remove(saveTimer);
      saveTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
        settings.set_string('proxy', proxyEntry.get_text().trim());
        saveTimer = null;
        return GLib.SOURCE_REMOVE;
      });
    });
    trGroup.add(proxyRow);

    // Google 官方 API key（可选）：填了改用官方接口，不会被风控
    const keyRow = new Adw.EntryRow({ title: 'Google 官方 API key（可选，留空用免费接口）' });
    keyRow.text = settings.get_string('google-api-key');
    keyRow.connect('changed', () => settings.set_string('google-api-key', keyRow.text.trim()));
    trGroup.add(keyRow);

    // AI 模型与接口组
    const aiGroup = new Adw.PreferencesGroup({
      title: 'AI 模型与接口',
      description: '支持主流大模型服务商及任意自定义 OpenAI / Anthropic / Gemini 兼容端点',
    });
    page.add(aiGroup);

    const providerModel = new Gtk.StringList();
    for (const p of AI_PROVIDERS) providerModel.append(p.label);
    const providerRow = new Adw.ComboRow({
      title: 'AI 服务商',
      model: providerModel,
    });
    let currentProviderId = settings.get_string('ai-provider') || AI_PROVIDERS[0].id;
    let provIdx = AI_PROVIDERS.findIndex((p) => p.id === currentProviderId);
    if (provIdx < 0) {
      provIdx = 0;
      currentProviderId = AI_PROVIDERS[0].id;
    }
    providerRow.selected = provIdx;
    aiGroup.add(providerRow);

    const baseUrlRow = new Adw.EntryRow({ title: 'API 地址 (Base URL)' });
    baseUrlRow.text = settings.get_string('ai-base-url');
    aiGroup.add(baseUrlRow);

    const aiKeyRow = new Adw.PasswordEntryRow({ title: 'API Key' });
    aiKeyRow.text = settings.get_string('ai-api-key');
    aiGroup.add(aiKeyRow);

    const modelRow = new Adw.EntryRow({ title: '模型 ID（可直接输入自定义模型）' });
    modelRow.text = settings.get_string('ai-model');
    aiGroup.add(modelRow);

    const fetchRow = new Adw.ActionRow({ title: '在线模型列表' });
    const fetchBtn = new Gtk.Button({
      label: '获取模型列表',
      valign: Gtk.Align.CENTER,
      css_classes: ['suggested-action'],
    });
    fetchRow.add_suffix(fetchBtn);
    aiGroup.add(fetchRow);

    const selectRow = new Adw.ActionRow({ title: '从已获取列表选择模型' });
    const modelDropDown = new Gtk.DropDown({
      valign: Gtk.Align.CENTER,
      enable_search: true,
      expression: Gtk.PropertyExpression.new(Gtk.StringObject, null, 'string'),
    });
    selectRow.add_suffix(modelDropDown);
    aiGroup.add(selectRow);

    let syncing = false;

    const refreshModelListUI = (statusText = null) => {
      const cached = settings.get_strv('ai-cached-models');
      fetchRow.subtitle = statusText !== null
        ? statusText
        : (cached.length ? `当前已缓存 ${cached.length} 个模型` : '尚未获取模型列表，点击右侧按钮获取');

      syncing = true;
      try {
        const strList = new Gtk.StringList();
        if (cached.length > 0) {
          for (const m of cached) strList.append(m);
          modelDropDown.model = strList;
          modelDropDown.sensitive = true;
          const cur = modelRow.text.trim();
          const idx = cached.indexOf(cur);
          modelDropDown.selected = idx >= 0 ? idx : Gtk.INVALID_LIST_POSITION;
        } else {
          strList.append('（请先获取模型列表）');
          modelDropDown.model = strList;
          modelDropDown.sensitive = false;
          modelDropDown.selected = 0;
        }
      } finally {
        syncing = false;
      }
    };

    refreshModelListUI();

    providerRow.connect('notify::selected', () => {
      if (syncing) return;
      const oldProvider = getProvider(currentProviderId);
      const nextProvider = AI_PROVIDERS[providerRow.selected];
      if (!nextProvider || nextProvider.id === currentProviderId) return;

      currentProviderId = nextProvider.id;
      settings.set_string('ai-provider', nextProvider.id);

      syncing = true;
      try {
        if (nextProvider.baseUrl) {
          baseUrlRow.text = nextProvider.baseUrl;
          settings.set_string('ai-base-url', nextProvider.baseUrl);
        }
        const curModel = modelRow.text.trim();
        if (!curModel || curModel === oldProvider.defaultModel) {
          modelRow.text = nextProvider.defaultModel;
          settings.set_string('ai-model', nextProvider.defaultModel);
        }
        settings.set_strv('ai-cached-models', []);
      } finally {
        syncing = false;
      }
      refreshModelListUI();
    });

    baseUrlRow.connect('changed', () => {
      if (syncing) return;
      settings.set_string('ai-base-url', baseUrlRow.text.trim());
    });

    aiKeyRow.connect('changed', () => {
      if (syncing) return;
      settings.set_string('ai-api-key', aiKeyRow.text.trim());
    });

    modelRow.connect('changed', () => {
      if (syncing) return;
      const val = modelRow.text.trim();
      settings.set_string('ai-model', val);
      const cached = settings.get_strv('ai-cached-models');
      const idx = cached.indexOf(val);
      syncing = true;
      try {
        if (idx >= 0) {
          modelDropDown.selected = idx;
        } else if (cached.length > 0) {
          modelDropDown.selected = Gtk.INVALID_LIST_POSITION;
        }
      } finally {
        syncing = false;
      }
    });

    modelDropDown.connect('notify::selected', () => {
      if (syncing || !modelDropDown.sensitive) return;
      const item = modelDropDown.selected_item;
      const picked = item ? item.get_string() : '';
      if (!picked) return;
      syncing = true;
      try {
        modelRow.text = picked;
        settings.set_string('ai-model', picked);
      } finally {
        syncing = false;
      }
    });

    fetchBtn.connect('clicked', async () => {
      if (fetchCancellable) {
        fetchCancellable.cancel();
        fetchCancellable = null;
      }
      const cancellable = new Gio.Cancellable();
      fetchCancellable = cancellable;

      fetchBtn.sensitive = false;
      fetchRow.subtitle = '正在获取模型列表…';

      const providerId = settings.get_string('ai-provider') || AI_PROVIDERS[0].id;
      const baseUrl = baseUrlRow.text.trim();
      const apiKey = aiKeyRow.text.trim();

      try {
        const models = await fetchModels({
          providerId,
          baseUrl,
          apiKey,
          proxyArgs: getProxyArgs(settings, baseUrl),
          cancellable,
        });
        if (windowClosed || cancellable.is_cancelled()) return;

        settings.set_strv('ai-cached-models', models);
        if (!models.length) {
          refreshModelListUI('接口未返回可用模型');
          return;
        }

        if (!modelRow.text.trim()) {
          const defModel = getProvider(providerId).defaultModel;
          const chosen = models.includes(defModel) ? defModel : models[0];
          syncing = true;
          try {
            modelRow.text = chosen;
            settings.set_string('ai-model', chosen);
          } finally {
            syncing = false;
          }
        }
        refreshModelListUI();
      } catch (e) {
        if (windowClosed || cancellable.is_cancelled()) return;
        fetchRow.subtitle = `获取失败：${e.message}`;
      } finally {
        if (fetchCancellable === cancellable) fetchCancellable = null;
        if (!windowClosed) fetchBtn.sensitive = true;
      }
    });

    // 快捷键组：点击输入框后直接按组合键捕获
    const hkGroup = new Adw.PreferencesGroup({
      title: '快捷键',
      description: '点击输入框后直接按下组合键，立即生效',
    });
    page.add(hkGroup);

    const hkRow = new Adw.ActionRow({ title: '翻译选中文本', subtitle: '点击按钮后直接按下组合键，Esc 取消' });
    const current = () => settings.get_strv('translate-shortcut').join(' ') || '未设置';
    const hkButton = new Gtk.Button({ label: current(), valign: Gtk.Align.CENTER });
    hkRow.add_suffix(hkButton);
    hkGroup.add(hkRow);

    let capturing = false;
    let candidate = null;
    hkButton.connect('clicked', () => {
      capturing = true;
      candidate = null;
      hkButton.label = '请按下组合键…';
    });

    const controller = new Gtk.EventControllerKey();
    controller.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    window.add_controller(controller);

    controller.connect('key-pressed', (_c, keyval, _keycode, state) => {
      if (!capturing) return false;
      const accel = Gtk.accelerator_name(keyval, state);
      if (/^<(Control|Alt|Super|Shift)/.test(accel)) {
        candidate = accel; // 候选，松开时保存
        hkButton.label = accel + '（松开以确认）';
        return true;
      }
      if (keyval === Gdk.KEY_Escape) {
        capturing = false;
        candidate = null;
        hkButton.label = current();
      }
      return true; // 无修饰键的单键吞掉
    });

    controller.connect('key-released', (_c, keyval, _keycode, state) => {
      if (!capturing || !candidate) return false;
      const accel = Gtk.accelerator_name(keyval, state);
      if (accel === candidate) {
        settings.set_strv('translate-shortcut', [candidate]);
        hkButton.label = candidate;
        capturing = false;
        candidate = null;
        return true;
      }
      return false;
    });
  }
}
