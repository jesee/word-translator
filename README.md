# word-translator 划词翻译

GNOME Shell 划词翻译扩展：划词、翻译、弹窗全部在 shell 进程内完成，Wayland / X11 下均可工作，免 key 开箱即用。

![长文本滚动](docs/screenshots/01-scroll.png)

| 选中复制 | 最大化 |
| --- | --- |
| ![选中文字](docs/screenshots/02-select-copy.png) | ![最大化](docs/screenshots/03-maximized.png) |

**用法**：选中任意文字 → 按你在扩展设置里指定的快捷键 → 在光标附近弹出小窗（上原文、下译文，两个文本区都可编辑可滚动，选中后 Ctrl+C 复制）。窗口可拖标题栏移动，右上角是最小化 / 最大化 / 关闭。

**安装（本机开发）**：

```bash
./ext/install.sh          # 复制到 ~/.local/share/gnome-shell/extensions 并编译 schema
```

Wayland 下装完要注销重登才会加载新代码（`disable()`/`enable()` 不会重新读 JS）。

**打包成 extensions.gnome.org 可上传的格式**：

```bash
./ext/package.sh                                    # → ext/dist/word-translator@local.zip
UUID=word-translator@你的用户名.github.io ./ext/package.sh   # 换 uuid 再打一版
```

脚本只挑运行时文件（`metadata.json`、`extension.js`、`prefs.js`、`ai.js`、`schemas/*.gschema.xml`、`LICENSE`），
`metadata.json` 直接放在 zip 根目录，不带 `gschemas.compiled`，打完自动跑官方审核工具 `shexli`
（`ext/.venv-shexli` 里自带一份）。表单怎么填见 [docs/ego-upload.md](docs/ego-upload.md)。

**实现上踩过的坑**（改代码前值得先看）：

- `St.Label` 默认 `ellipsize = END`，不显式关掉长文本末尾永远带 `...`；
- GNOME 46 的 `StScrollView` 只接受 `StScrollable` 子节点，裸 `St.Label` 不会被布局，得套一层 `St.BoxLayout`；
- mutter 46 的 `ClutterText` 只实现了 Ctrl+A，**没有剪贴板**，Ctrl+C 得自己用 `St.Clipboard` 写；
- 真实 `BUTTON_PRESS` 事件里 `event.get_source()` 是 `null`，命中判断得用 `global.stage.get_actor_at_pos`；
- 弹窗里给文本区设了蓝色选中色，否则默认白底 + `#eee` 文字，选中后内容直接看不见。

## 翻译引擎与网络

- **引擎切换**：可在扩展设置中手动切换「Google 翻译（免 key，失败降级腾讯）」或「AI 大模型翻译」。
- **AI 大模型**：支持 Google Gemini、OpenAI、Anthropic、DeepSeek、OpenRouter、硅基流动、百炼、智谱、Kimi、Groq、xAI、Ollama（本地）以及自定义 OpenAI / Anthropic / Gemini 兼容端点，支持在线获取并缓存模型列表或手动填写模型 ID。
- **传统模式顺序**：Google 第一顺位，失败后自动降级腾讯；Google 失败后进入 5 分钟冷却（期间腾讯优先，不再白等超时），**改代理或填 key 会立刻重置冷却**，所以代理一开就会被重新用上。
- **代理**：扩展设置里的「代理地址」优先；留空时自动跟随 GNOME 系统代理（手动模式）。Google 与远程 AI 走代理，腾讯与本地回环地址（如 Ollama）始终直连。
- **腾讯**：`transmart.qq.com` 的证书 2026-10-11 过期了，curl 会退出码 60；扩展在**仅证书错误**时带 `-k` 重试一次，其它错误不降级安全校验。
- **Google**：免费网页接口（`clients5.google.com`）对机房 IP / 代理出口会返回 `/sorry` 风控页，此时在设置里填 **Google 官方 API key**（`translation.googleapis.com` v2）即可稳定使用。
- **试过的替代方案**：`freetrans-py`（`SyncTranslator`）内部就是 `translate_a/single` + TKK token，
  同一族 Google 免费接口。在本机实测：`translate.googleapis.com` → 429、`translate.google.com` → 403、
  `translate.google.cn` → 404，走代理、加 `curl_cffi` 浏览器指纹后仍是 429；而且它默认
  `raise_exception=False`，失败时把**原文当译文返回**（看起来"成功"）。所以没有采纳。
