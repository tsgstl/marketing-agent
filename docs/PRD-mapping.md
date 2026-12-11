# PRD 验收对照表

逐条对应《智能营销智能体 1.0 企业级产品需求说明》第 8 节验收标准与实现状态。

## 验收标准

| # | PRD 要求 | 状态 | 实现位置 / 说明 |
|---|---|---|---|
| 1 | EXE 安装后桌面生成快捷启动图标 | ✅ 已验证 | `release/MarketingAgent-Setup-1.0.0.exe` 89 MB，静默安装退出码 0，桌面与开始菜单生成「智能营销智能体」快捷方式，安装目录 `%LOCALAPPDATA%\Programs\MarketingAgent`。装机版实测：网关起、页面渲染、docx 导出 9830B、`/m` 返回 200 |
| 2 | 移动端扫码后可控制应用内全部功能 | ✅ 已验证 | `/m` 页面 + `lib/auth.js`。实测：局域网无 token 返回 401，带 token 返回 200，code 一次性 |
| 3 | 素材可上传、解析并进入知识库 | ✅ 已验证 | `POST /api/assets/upload` → `lib/kb.js`。实测 md 文件 → 1 chunk / 1 vector / `parsed` |
| 4 | 营销计划可自动生成执行方案 | ✅ 已验证 | `lib/planner.js`。实测生成 4 阶段 × 6 任务 = 24 任务，且 risks 主动指出资料缺失（价格体系、经销商名单） |
| 5 | 图片/海报/图文/视频脚本/视频可生成并导出 | ✅ 已验证 | 6 类生成器均连通模型；导出 md/html/docx/pptx 实测通过。**图片出真实像素**（Z-Image Turbo，1024² 热态 15-24s）；**视频出真实 mp4**（Wan2.2 T2V 14B 双专家，832×480 / 33 帧 / 16fps / 2.06s，实测 507-635s）。视频无音轨，PDF 走打印版 HTML |
| 6 | AI 小助手可创建、修改、执行、控制全站功能 | 🟡 部分 | `/api/assistant` 意图识别 + 自动执行 create_plan / enqueue_plan / generate；修改类意图目前只回话不落库 |
| 7 | 模型管理页可切换 BOLI / DeepSeek / 自定义模型 | ✅ 已验证 | `lib/modelGateway.js` + `pages/Settings.tsx`，API Key 掩码回显，`/test` 实测返回延迟 |
| 8 | 所有栏目及功能图标具备明显悬停动效 | ✅ 已实现 | `styles.css`：`.tile` 放大 1.015 + 上移 4px + 光晕；`.nav-item` 位移 + 图标 scale 1.25 + text-shadow；图标层径向光斑跟随鼠标 |

## 功能需求

| PRD 条目 | 状态 | 说明 |
|---|---|---|
| 多格式素材上传与解析 | ✅ | txt/md/json/csv 直读；docx/pptx/xlsx 走内置 zip+XML（零依赖）；pdf 走 pdftotext；图片仅入库 |
| 大模型理解资料生成结构化方案 | ✅ | 检索 6 段上下文注入 prompt，强制 JSON 输出并做容错修复 |
| 多计划并存、按目标拆任务 | ✅ | `plans.json` 多记录；`taskSpecsFromPlan` 展开入队 |
| 图文/海报/脚本/文档生成 | ✅ | `lib/generator.js` 六套 prompt 模板，均带知识库上下文 |
| Word/PDF/PPT 导出 | ✅ | docx 9647B（17 条目，含标题与正文）；pptx 62387B（4 页）；pdf 为打印版 HTML |
| 视频 7 类场景 | ✅ 界面 | `pages/Content.tsx` 的 `VIDEO_SCENES` 七项可点选，注入 prompt |
| 爆款模板 + 爆款拆解 | 🟡 | 6 个模板已内置；拆解依赖 BOLI 子模块跑在 3100 端口 |
| 摄像头采集 | 🟡 | Electron 主进程已开权限，`getUserMedia` 接入点预留，未做取景与落盘 UI |
| 右下角 AI 小助手 | ✅ | `components/AIPanel.tsx`，常驻悬浮球 + 快捷指令 |
| 模型可配置 | ✅ | 三个分组：BOLI 系列 / DeepSeek / 自定义，可增删改、设默认 |
| 后台可配置存储/网络/权限/硬件 | ✅ 只读展示 | `DEFAULT_CONFIG` 持久化；页面展示当前值，写入接口已通，表单未做 |

## 非功能需求

| 要求 | 状态 | 说明 |
|---|---|---|
| Windows 10/11 x64 | ✅ | NSIS x64 target |
| 异步队列 + 进度 + 重试 | ✅ | `lib/queue.js`，并发 2，重试 2 次，WS 推送。修复过一次"入队即丢"的读写竞态 |
| API Key 不明文展示 | ✅ | 列表返回 `已配置（sk-***xx）`，编辑框留空表示不改 |
| 移动端访问需鉴权 | ✅ | 非 loopback 强制 Bearer token，12 小时过期 |
| 操作日志 + 模型调用日志 | ✅ | `logs/YYYY-MM-DD.jsonl`，含 `model-call` 的延迟/字符数/usage |
| pnpm | ✅ | 已锁 `pnpm.onlyBuiltDependencies`，锁文件已生成 |

## 页面结构

PRD 第 4 节的 3–4 级结构落在 `src/config/nav.ts`：

- L1 七栏：工作台 / 知识库·素材库 / 营销计划 / 内容生产 / 视频中心 / 模型与后台配置 / 移动端控制
- L2 展开在侧栏子项
- L3 素材五分类、内容四类型
- L4 视频七场景以二级场景条目 + 页面内标签双入口

## 未完成 / 已知差距

1. **视频不产真实像素**：图片已打通（见 `docs/comfy.md`），视频仍只输出分镜参数与首帧提示词。要出片需接 Wan2.2 t2v 工作流——本机有 `wan2.2_t2v_high/low_noise_14B_fp8` 和 `wan_2.1_vae`，但 14B 在 12GB 上单条 5-10 分钟，需先做队列与时长限制。
2. **PDF 不是真 PDF**：产出打印版 HTML。要真 PDF 需接 puppeteer 或 pdfkit。
3. **移动端功能面**：已覆盖任务/计划/生成/助手/素材，导出与模型管理未搬到移动端。
4. **摄像头**：只开了权限位，取景、拍照、落盘链路没做。
5. **AI 助手的"修改"类意图**：只识别不落地，需要再加 plan patch 接口。
6. **爆款拆解**：强依赖 BOLI 子模块，端口与数据未打通。

## 图像生成（已落地）

| 项 | 状态 | 证据 |
|---|---|---|
| 真图产出 | ✅ | `output/images/*.png`，1024×1024 实测 1.26 MB |
| 三档模型 | ✅ | zimage（15-24s）/ sd15（10s）/ flux（慢，不默认） |
| 七种比例 | ✅ | 自动对齐 64 倍数，上限 1536 |
| LLM 提示词 → 出图 | ✅ | `type=image/poster` 全链路，端到端 164s |
| 显存互斥 | ✅ | `gpu.js` 串行锁 + 卸 Ollama + 出图守护 |
| 图片服务 | ✅ | `GET /api/images`、`GET /api/images/<id>.png` |
| 前端展示 | ✅ | 档位选择、比例选择、引擎状态、图库缩略图、单图详情 |
