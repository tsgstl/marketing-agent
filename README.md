# 智能营销智能体 1.0

本地桌面应用 + 移动端远程控制 + 多模态内容生产。企业资料入库成知识库，营销目标自动生成执行方案，调度模型产出图片 / 图文 / 海报 / 脚本 / 视频方案，统一导出 Word / PDF / PPT / 图片 / 视频。

## 能力边界

| 模块 | 已实现 |
|---|---|
| 桌面客户端 | Electron 33，NSIS 安装包，桌面快捷方式 |
| 本地网关 | 纯 Node HTTP + WebSocket，REST + 实时进度推送 |
| 移动端 | 同一网关的 `/m` 页面，扫码换 Token，12 小时有效 |
| 模型网关 | OpenAI 兼容，默认 BOLI 系列（本机 Ollama），可加 DeepSeek / 自定义 |
| 知识库 | 素材上传 → 文本抽取 → 分块 → 向量化 → 语义检索 |
| 任务引擎 | 队列 + 并发上限 + 失败重试 + WS 进度 |
| 内容生产 | 图片 / 图文 / 海报 / 脚本 / 视频方案 / 文档 |
| 导出 | MD / HTML / Word / PPT（PDF 走打印版 HTML） |
| 硬件 | 摄像头采集（渲染层 getUserMedia） |

## 技术栈

Electron 33 · React 18 · TypeScript 5 · Vite 6 · pnpm 10 · 零后端依赖（sidecar 只用 Node 内置模块）

## 快速开始

```bash
pnpm install
pnpm dev
```

单独跑网关调试：

```bash
pnpm sidecar          # http://127.0.0.1:3000
```

打包：

```bash
pnpm build            # release/ 下产出 NSIS 安装包
pnpm pack:dir         # 只出免安装目录 release/win-unpacked（pnpm pack 是内置命令，别直接跑）
```

打包有四个硬性前提（`asar:false` / `ELECTRON_RUN_AS_NODE=1` / 运行时依赖放 `dependencies` / 网关先起再放窗口），
改配置前先读 [docs/packaging.md](docs/packaging.md)，否则装出来是白屏或导出报 `Cannot find module`。

安装版数据落在 `%APPDATA%\MarketingAgent\data`；开发态在 `~/.marketing-agent`。

## 目录结构

```
marketing-agent/
├── electron/
│   ├── main.js           # 窗口 / sidecar 生命周期 / 文件选择 / 摄像头
│   └── preload.cjs       # contextBridge 白名单
├── sidecar/
│   ├── index.js          # 网关路由 + WS 升级
│   ├── mobile.html       # 移动端页面（单文件，零依赖）
│   └── lib/
│       ├── store.js      # JSON 持久化（串行写）
│       ├── auth.js       # 扫码 code / Token / 会话
│       ├── modelGateway.js  # 模型注册 + chat + embedding
│       ├── kb.js         # 解析 / 分块 / 向量 / 检索
│       ├── queue.js      # 任务队列
│       ├── planner.js    # 营销计划生成
│       ├── generator.js  # 内容生成
│       ├── export.js     # MD / HTML / DOCX / PPTX
│       └── ws.js         # 极简 WebSocket 服务端
├── src/
│   ├── config/nav.ts     # 4 级导航表（对应 PRD 第 4 节）
│   ├── pages/            # 7 个 L1 页面
│   ├── components/       # Sidebar / AIPanel / Common
│   ├── hooks/            # useHashRoute / useTasks(WS)
│   └── services/api.ts   # 全部接口封装
└── docs/
```

## 数据目录

```
~/.marketing-agent/
├── db/          # models.json / assets.json / chunks.json / tasks.json / plans.json / config.json / sessions.json
├── assets/      # 上传的原始素材
├── output/      # 导出的成品
├── parse/       # 解析中间产物
├── index/       # 预留向量索引
└── logs/        # 按天切分的 jsonl（模型调用 / 任务 / 导出 / 鉴权）
```

可用环境变量 `MA_DATA_DIR` 改到别的盘。

## 模型配置

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 3000 | 网关端口 |
| `MA_HOST` | 0.0.0.0 | 监听网卡，不接手机可改 127.0.0.1 |
| `MA_CONCURRENCY` | 2 | 并发任务数 |
| `MA_MAX_RETRY` | 2 | 失败重试次数 |
| `MA_DATA_DIR` | ~/.marketing-agent | 数据目录 |

默认模型走本机 Ollama：`qwen3.5:9b-64k` @ `http://127.0.0.1:11434/v1`，embedding 用 `nomic-embed-text`。DeepSeek 与自定义模型在「模型与后台配置 → 模型管理」里加，API Key 不明文回显。

12 GB 显存下注意：9B 模型按 64k 上下文加载约 6.9 GB，再叠 ASR 会顶满，跑长任务前先卸一个。

## 可选依赖（导出用）

```bash
pnpm add -D docx pptxgenjs
```

不装也能用：Word 导出会提示改走 HTML，PPT 导出会直接报错说明缺依赖。PDF 走「打印版 HTML + Ctrl+P」，不依赖任何二进制。

## 已知限制

- 图片 / 视频**不生成真实像素**。当前输出的是可直接交给绘图/视频模型的提示词与分镜参数，接入 ComfyUI 或云 API 需要额外适配层。
- 旧版 `.doc` / `.ppt` 二进制格式不解析，需另存为 docx/pptx。
- PDF 文本抽取依赖系统 `pdftotext`（poppler），没有则只入库不提取。
- 爆款视频拆解需 BOLI 子模块单独跑在 3100 端口。

## License

UNLICENSED（商业项目，未经授权不得分发）
