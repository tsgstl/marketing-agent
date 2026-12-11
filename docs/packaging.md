# 打包与安装

## 一条命令

```bash
pnpm build          # 前端构建 + NSIS 安装包
pnpm pack:dir       # 只生成免安装目录（release/win-unpacked）；pnpm pack 是内置打包命令，会出 tgz
```

产物：

```
release/
├── MarketingAgent-Setup-1.0.0.exe     # 安装包（约 90-110 MB）
├── win-unpacked/                      # 免安装版
└── builder-effective-config.yaml
```

## 打包期必须成立的四个条件

这四条任意一条不满足，装出来的程序就是白屏或功能缺失。改动打包配置前先读这里。

### 1. `asar: false`

sidecar 是以**子进程**方式跑的独立 Node 程序，需要 `require('docx')`、`require('pptxgenjs')`。
asar 是虚拟归档，子进程的 `require` 解析不到归档内的 `node_modules`。
关掉 asar 后目录结构是普通的 `resources/app/`，模块解析按 node 常规规则向上查找，稳。

### 2. `ELECTRON_RUN_AS_NODE=1`

打包后 `process.execPath` 指向 `MarketingAgent.exe`，直接 `spawn` 它会再开一个 Electron 窗口而不是跑脚本。
必须显式声明以 Node 模式运行：

```js
spawn(process.execPath, [entry], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
});
```

### 3. 运行时依赖放 `dependencies`

electron-builder 只会把 `dependencies` 打进包，`devDependencies` 一律裁掉。
`docx` / `pptxgenjs` 由 sidecar 在运行期 `require`，所以它们必须在 `dependencies`，
放在 `devDependencies` 里会出现「开发能导出，装机导出报 Cannot find module」。

### 4. 网关先起来再放窗口

`startSidecar()` 会轮询 `/health`，最多等 15 秒，成功后 `createWindow()`。
另外启动前先探测端口：如果 3000 上已有活的网关（例如重复双击快捷方式），直接复用不重启，
避免 `EADDRINUSE` 让新窗口拿不到后端。

## 数据目录

| 场景 | 位置 |
|---|---|
| 安装版 | `%APPDATA%\MarketingAgent\data`（`app.getPath('userData')`） |
| 开发 / 手动跑 sidecar | `~/.marketing-agent` |
| 测试覆盖 | 环境变量 `MA_DATA_DIR` |

卸载默认**保留**数据（`deleteAppDataOnUninstall: false`）。要彻底清干净需手动删目录。

## 端口

默认 3000，可用 `MA_PORT` 改。网关监听 `0.0.0.0`，同网段手机可访问 `/m`。
Windows 首次运行会弹防火墙授权——必须允许**专用网络**，否则手机扫码连不上。

## 已知限制

- 未做代码签名。首次运行 SmartScreen 会提示「未知发布者」，点「更多信息 → 仍要运行」。
- ComfyUI 与 Ollama 不在安装包内，属于外部依赖，需另行运行在 8188 / 11434。
- 安装包不含模型文件。
