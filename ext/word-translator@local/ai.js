// AI 大模型翻译与在线模型列表共享模块（同时供 extension.js 与 prefs.js 导入）
// 仅依赖 Gio，不导入任何 Shell 或 GTK/Adw 模块。
import Gio from 'gi://Gio';

export const AI_PROVIDERS = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash-lite',
    optionalKey: false,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    optionalKey: false,
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-haiku-latest',
    optionalKey: false,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    optionalKey: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    optionalKey: false,
  },
  {
    id: 'siliconflow',
    label: '硅基流动 (SiliconFlow)',
    protocol: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    optionalKey: false,
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 (Qwen)',
    protocol: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    optionalKey: false,
  },
  {
    id: 'zhipu',
    label: '智谱 AI (GLM)',
    protocol: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    optionalKey: false,
  },
  {
    id: 'moonshot',
    label: 'Moonshot (Kimi)',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    optionalKey: false,
  },
  {
    id: 'groq',
    label: 'Groq',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    optionalKey: false,
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    optionalKey: false,
  },
  {
    id: 'ollama',
    label: 'Ollama (本地)',
    protocol: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:7b',
    optionalKey: true,
  },
  {
    id: 'custom-openai',
    label: '自定义 (OpenAI 兼容)',
    protocol: 'openai',
    baseUrl: '',
    defaultModel: '',
    optionalKey: false,
  },
  {
    id: 'custom-anthropic',
    label: '自定义 (Anthropic 兼容)',
    protocol: 'anthropic',
    baseUrl: '',
    defaultModel: '',
    optionalKey: false,
  },
  {
    id: 'custom-gemini',
    label: '自定义 (Gemini 兼容)',
    protocol: 'gemini',
    baseUrl: '',
    defaultModel: '',
    optionalKey: false,
  },
];

const TARGET_LANG_MAP = {
  'zh-CN': '简体中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
};

export function getProvider(id) {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}

export function isLocalUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test((url || '').trim());
}

// 代理：本地回环地址强制直连（--noproxy *），其余优先扩展设置里的 proxy，留空时跟随 GNOME 手动代理
export function getProxyArgs(settings, targetUrl = '') {
  if (targetUrl && isLocalUrl(targetUrl)) return ['--noproxy', '*'];

  const own = (settings.get_string('proxy') || '').trim();
  if (own) return ['-x', own];

  try {
    const sys = new Gio.Settings({ schema_id: 'org.gnome.system.proxy' });
    if (sys.get_string('mode') === 'manual') {
      const https = new Gio.Settings({ schema_id: 'org.gnome.system.proxy.https' });
      const host = https.get_string('host');
      const port = https.get_int('port');
      if (host && port > 0) return ['-x', `http://${host}:${port}`];
    }
  } catch (e) {
    // 系统无该 schema 时按未配置代理处理
  }
  return [];
}

export function buildRequestConfig({ providerId, baseUrl, apiKey, model, text, targetLang = 'zh-CN', mode = 'translate' }) {
  const provider = getProvider(providerId);
  let base = (baseUrl || '').trim().replace(/\/+$/, '');

  if (provider.protocol === 'gemini' && /^https:\/\/generativelanguage\.googleapis\.com$/i.test(base)) {
    base = `${base}/v1beta`;
  }

  if (!base || !/^https?:\/\//i.test(base)) {
    throw new Error('请填写有效的 API 地址（需以 http:// 或 https:// 开头）');
  }

  const key = (apiKey || '').trim();
  if (!key && !provider.optionalKey && !isLocalUrl(base)) {
    throw new Error('请先配置 AI API Key');
  }

  const cleanModel = (model || '').trim();
  if (mode === 'translate' && !cleanModel) {
    throw new Error('请先配置或选择 AI 模型 ID');
  }

  const targetName = TARGET_LANG_MAP[targetLang] || targetLang || '简体中文';
  const systemPrompt =
    `You are a professional translator. Translate the user's text into ${targetName}. ` +
    'Output ONLY the translated text itself without any explanations, notes, quotes, or prefixes. ' +
    'Preserve the original meaning, tone, line breaks, and formatting, and keep code identifiers, URLs, and proper nouns intact when appropriate.';

  if (provider.protocol === 'gemini') {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['x-goog-api-key'] = key;

    if (mode === 'models') {
      return { method: 'GET', url: `${base}/models?pageSize=1000`, headers, body: null };
    }
    const modelId = cleanModel.replace(/^models\//, '');
    return {
      method: 'POST',
      url: `${base}/models/${encodeURIComponent(modelId)}:generateContent`,
      headers,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text }] }],
      }),
    };
  }

  if (provider.protocol === 'anthropic') {
    const headers = {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    };
    if (key) headers['x-api-key'] = key;

    if (mode === 'models') {
      const root = base.replace(/\/messages$/i, '');
      return { method: 'GET', url: `${root}/models?limit=100`, headers, body: null };
    }
    const url = /\/messages$/i.test(base) ? base : `${base}/messages`;
    return {
      method: 'POST',
      url,
      headers,
      body: JSON.stringify({
        model: cleanModel,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: text }],
      }),
    };
  }

  // OpenAI 及兼容端点
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;

  if (mode === 'models') {
    const root = base.replace(/\/chat\/completions$/i, '');
    return { method: 'GET', url: `${root}/models`, headers, body: null };
  }
  const url = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  return {
    method: 'POST',
    url,
    headers,
    body: JSON.stringify({
      model: cleanModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
    }),
  };
}

