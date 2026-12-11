# 视频生成（Wan2.2 T2V 14B）

## 通路

ComfyUI 内置 `wan2.2_t2v_high_noise_14B_fp8_scaled` + `wan2.2_t2v_low_noise_14B_fp8_scaled`
双专家（MoE）文生视频，文本编码 `umt5_xxl_fp8_e4m3fn_scaled`（CLIPLoader type=`wan`），
VAE `wan_2.1_vae`，解码后 `CreateVideo`（16fps）→ `SaveVideo`（mp4 / h264）。

工作流由 `sidecar/lib/comfy.js` 的 `VIDEO_PRESETS.wan22.build()` 生成，节点 id 1-14：

```
UNETLoader(high) ─┐
                  ├─ ModelSamplingSD3(shift=8) ─ KSamplerAdvanced(0 → steps/2, 留噪声)
UNETLoader(low)  ─┘                              └ KSamplerAdvanced(steps/2 → ∞, 无噪声)
CLIPLoader(wan) ─ CLIPTextEncode ×2 ─────────────┘
EmptyHunyuanLatentVideo(w,h,frames) ─────────────┘
VAEDecode → CreateVideo(fps=16) → SaveVideo(mp4,h264)
```

## 12GB 显存上的实测数据

RTX 3060 Laptop 12GB / ComfyUI 0.46.0：

| 配置 | 帧数 | 耗时 | 结论 |
|---|---|---|---|
| 480×480 / 6 步 | 33（2.06s） | **635 s** | 可用，画质达标 |
| 832×480 / 6 步 | 33 | 待测 | 未测，预计 700-900 s |

关键结论：**耗时主要花在加载两个 14B 模型，不在采样步数**。单专家 fp8 约 13.6 GB，
两个 27 GB，12 GB 卡必然逐层换页。把步数从 6 提到 20 只增加几分钟采样，加载成本不变。

因此判断标准不是"步数够不够"，而是"要不要为一段 2 秒素材付 10 分钟"。

## 参数约束（写死在这里，别改错）

- **帧数**：`(frames - 1) % 4 == 0`。Wan 的时间 VAE 压缩比 4，33/49/81 合法，34 会报形状错。
  `normalizeFrames()` 自动向上对齐，上限 81 帧（约 5 秒 @16fps）。
- **宽高**：必须是 16 的倍数。`normalizeVideoSize()` 负责对齐，并把总像素压到
  `832×480` 以内（12 GB 的实际上限）。
- **fps**：Wan2.2 原生 16，改高没有意义（模型没按更高帧率训练）。
- **shift**：默认 8.0，等于官方模板值。降低会让运动更剧烈但更容易崩。

## 端点

```bash
# 直接出片（同步阻塞，几分钟才返回）
curl -X POST http://127.0.0.1:3000/api/comfy/video \
  -H "Content-Type: application/json" \
  -d '{"prompt":"...","ratio":"16:9","seconds":2,"steps":6}'

# 走生成器：先出脚本，再出片
curl -X POST http://127.0.0.1:3000/api/generate \
  -H "Content-Type: application/json" \
  -d '{"type":"video","title":"X200 产品介绍短片","renderVideo":true,"seconds":2,"ratio":"16:9"}'

curl http://127.0.0.1:3000/api/videos             # 列表
curl -o out.mp4 http://127.0.0.1:3000/api/videos/<id>.mp4
```

`/api/comfy/video` 与 `/api/generate?renderVideo` 都走 `gpu.withGpu('comfy')`，
进锁先卸 Ollama，出片期间带显存守护（第三方把 Ollama 拉回来会再踢一次，计入 `contention`）。

超时：默认 45 分钟（`timeout` 可传）。图片是 10 分钟，视频单独放宽。

## 失败处理

出片失败**不毁掉已生成的脚本**：`generator.js` 把错误写进 `videoError`，
脚本正文照常入库，前端在详情面板里单独显示"视频渲染失败：…"。

这与出图的处理一致——文案是 LLM 的产出，不该因为 GPU 侧的失败而丢失。

## 已知限制

1. **无音频**。Wan2.2 T2V 不出声，要配乐得另走 TTS/BGM 通路（`nomic` 那套不涉及）。
2. **单段最长 5 秒**。再长需要 `WanContextWindowsManual` 分段续接，未实现。
3. **同步阻塞**。目前是 HTTP 长请求，不是队列任务。未接 `queue.js`，所以并发 1、
   不会自动重试。要接入队列需把 `generateVideo` 包成 task handler。
4. **没有首尾帧控制**。`WanFirstLastFrameToVideo` 节点存在，可做图生视频/续接，未接。

## 前端

内容生产页（`type=video`）多了一个开关「渲染真实短片（Wan2.2 T2V 14B）」，
开启后可选时长（2/3/5 秒）与画幅（16:9 / 9:16 / 1:1）。
成品以 `<video controls loop>` 直接播放，仓库缩略图用 `preload="metadata"` 取首帧。
