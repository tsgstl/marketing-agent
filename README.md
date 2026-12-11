# 智能营销智能体 1.0

本地桌面应用 + 移动端远程控制 + 多模态内容生产。企业资料入库成知识库，营销目标自动生成执行方案，调度模型产出图片 / 图文 / 海报 / 脚本 / 视频方案，统一导出 Word / PDF / PPT / 视频。

## 当前实现

| 模块 | 已实现 |
|---|---|
| 桌面客户端 | Electron + React + TypeScript，NSIS 安装包，桌面快捷方式 |
| 本地网关 | Express + WebSocket，REST 接口与实时进度推送 |
| 移动端 | 局域网扫码配对页面，可远程控制素材、计划、任务、内容生成、导出与助手 |
| 模型网关 | mock provider；配置层预留 BOLI / DeepSeek / 自定义模型 |
| 知识库 | 素材上传、分类、标签、文本预览、本地文件与 SQLite 元数据 |
| 任务引擎 | 营销目标拆解、任务看板、进度事件、失败状态 |
| 内容生产 | 图片 / 图文 / 海报 / 脚本 / 视频脚本 / 文档 |
| 导出 | Word / PDF / PPT / H.264 MP4 占位视频 |
| 硬件 | 本机摄像头拍照、麦克风视频采集 |

## 技术栈

Electron · React 18 · TypeScript 5 · Vite 6 · pnpm 10 · better-sqlite3 · Express · WebSocket

## 快速开始

```powershell
pnpm install
pnpm dev
```

由于 `better-sqlite3` 是原生模块，如出现 ABI 不匹配，可执行：

```powershell
$env:npm_config_runtime='electron'
$env:npm_config_target='33.2.0'
$env:npm_config_disturl='https://electronjs.org/headers'
pnpm rebuild better-sqlite3
```

测试与构建：

```powershell
pnpm test
pnpm lint
pnpm run build
pnpm package:win
```

## 数据目录

```text
%APPDATA%\superagent-pro\data\
├── config.json
├── agent.db
├── files\
└── exports\
```

## 配置

配置文件：`%APPDATA%\superagent-pro\data\config.json`

默认包含：

- BOLI 系列模型
- DeepSeek
- 自定义模型
- 网关端口与局域网开关
- 摄像头与麦克风开关

## 当前限制

- 当前交付为可运行原型，模型调用使用 mock provider。
- 视频导出使用 ffmpeg 生成 H.264 MP4 占位视频，后续可替换为 ComfyUI 管线。
- 移动端仅局域网访问，不支持公网直连。
- 安装包未签名。

## License

UNLICENSED（商业项目，未经授权不得分发）