export function parseModelsResponse(protocol, data) {
  let ids = [];

  if (protocol === 'gemini') {
    const raw = Array.isArray(data?.models) ? data.models : (Array.isArray(data?.data) ? data.data : []);
    const gen = raw.filter(
      (m) => !Array.isArray(m?.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent')
    );
    const list = gen.length ? gen : raw;
    ids = list.map((m) => (typeof m === 'string' ? m : (m?.name || m?.id || '')));
  } else {
    const raw = Array.isArray(data)
      ? data
      : (Array.isArray(data?.data) ? data.data : (Array.isArray(data?.models) ? data.models : []));
    ids = raw.map((m) => (typeof m === 'string' ? m : (m?.id || m?.name || '')));
  }

  const seen = new Set();
  for (const rawId of ids) {
    const cleaned = String(rawId || '').replace(/^models\//, '').trim();
    if (cleaned) seen.add(cleaned);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export function parseTranslateResponse(protocol, data) {
  let out = '';

  if (protocol === 'gemini') {
    const parts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      out = parts
        .filter((p) => p && typeof p.text === 'string' && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim();
    }
  } else if (protocol === 'anthropic') {
    const blocks = data?.content;
    if (Array.isArray(blocks)) {
      out = blocks
        .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('')
        .trim();
    }
  } else {
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
      out = content.trim();
    } else if (Array.isArray(content)) {
      out = content
        .filter((p) => p && (p.type === 'text' || typeof p.text === 'string'))
        .map((p) => p.text || '')
        .join('')
        .trim();
    }
  }

  if (!out) {
    throw new Error('AI 未返回有效译文');
  }
  return out;
}

export function extractApiError(status, rawBody) {
  const text = (rawBody || '').trim();
  try {
    const parsed = JSON.parse(text);
    const msg = parsed?.error?.message || parsed?.message || parsed?.detail || (typeof parsed?.error === 'string' ? parsed.error : '');
    if (msg) return `HTTP ${status}: ${String(msg).slice(0, 200)}`;
  } catch (e) {
    // 非 JSON 响应体
  }
  if (/^\s*</.test(text)) {
    return `HTTP ${status}: 接口返回了网页而非 JSON（检查 Base URL 或代理）`;
  }
  return text ? `HTTP ${status}: ${text.slice(0, 160)}` : `HTTP ${status}`;
}

export function curlRequest({ method, url, headers = {}, body = null, proxyArgs = [], timeoutSec = 30, cancellable = null }) {
  return new Promise((resolve, reject) => {
    let cancelId = 0;
    try {
      const headerArgs = [];
      for (const [k, v] of Object.entries(headers)) {
        headerArgs.push('-H', `${k}: ${v}`);
      }
      const argv = [
        'curl', '-sS',
        '--max-time', String(timeoutSec),
        '-w', '\n%{http_code}',
        '-X', method,
        ...proxyArgs,
        ...headerArgs,
      ];
      let flags = Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE;
      if (body != null) {
        argv.push('--data-binary', '@-');
        flags |= Gio.SubprocessFlags.STDIN_PIPE;
      }
      argv.push(url);

      const proc = new Gio.Subprocess({ argv, flags });
      proc.init(cancellable || null);

      if (cancellable) {
        cancelId = cancellable.connect(() => {
          try {
            proc.force_exit();
          } catch (e) {
            // 忽略进程已退出的情况
          }
        });
      }

      proc.communicate_utf8_async(body != null ? String(body) : null, cancellable || null, (p, res) => {
        if (cancellable && cancelId) {
          try {
            cancellable.disconnect(cancelId);
          } catch (e) {
            // ignore
          }
          cancelId = 0;
        }
        try {
          const [, stdout, stderr] = p.communicate_utf8_finish(res);
          const exitCode = p.get_exit_status();
          if (exitCode !== 0) {
            const err = new Error((stderr || '').trim().slice(0, 180) || `curl 退出码 ${exitCode}`);
            err.exitCode = exitCode;
            reject(err);
            return;
          }
          const raw = stdout || '';
          const match = raw.match(/^(?:([\s\S]*)\n)?(\d{3})\s*$/);
          if (!match) {
            resolve({ status: 0, body: raw });
            return;
          }
          resolve({ status: Number(match[2]), body: match[1] ?? '' });
        } catch (e) {
          reject(e);
        }
      });
    } catch (e) {
      if (cancellable && cancelId) {
        try {
          cancellable.disconnect(cancelId);
        } catch (err) {
          // ignore
        }
      }
      reject(e);
    }
  });
}

export async function fetchModels({ providerId, baseUrl, apiKey, proxyArgs = [], cancellable = null }) {
  const provider = getProvider(providerId);
  const req = buildRequestConfig({ providerId, baseUrl, apiKey, mode: 'models' });
  const res = await curlRequest({ ...req, proxyArgs, timeoutSec: 20, cancellable });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(extractApiError(res.status, res.body));
  }
  let data;
  try {
    data = JSON.parse(res.body);
  } catch (e) {
    throw new Error('模型列表响应不是有效 JSON');
  }
  return parseModelsResponse(provider.protocol, data);
}

export async function translateWithAI({
  providerId,
  baseUrl,
  apiKey,
  model,
  text,
  targetLang = 'zh-CN',
  proxyArgs = [],
  cancellable = null,
}) {
  const provider = getProvider(providerId);
  const req = buildRequestConfig({ providerId, baseUrl, apiKey, model, text, targetLang, mode: 'translate' });
  const res = await curlRequest({ ...req, proxyArgs, timeoutSec: 60, cancellable });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(extractApiError(res.status, res.body));
  }
  let data;
  try {
    data = JSON.parse(res.body);
  } catch (e) {
    throw new Error('翻译响应不是有效 JSON');
  }
  const translated = parseTranslateResponse(provider.protocol, data);
  const cleanModel = (model || '').trim().replace(/^models\//, '');
  return { text: translated, engine: `AI · ${cleanModel}` };
}
