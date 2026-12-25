import './style.css';
import {
  createIcons,
  SlidersHorizontal,
  Check,
  Link,
  ArrowRight,
  FileText,
  AlignLeft,
  Eye,
  Send,
  Edit3
} from 'lucide';

const APP_ICONS = {
  SlidersHorizontal,
  Check,
  Link,
  ArrowRight,
  FileText,
  AlignLeft,
  Eye,
  Send,
  Edit3
};

function renderIcons(root) {
  createIcons({ icons: APP_ICONS, ...(root ? { root } : {}) });
}

// ── Telegram WebApp Init ──────────────────────────────────────────
function getTg() {
  return window.Telegram?.WebApp || null;
}

function getInitData() {
  const tgNow = getTg();
  return tgNow?.initData || '';
}

const tg = getTg();

if (tg) {
  try {
    tg.ready();
    tg.expand();
  } catch (e) {}
}

// ── i18n Dictionary ──────────────────────────────────────────────
const APP_TRANSLATIONS = {
  en: {
    app_title: 'Dump Assistant — Admin',
    user_status_loading: 'Loading...',
    user_status_admin: 'Admin',
    user_status_tg_app: 'Telegram Mini App',
    user_status_browser: 'Browser mode',
    user_name_browser: 'Dump Assistant',
    channel_connected: 'Channel: ···',
    channel_not_connected: 'No channel connected',
    status_online: 'Online',
    stat_requests: 'Requests',
    stat_requests_unit: '',
    stat_tokens: 'Tokens',
    toggle_autoreply_title: 'Auto-replies',
    toggle_autoreply_desc: 'Replies in channel comments',
    sec_ai_settings: 'Models & limits',
    field_provider: 'Provider',
    field_model: 'Chat & comments model',
    field_post_model: 'Posts & articles model',
    field_thinking_level: 'Thinking level',
    field_max_chars: 'Max characters',
    field_cooldown: 'Cooldown (sec)',
    btn_save_settings: 'Save',
    btn_saving: 'Saving...',
    toast_settings_saved: 'Saved',
    sec_post_from_link: 'Post from link',
    btn_generate_link: 'Draft',
    sec_post_editor: 'Editor',
    placeholder_post_draft: 'Post text...',
    placeholder_post_url: 'https://example.com/article',
    placeholder_custom_model: 'Enter model ID...',
    btn_reformat: 'Format',
    btn_reformatting: 'Formatting...',
    toast_reformatted: 'Formatted',
    btn_preview: 'Preview',
    label_telegram_preview: 'Preview',
    btn_publish: 'Publish',
    btn_publishing: 'Publishing...',
    toast_published: 'Published',
    confirm_publish: 'Publish this post to the channel now?',
    toast_post_empty: 'Post text is empty',
    toast_enter_url: 'Enter a link',
    toast_write_draft: 'Write a draft first',
    toast_post_generated: 'Draft ready',
    nav_dashboard: 'Settings',
    nav_composer: 'Composer',
    provider_gemini: 'Google Gemini',
    provider_openai: 'OpenAI / xAI / OpenRouter',
    provider_ollama: 'Ollama (local)',
    thinking_default: 'Model default',
    thinking_minimal: 'minimal — fastest',
    thinking_low: 'low',
    thinking_medium: 'medium — balanced',
    thinking_high: 'high — max quality',
    thinking_xhigh: 'xhigh'
  },
  ru: {
    app_title: 'Dump Assistant — Управление',
    user_status_loading: 'Загрузка...',
    user_status_admin: 'Администратор',
    user_status_tg_app: 'Telegram Mini App',
    user_status_browser: 'Браузер',
    user_name_browser: 'Dump Assistant',
    channel_connected: 'Канал: ···',
    channel_not_connected: 'Канал не подключён',
    status_online: 'Online',
    stat_requests: 'Запросы',
    stat_requests_unit: '',
    stat_tokens: 'Токены',
    toggle_autoreply_title: 'Автоответы',
    toggle_autoreply_desc: 'Ответы в комментариях под постами',
    sec_ai_settings: 'Модели и лимиты',
    field_provider: 'Провайдер',
    field_model: 'Модель для чата и комментариев',
    field_post_model: 'Модель для постов и статей',
    field_thinking_level: 'Thinking level',
    field_max_chars: 'Лимит символов',
    field_cooldown: 'Кулдаун (сек)',
    btn_save_settings: 'Сохранить',
    btn_saving: 'Сохраняю...',
    toast_settings_saved: 'Сохранено',
    sec_post_from_link: 'Пост из ссылки',
    btn_generate_link: 'Собрать',
    sec_post_editor: 'Редактор',
    placeholder_post_draft: 'Текст поста...',
    placeholder_post_url: 'https://example.com/article',
    placeholder_custom_model: 'Введите ID модели...',
    btn_reformat: 'Разметить',
    btn_reformatting: 'Форматирую...',
    toast_reformatted: 'Готово',
    btn_preview: 'Превью',
    label_telegram_preview: 'Предпросмотр',
    btn_publish: 'Опубликовать',
    btn_publishing: 'Публикую...',
    toast_published: 'Опубликовано',
    confirm_publish: 'Опубликовать этот пост в канал прямо сейчас?',
    toast_post_empty: 'Текст поста пуст',
    toast_enter_url: 'Введите ссылку',
    toast_write_draft: 'Сначала напишите черновик',
    toast_post_generated: 'Черновик готов',
    nav_dashboard: 'Управление',
    nav_composer: 'Постинг',
    provider_gemini: 'Google Gemini',
    provider_openai: 'OpenAI / xAI / OpenRouter',
    provider_ollama: 'Ollama (локально)',
    thinking_default: 'По умолчанию модели',
    thinking_minimal: 'minimal — быстрее всего',
    thinking_low: 'low',
    thinking_medium: 'medium — баланс',
    thinking_high: 'high — максимум качества',
    thinking_xhigh: 'xhigh'
  }
};

