# SuperAgent Pro · 智能营销智能体 1.0

可运行原型。Windows Electron 桌面应用，包含局域网扫码移动端、本地 SQLite 存储、模拟多模态模型、内容生产、视频中心、硬件采集、AI 助手与 NSIS 打包配置。

## 开发命令

```powershell
pnpm install
pnpm dev
pnpm test
pnpm lint
pnpm run build
pnpm package:win
```

## 数据目录

```text
%APPDATA%\superagent-pro\data\
  config.json
  agent.db
  files\
  exports\
```

## 说明

- 模型调用当前使用 mock provider，接口边界保留给 BOLI / DeepSeek / 自定义模型。
- 移动端仅局域网访问，桌面端“移动端控制”页显示二维码与令牌。
- NSIS 配置已启用桌面快捷方式，安装包不签名。
