# ComfyUI 出图接入说明

## 一句话

图片与海报任务现在产真实 PNG，不再只给提示词。链路：**LLM 出英文提示词 → 卸 Ollama 腾显存 → ComfyUI 采样 → 下载落盘 → 前端展示**。

## 前置条件

ComfyUI 监听 `http://127.0.0.1:8188`（可用环境变量 `COMFY_BASE` 改）。
实测环境：ComfyUI 0.46.0 / Python 3.13 / RTX 3060 Laptop 12GB。

网关启动时不强依赖 ComfyUI，`/api/comfy/status` 会报 `online: false`，出图时给明确错误。

## 三个档位（12GB 显存实测）

| 档位 | 模型 | 尺寸 | 步数 | 热态耗时 | 说明 |
|---|---|---|---|---|---|
| `zimage` **默认** | Z-Image Turbo 6B fp8 | 1024²（比例可调） | 8 | **15-24s** | 画质最好，推荐 |
| `sd15` | DreamShaper 8（SD1.5） | 768² | 28 | 10s | 快速草稿 |
| `flux` | Flux.1-dev fp8 | 1024² | 20 | 3-8 分钟 | 12GB 会大量换页，慎用 |

冷启动额外约 130s（首次加载 UNET + 文本编码器）。

## 比例与尺寸

| 比例 | 实际像素 |
|---|---|
| 1:1 | 1024×1024 |
| 3:4 | 768×1024 |
| 4:3 | 1024×768 |
| 9:16 | 576×1024 |
| 16:9 | 1024×576 |
| 2:3 | 832×1216 |
| 3:2 | 1216×832 |

所有尺寸自动对齐到 64 的倍数，上限 1536。

## 显存冲突：这是本机最需要注意的一点

Z-Image Torbo 的 UNET 文件 12.3GB，文本编码器 `qwen_3_4b` 8.0GB。转 fp8 后 UNET 约 6.2GB，合计仍超 12GB，**ComfyUI 必须靠 CPU 换页才能跑**。此时若 Ollama 再加载 `qwen3.5:9b-64k`（6.85GB），两边互相换页，出图从 20s 变成 300s 以上。

因此 `sidecar/lib/gpu.js` 做了三件事：

1. **全局串行锁** —— 同一时刻只允许一个 GPU 重活（本地 LLM 或出图）。
2. **进图锁先卸 Ollama** —— `keep_alive: 0` 并轮询 `/api/ps` 确认真的卸掉，不靠 sleep 猜。
3. **出图守护** —— 每约 5s 查一次 Ollama 是否被第三方（TRAE / WorkBuddy / 其他平台）重新拉回显存，有就再踢一次。计数记在图片记录的 `contention` 字段里。

### 代价（必须知道）

- 出图期间若你同时在 TRAE 或 WorkBuddy 里用本地模型，对方会被踢得很卡。这是 12GB 卡的硬限制，不是代码问题。
- 一次「文案 + 出图」端到端实测 **164s**：LLM 阶段 52s，出图 100s（含 ComfyUI 从冷态加载）。
- 想快就单独出图（模型热着）→ **15-24s**。

## API

```bash
# 引擎状态
curl http://127.0.0.1:3000/api/comfy/status

# 直接出图
curl -X POST http://127.0.0.1:3000/api/comfy/generate \
  -H "Content-Type: application/json" \
  -d '{"prompt":"stainless steel industrial fan, showroom","preset":"zimage","ratio":"16:9"}'

# 图片列表 / 取图
curl http://127.0.0.1:3000/api/images
curl -o out.png http://127.0.0.1:3000/api/images/<id>.png

# 释放显存（跑别的活之前）
curl -X POST http://127.0.0.1:3000/api/gpu/release -d '{"target":"all"}'
curl http://127.0.0.1:3000/api/gpu/status
```

`/api/generate` 带 `type: image | poster` 时自动走「LLM 提示词 + 出图」，`comfyPreset` 和 `ratio` 可指定档位与比例。

## 已踩的坑

1. **Flux fp8 在 12GB 上不可用于交互**。1024² 跑 7 分钟没出图，全程 swap。已改为可选档位，不默认。
2. **Z-Image bf16 直接跑不动**（12.3GB 权重）。必须 `weight_dtype: fp8_e4m3fn`，ComfyUI 会在加载时 cast。
3. **`TextEncodeZImageOmni` 配 `CLIPLoader type=qwen_image`** 才能加载 `qwen_3_4b`。CLIPLoader 的 type 列表里没有 z_image。
4. **负向提示词必须显式禁文字**。默认会给风机中心编出 `nco-vzao` 这种乱码商标，营销图必须重出或后期遮掉。
5. **`/history/{id}` 只在执行完成后有内容**，执行中要靠 `/queue` 的 `queue_running` 判断是否在跑，两者一起用才不会误判超时。