function safeGetStorage(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

let currentAppLang = safeGetStorage('app_lang', 'ru');

const GEMINI_CHAT_PRESETS = {
  en: [
    { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (fast)' },
    { value: 'gemini-flash-lite-latest', label: 'gemini-flash-lite-latest' },
    { value: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
    { value: 'gemini-helium', label: 'gemini-helium' },
    { value: '__custom__', label: 'Custom model ID...' }
  ],
  ru: [
    { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (быстрая)' },
    { value: 'gemini-flash-lite-latest', label: 'gemini-flash-lite-latest' },
    { value: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
    { value: 'gemini-helium', label: 'gemini-helium' },
    { value: '__custom__', label: 'Свой ID модели...' }
  ]
};

const GEMINI_POST_PRESETS = {
  en: [
    { value: 'gemini-helium', label: 'gemini-helium (recommended)' },
    { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' },
    { value: 'gemini-4-neon', label: 'gemini-4-neon' },
    { value: 'gemini-4-carbon', label: 'gemini-4-carbon' },
    { value: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
    { value: '__custom__', label: 'Custom model ID...' }
  ],
  ru: [
    { value: 'gemini-helium', label: 'gemini-helium (рекомендуется)' },
    { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' },
    { value: 'gemini-4-neon', label: 'gemini-4-neon' },
    { value: 'gemini-4-carbon', label: 'gemini-4-carbon' },
    { value: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
    { value: '__custom__', label: 'Свой ID модели...' }
  ]
};

const MODEL_PRESETS = {
  en: {
    gemini: GEMINI_CHAT_PRESETS.en,
    openai: [
      { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
      { value: 'gpt-4.1', label: 'gpt-4.1' },
      { value: 'gpt-4o-mini', label: 'gpt-4o-mini' },
      { value: 'grok-3-mini', label: 'grok-3-mini (xAI)' },
      { value: 'deepseek/deepseek-r1:free', label: 'deepseek-r1:free (OpenRouter)' },
      { value: '__custom__', label: 'Custom model ID...' }
    ],
    ollama: [
      { value: 'qwen2.5:3b-instruct', label: 'qwen2.5:3b-instruct' },
      { value: 'qwen2.5:7b-instruct', label: 'qwen2.5:7b-instruct' },
      { value: 'llama3.2:3b', label: 'llama3.2:3b' },
      { value: 'deepseek-r1:1.5b', label: 'deepseek-r1:1.5b' },
      { value: '__custom__', label: 'Custom model ID...' }
    ]
  },
  ru: {
    gemini: GEMINI_CHAT_PRESETS.ru,
    openai: [
      { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
      { value: 'gpt-4.1', label: 'gpt-4.1' },
      { value: 'gpt-4o-mini', label: 'gpt-4o-mini' },
      { value: 'grok-3-mini', label: 'grok-3-mini (xAI)' },
      { value: 'deepseek/deepseek-r1:free', label: 'deepseek-r1:free (OpenRouter)' },
      { value: '__custom__', label: 'Свой ID модели...' }
    ],
    ollama: [
      { value: 'qwen2.5:3b-instruct', label: 'qwen2.5:3b-instruct' },
      { value: 'qwen2.5:7b-instruct', label: 'qwen2.5:7b-instruct' },
      { value: 'llama3.2:3b', label: 'llama3.2:3b' },
      { value: 'deepseek-r1:1.5b', label: 'deepseek-r1:1.5b' },
      { value: '__custom__', label: 'Свой ID модели...' }
    ]
  }
};

function t(key) {
  return APP_TRANSLATIONS[currentAppLang]?.[key] || APP_TRANSLATIONS.en[key] || key;
}

// ── API ───────────────────────────────────────────────────────────
const API_BASE = '/api';

let providerModels = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4.1-mini',
  ollama: 'qwen2.5:3b-instruct'
};

function renderPresetSelect(selectEl, customInputEl, presets, currentValue) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  let isPreset = false;

  presets.forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    selectEl.appendChild(opt);
    if (item.value === currentValue) isPreset = true;
  });

  if (isPreset) {
    selectEl.value = currentValue;
    if (customInputEl) {
      customInputEl.style.display = 'none';
      customInputEl.value = '';
    }
  } else if (currentValue) {
    selectEl.value = '__custom__';
    if (customInputEl) {
      customInputEl.style.display = 'block';
      customInputEl.value = currentValue;
    }
  } else {
    selectEl.value = presets[0]?.value || '';
    if (customInputEl) {
      customInputEl.style.display = 'none';
      customInputEl.value = '';
    }
  }
}

function renderModelDropdown(provider, currentModelValue) {
  const presetsByLang = MODEL_PRESETS[currentAppLang] || MODEL_PRESETS.ru;
  renderPresetSelect(elSelectModel, elInputModelCustom, presetsByLang[provider] || [], currentModelValue);
  if (elGeminiPostSettings) {
    elGeminiPostSettings.style.display = provider === 'gemini' ? 'block' : 'none';
  }
}

function renderPostModelDropdown(currentPostModelValue) {
  const presets = GEMINI_POST_PRESETS[currentAppLang] || GEMINI_POST_PRESETS.ru;
  renderPresetSelect(elSelectPostModel, elInputPostModelCustom, presets, currentPostModelValue);
}

function getSelectValue(selectEl, customInputEl) {
  if (!selectEl) return '';
  if (selectEl.value === '__custom__') {
    return customInputEl ? customInputEl.value.trim() : '';
  }
  return selectEl.value;
}

function getActiveModelValue() {
  return getSelectValue(elSelectModel, elInputModelCustom);
}

function getActivePostModelValue() {
  return getSelectValue(elSelectPostModel, elInputPostModelCustom);
}

function applyAppTranslations() {
  const dict = APP_TRANSLATIONS[currentAppLang] || APP_TRANSLATIONS.ru;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key] !== undefined) el.textContent = dict[key];
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (dict[key]) el.placeholder = dict[key];
  });

  if (elAppLangToggle) {
    elAppLangToggle.textContent = currentAppLang === 'en' ? 'RU' : 'EN';
  }

  document.title = t('app_title');
  document.documentElement.lang = currentAppLang;

  if (elSelectProvider) {
    const geminiOpt = elSelectProvider.querySelector('option[value="gemini"]');
    const openaiOpt = elSelectProvider.querySelector('option[value="openai"]');
    const ollamaOpt = elSelectProvider.querySelector('option[value="ollama"]');
    if (geminiOpt) geminiOpt.textContent = t('provider_gemini');
    if (openaiOpt) openaiOpt.textContent = t('provider_openai');
    if (ollamaOpt) ollamaOpt.textContent = t('provider_ollama');
  }

  if (elSelectThinkingLevel) {
    const map = {
      '': 'thinking_default',
      minimal: 'thinking_minimal',
      low: 'thinking_low',
      medium: 'thinking_medium',
      high: 'thinking_high',
      xhigh: 'thinking_xhigh'
    };
    Array.from(elSelectThinkingLevel.options).forEach((opt) => {
      if (map[opt.value]) opt.textContent = t(map[opt.value]);
    });
  }

  if (elSelectProvider) {
    renderModelDropdown(elSelectProvider.value, getActiveModelValue());
  }
  renderPostModelDropdown(getActivePostModelValue() || 'gemini-helium');
  initUserInfo();
  if (!getTg()?.initDataUnsafe?.user && lastHasChannel !== null) {
    elUserStatus.textContent = lastHasChannel
      ? `${t('channel_connected')}${lastChannelLabel}`
      : t('channel_not_connected');
  }
}

async function apiRequest(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-Telegram-Init-Data': getInitData(),
    ...options.headers
  };

  try {
    const response = await fetch(url, { ...options, headers });
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json()
      : { error: `Server error (${response.status})` };
    if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
    return data;
  } catch (error) {
    console.error(`API Error (${path}):`, error);
    showToast(error.message || 'Request failed', 'error');
    throw error;
  }
}

// ── DOM refs ──────────────────────────────────────────────────────
const elUserAvatar   = document.getElementById('user-avatar');
const elUserName     = document.getElementById('user-name');
const elUserStatus   = document.getElementById('user-status');

const elStatRequests = document.getElementById('stat-requests');
const elStatTokens   = document.getElementById('stat-tokens');
const elStatTokensUnit = document.getElementById('stat-tokens-unit');

const elToggleAutoReply     = document.getElementById('toggle-autoreply');
const elSelectProvider      = document.getElementById('select-provider');
const elSelectModel         = document.getElementById('select-model');
const elInputModelCustom    = document.getElementById('input-model-custom');
const elGeminiPostSettings  = document.getElementById('gemini-post-settings');
const elSelectPostModel     = document.getElementById('select-post-model');
const elInputPostModelCustom= document.getElementById('input-post-model-custom');
const elSelectThinkingLevel = document.getElementById('select-thinking-level');
const elInputMaxChars       = document.getElementById('input-max-chars');
const elInputCooldown       = document.getElementById('input-cooldown');
const elBtnSaveSettings     = document.getElementById('btn-save-settings');

const elInputPostUrl   = document.getElementById('input-post-url');
const elBtnGenerateLink= document.getElementById('btn-generate-link');
const elTextareaPost   = document.getElementById('textarea-post');
const elBtnReformat    = document.getElementById('btn-reformat');
const elBtnPreview     = document.getElementById('btn-preview');
const elPreviewContainer = document.getElementById('preview-container');
const elPreviewBox     = document.getElementById('preview-box');
const elBtnPublish     = document.getElementById('btn-publish');

const elNavDashboard  = document.getElementById('nav-dashboard');
const elNavComposer   = document.getElementById('nav-composer');
const elSecDashboard  = document.getElementById('section-dashboard');
const elSecComposer   = document.getElementById('section-composer');

const elToast     = document.getElementById('toast');
const elToastText = document.getElementById('toast-text');
const elAppLangToggle = document.getElementById('app-lang-toggle');

// ── Toast ─────────────────────────────────────────────────────────
let toastTimer = null;
function showToast(text, type = 'info') {
  elToastText.textContent = text;
  elToast.className = `toast ${type} show`;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elToast.classList.remove('show');
  }, 2800);

  try {
    if (tg?.HapticFeedback) {
      if (type === 'success') tg.HapticFeedback.notificationOccurred('success');
      else if (type === 'error') tg.HapticFeedback.notificationOccurred('error');
      else tg.HapticFeedback.impactOccurred('light');
    }
  } catch {}
}

