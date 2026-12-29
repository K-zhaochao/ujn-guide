# 可选的校园通 AI 服务

阅读统计使用独立的 Worker 和 D1，不需要绑定 AI 服务。参见[阅读统计部署说明](readership/README.md)。

静态站默认使用本地 Pagefind。使用个人 API Key 时，浏览器仅在读者启用并提交问题后直接请求所选服务商。学校服务和个人课表均可独立使用。

## 配置共享服务

1. 以 `workers/ai-worker.js` 为准，在 Cloudflare 中绑定 Workers AI（`AI`）和 KV 命名空间（`AI_LIMIT_KV`）。先核对模型供应、费用与配额。
2. 在 Worker 的环境变量中设置 `UJN_AI_PUBLIC_ID`。这是 1–128 位的**公开站点标识**，可用字母、数字、连字符、下划线和点。可用 `UJN_AI_ORIGINS` 覆盖默认来源，例如 `https://guide.example.edu,https://mirror.example.edu`。只写完整的来源，不写路径或末尾斜杠。
3. 静态站构建时设置相同的 `UJN_AI_PUBLIC_ID`，并设置 `UJN_AI_WORKER_URL` 为 HTTPS 入口的基础网址，例如 `https://campus.example.workers.dev`。页面会在其后加上 `/api/chat`。GitHub Pages 构建从仓库的 Actions **Variables** 读取这两个值。
4. 在网站的内容安全策略 `connect-src` 中只放行实际使用的服务域名。保存配置并重新构建后检查设置面板。缺少配置时，共享模式隐藏，旧的共享偏好会回退到本地检索。

站点标识会以 `X-Access-Token` 请求头发送，任何访客都能看到它。不要用 Cloudflare 令牌、第三方 API Key、访问密码或其他秘密作站点标识。Worker 通过绑定访问模型。来源校验和公开标识不能提供身份认证。

## 配额和隐私

- 用户提问及匹配到的站内文档摘录会发给模型。不要在问题里输入私密信息。服务端代码不记录问答正文或上游错误详情。
- Worker 按北京时间换日，对同一网络地址和全站分别累计用量。KV 键含网络地址和日期，最后一次写入 24 小时后过期。同一校园网出口可能由多人共享。
- KV 尚未绑定、计数损坏或读写失败都会中止调用。KV 采用最终一致性模型，计数读写并非原子操作。高并发可能少计或触发写入限制。生产部署应结合平台限流、费用告警和用量上限。如需严格计数，可改用 Durable Objects 等支持串行更新的存储。
- `npm run test:frontend -- ai-search.test.js ai-worker.test.js` 在本地模拟 SSE、计数异常、跨域和配置等流程。测试不请求真实服务。上线后由维护者核对部署地址、绑定、限额行为和费用设置，并记录日期。