// ── User info ─────────────────────────────────────────────────────
function initUserInfo() {
  const tgNow = getTg();

  if (tgNow && tgNow.initDataUnsafe?.user) {
    const user = tgNow.initDataUnsafe.user;
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ');
    elUserName.textContent = fullName || t('user_status_admin');
    elUserStatus.textContent = user.username ? `@${user.username}` : `ID: ${user.id}`;
    elUserAvatar.textContent = (user.first_name || 'A').charAt(0).toUpperCase();
    if (!tg) { tgNow.ready(); tgNow.expand(); }
  } else if (tgNow) {
    elUserName.textContent = t('user_status_admin');
    elUserStatus.textContent = t('user_status_tg_app');
    elUserAvatar.textContent = 'A';
  } else {
    elUserName.textContent = t('user_name_browser');
    elUserStatus.textContent = t('user_status_browser');
    elUserAvatar.textContent = 'D';
  }
}

// ── Load status ───────────────────────────────────────────────────
let lastChannelLabel = '';
let lastHasChannel = null;

async function loadStatus() {
  try {
    const data = await apiRequest('/status');

    const requests = data.usage?.requests ?? 0;
    const totalTokens = data.usage?.totalTokens ?? 0;

    elStatRequests.textContent = requests;

    if (totalTokens >= 1000) {
      elStatTokens.textContent = (totalTokens / 1000).toFixed(1);
      elStatTokensUnit.textContent = 'k';
    } else {
      elStatTokens.textContent = totalTokens;
      elStatTokensUnit.textContent = '';
    }

    elToggleAutoReply.checked = Boolean(data.autoReplyEnabled);
    elSelectProvider.value    = data.llmProvider || 'gemini';

    if (data.models) {
      providerModels = data.models;
    }
    const currentModel = data.activeLlmModel || providerModels[elSelectProvider.value];
    renderModelDropdown(elSelectProvider.value, currentModel);

    renderPostModelDropdown(data.geminiPostModel || 'gemini-helium');
    if (elSelectThinkingLevel) {
      elSelectThinkingLevel.value = data.geminiPostThinkingLevel || '';
    }

    elInputMaxChars.value = data.maxReplyChars ?? '';
    elInputCooldown.value = data.threadCooldownMs !== undefined ? Math.round(data.threadCooldownMs / 1000) : '';

    const tgNow = getTg();
    if (!tgNow?.initDataUnsafe?.user && data.user) {
      const u = data.user;
      if (u.username && u.username !== 'dev_admin') {
        elUserName.textContent = u.first_name || u.username || t('user_status_admin');
        elUserAvatar.textContent = (u.first_name || u.username || 'A').charAt(0).toUpperCase();
      }
    }

    const channelSuffix = data.hasChannel
      ? `${t('channel_connected')}${String(data.channelChatId).slice(-4)}`
      : t('channel_not_connected');
    lastHasChannel = Boolean(data.hasChannel);
    lastChannelLabel = data.hasChannel ? String(data.channelChatId).slice(-4) : '';

    const tgUser = getTg()?.initDataUnsafe?.user;
    if (!tgUser) {
      elUserStatus.textContent = channelSuffix;
    }
  } catch (err) {
    // Handled inside apiRequest
  }
}

// ── Save settings ─────────────────────────────────────────────────
async function saveSettings() {
  const modelVal = getActiveModelValue();
  if (!modelVal) {
    showToast(t('placeholder_custom_model'), 'error');
    return;
  }
  const maxCharsVal = Number(elInputMaxChars.value);
  const cooldownSecVal = Number(elInputCooldown.value);
  const payload = {
    autoReplyEnabled: elToggleAutoReply.checked,
    llmProvider:      elSelectProvider.value,
    activeLlmModel:   modelVal
  };
  if (elInputMaxChars.value.trim() !== '' && Number.isInteger(maxCharsVal)) {
    payload.maxReplyChars = maxCharsVal;
  }
  if (elInputCooldown.value.trim() !== '' && Number.isFinite(cooldownSecVal)) {
    payload.threadCooldownMs = Math.round(cooldownSecVal * 1000);
  }

  if (elSelectProvider.value === 'gemini') {
    const postModelVal = getActivePostModelValue();
    if (postModelVal) payload.geminiPostModel = postModelVal;
    if (elSelectThinkingLevel) payload.geminiPostThinkingLevel = elSelectThinkingLevel.value;
  }

  setLoading(elBtnSaveSettings, true, t('btn_saving'));

  try {
    const res = await apiRequest('/settings', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      showToast(t('toast_settings_saved'), 'success');
      providerModels[elSelectProvider.value] = modelVal;
    }
  } catch {
    // Error toast is already displayed by apiRequest
  } finally {
    setLoading(elBtnSaveSettings, false, t('btn_save_settings'), 'check');
  }
}

// ── Generate post from URL ────────────────────────────────────────
async function generatePostFromLink() {
  const url = elInputPostUrl.value.trim();
  if (!url) { showToast(t('toast_enter_url'), 'error'); return; }

  setLoading(elBtnGenerateLink, true, '...');

  try {
    const res = await apiRequest('/generate-post', {
      method: 'POST',
      body: JSON.stringify({ url })
    });
    if (res.generated) {
      elTextareaPost.value = res.generated;
      showToast(t('toast_post_generated'), 'success');
      renderPreview(res.generated);
      loadStatus();
    }
  } catch {
    // Error toast is already displayed by apiRequest
  } finally {
    setLoading(elBtnGenerateLink, false, t('btn_generate_link'), 'arrow-right');
  }
}

// ── Reformat post ─────────────────────────────────────────────────
async function reformatPost() {
  const text = elTextareaPost.value.trim();
  if (!text) { showToast(t('toast_write_draft'), 'error'); return; }

  setLoading(elBtnReformat, true, t('btn_reformatting'));

  try {
    const res = await apiRequest('/reformat-post', {
      method: 'POST',
      body: JSON.stringify({ text })
    });
    if (res.reformatted) {
      elTextareaPost.value = res.reformatted;
      showToast(t('toast_reformatted'), 'success');
      renderPreview(res.reformatted);
      loadStatus();
    }
  } catch {
    // Error toast is already displayed by apiRequest
  } finally {
    setLoading(elBtnReformat, false, t('btn_reformat'), 'align-left');
  }
}

// ── Publish ───────────────────────────────────────────────────────
async function publishPost() {
  const text = elTextareaPost.value.trim();
  if (!text) { showToast(t('toast_post_empty'), 'error'); return; }

  const doPublish = async () => {
    setLoading(elBtnPublish, true, t('btn_publishing'));
    try {
      const res = await apiRequest('/publish', {
        method: 'POST',
        body: JSON.stringify({ text })
      });
      if (res.ok) {
        showToast(t('toast_published'), 'success');
        elTextareaPost.value = '';
        elPreviewContainer.style.display = 'none';
        if (tg?.openTelegramLink && res.postLink) tg.openTelegramLink(res.postLink);
      }
    } catch {
      // Error toast is already displayed by apiRequest
    } finally {
      setLoading(elBtnPublish, false, t('btn_publish'), 'send');
    }
  };

  if (tg?.showConfirm) {
    tg.showConfirm(t('confirm_publish'), (ok) => { if (ok) doPublish(); });
  } else {
    if (confirm(t('confirm_publish'))) doPublish();
  }
}

// ── Preview ───────────────────────────────────────────────────────
function renderPreview(text) {
  if (!text?.trim()) { elPreviewContainer.style.display = 'none'; return; }
  elPreviewBox.innerHTML = markdownToHtml(text);
  elPreviewContainer.style.display = 'block';
  elPreviewContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function markdownToHtml(md) {
  let html = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Protect fenced code blocks before inline formatting
  const fencedBlocks = [];
  html = html.replace(/```(?:[a-zA-Z0-9_-]+)?\n([\s\S]*?)```/g, (_, code) => {
    const placeholder = `\u0000PRE${fencedBlocks.length}\u0000`;
    fencedBlocks.push(
      `<pre style="background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.08);border-radius:6px;padding:8px 10px;overflow-x:auto;font-size:12px;margin:6px 0;"><code>${code.trimEnd()}</code></pre>`
    );
    return placeholder;
  });

  // Protect inline code spans first so underscores/asterisks inside code are never mangled
  const codes = [];
  html = html.replace(/`([^`]+)`/g, (_, code) => {
    const placeholder = `\u0000CODE${codes.length}\u0000`;
    codes.push(`<code style="background:rgba(0,0,0,0.3);border-radius:4px;padding:1px 5px;font-size:12.5px;">${code}</code>`);
    return placeholder;
  });

  // Protect links with underscore-free placeholders
  const links = [];
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, text, url) => {
    const trimmedUrl = url.trim();
    const lowerUrl = trimmedUrl.toLowerCase();
    const isSafe = lowerUrl.startsWith('http://') || lowerUrl.startsWith('https://');
    const safeHref = isSafe
      ? trimmedUrl
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
      : '#';
    const placeholder = `\u0000LINK${links.length}\u0000`;
    links.push(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;text-decoration:underline;">${text}</a>`);
    return placeholder;
  });

  html = html.replace(/^(?:\*\*&gt;|&gt;)\s?(.+)$/gm, '<div style="border-left:2px solid #52525b;padding-left:8px;color:#d4d4d8;margin:2px 0;">$1</div>');
  html = html.replace(/^###\s+(.+)$/gm, '<strong>$1</strong>');
  html = html.replace(/^##\s+(.+)$/gm, '<strong>$1</strong>');
  html = html.replace(/^#\s+(.+)$/gm, '<strong>$1</strong>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  html = html.replace(/__([^_]+)__/g, '<b>$1</b>');
  html = html.replace(/\*([^*]+)\*/g, '<i>$1</i>');
  html = html.replace(/(^|\s)_([^_\n]+)_(\s|$|[.,!?;:])/g, '$1<i>$2</i>$3');
  html = html.replace(/\u0000LINK(\d+)\u0000/g, (_, idx) => links[Number(idx)] || '');
  html = html.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codes[Number(idx)] || '');
  html = html.replace(/\u0000PRE(\d+)\u0000/g, (_, idx) => fencedBlocks[Number(idx)] || '');
  html = html.replace(/^[*-]\s+(.+)$/gm, '• $1');

  return html;
}

// ── Tabs ──────────────────────────────────────────────────────────
function switchTab(tab) {
  const isDash = tab === 'dashboard';
  elSecDashboard.className = isDash ? 'section active' : 'section';
  elSecComposer.className  = isDash ? 'section' : 'section active';
  elNavDashboard.className = isDash ? 'nav-btn active' : 'nav-btn';
  elNavComposer.className  = isDash ? 'nav-btn' : 'nav-btn active';
  elNavDashboard.setAttribute('aria-selected', String(isDash));
  elNavComposer.setAttribute('aria-selected', String(!isDash));
  try {
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
  } catch {}
}

// ── Helper: loading state ─────────────────────────────────────────
function setLoading(btn, isLoading, label, iconName) {
  btn.disabled = isLoading;
  if (isLoading) {
    btn.innerHTML = `<div class="spinner"></div> <span>${label}</span>`;
  } else {
    const iconHtml = iconName ? `<i data-lucide="${iconName}"></i> ` : '';
    btn.innerHTML = `${iconHtml}<span>${label}</span>`;
    renderIcons(btn);
  }
}

// ── Events ────────────────────────────────────────────────────────
function bindCustomModelToggle(selectEl, customInputEl) {
  if (!selectEl) return;
  selectEl.addEventListener('change', () => {
    if (!customInputEl) return;
    if (selectEl.value === '__custom__') {
      customInputEl.style.display = 'block';
      customInputEl.focus();
    } else {
      customInputEl.style.display = 'none';
    }
  });
}

elNavDashboard.addEventListener('click', () => switchTab('dashboard'));
elNavComposer.addEventListener('click',  () => switchTab('composer'));
elBtnSaveSettings.addEventListener('click', saveSettings);
elSelectProvider.addEventListener('change', () => {
  const selectedProvider = elSelectProvider.value;
  const targetModel = providerModels[selectedProvider] || '';
  renderModelDropdown(selectedProvider, targetModel);
});

bindCustomModelToggle(elSelectModel, elInputModelCustom);
bindCustomModelToggle(elSelectPostModel, elInputPostModelCustom);

if (elAppLangToggle) {
  elAppLangToggle.addEventListener('click', () => {
    currentAppLang = currentAppLang === 'en' ? 'ru' : 'en';
    safeSetStorage('app_lang', currentAppLang);
    applyAppTranslations();
  });
}

elBtnGenerateLink.addEventListener('click', generatePostFromLink);
elBtnReformat.addEventListener('click', reformatPost);
elBtnPreview.addEventListener('click', () => renderPreview(elTextareaPost.value));
elBtnPublish.addEventListener('click', publishPost);

// ── Init ──────────────────────────────────────────────────────────
renderIcons();
applyAppTranslations();
loadStatus();
