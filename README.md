# 抖音本地生活三方码 SPI 服务

基于 Node.js + Express 实现的抖音开放平台「三方码」服务商回调服务，可直接部署到 Render 免费 Web Service，对外提供 HTTPS 回调地址。

实现文档：

- 预下单 SPI（Action：`trade.order.pre_create_order`）
- 发券 SPI（Action：`fulfilment.order.tripartite_code`）
- 《SPI 签名规则》新版 SHA-256 / 旧版 MD5 双兼容验签

## 功能清单

- `POST /spi/pre-create-order`：接收抖音预下单推送，生成并回传第三方订单号 `ext_order_id`，按 `order_id` 幂等
- `POST /spi/tripartite-code`：接收抖音发券请求，按 `count` 同步生成券码凭证 `certificates`，`result=1` 直接发码成功，按 `order_id` 幂等
- 签名校验：校验请求头 `x-life-clientkey`，并按官方规则校验 `x-life-sign`（SHA-256）/ URL `sign`（MD5）
- 健康检查 `GET /health`、服务说明 `GET /`
- 结构化请求/业务日志，可在 Render Logs 直接查看
- 可选调试接口 `GET /admin/records`（配置 `ADMIN_TOKEN` 后开启）

## 目录结构

```
douyin-tripartite-spi/
├── server.js            # Express 入口：路由、鉴权中间件、SPI 处理逻辑
├── src/
│   ├── sign.js          # 待签名串构造 + 新旧版签名校验
│   ├── store.js         # 内存幂等存储（生产建议替换为 Redis/DB）
│   ├── codegen.js       # 第三方订单号与券码生成
│   └── logger.js        # JSON 结构化日志
├── test/selftest.js     # 本地自测（10 个用例）
├── render.yaml          # Render Blueprint 部署配置（free 套餐）
├── .env.example         # 环境变量示例
└── package.json
```

## 本地运行

```bash
npm install
cp .env.example .env   # 填入 CLIENT_KEY / CLIENT_SECRET
npm start              # 默认监听 http://localhost:3000
npm test               # 运行自测
```

联调初期若想暂时跳过验签，可在 `.env` 设置 `VERIFY_SIGN=false`，生产环境必须为 `true`。

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `CLIENT_KEY` | 是 | 抖音生活服务应用 client_key，用于校验 `x-life-clientkey` |
| `CLIENT_SECRET` | 是 | 应用 client_secret，验签密钥，仅在 Render 环境变量中配置，不要写进代码 |
| `VERIFY_SIGN` | 否 | `true`（默认）强制验签；`false` 跳过，仅限调试 |
| `ADMIN_TOKEN` | 否 | 配置后可通过 `GET /admin/records` 查看内存记录 |
| `PORT` | 否 | 监听端口，Render 自动注入，本地默认 3000 |

## 接口约定

### 1. 预下单 `POST /spi/pre-create-order`

成功响应：

```json
{
  "data": {
    "error_code": 0,
    "description": "success",
    "ext_order_id": "EXT20261217-E45BD0C593"
  }
}
```

业务失败统一返回 `error_code=20` 并在 `description` 注明原因；抖音侧要求 5s 内响应，本服务为纯内存处理，耗时毫秒级。

### 2. 发券 `POST /spi/tripartite-code`

成功响应（`count=2` 时）：

```json
{
  "data": {
    "error_code": 0,
    "description": "success",
    "result": 1,
    "third_order_id": "EXT20261217-E45BD0C593",
    "certificates": [
      { "certificate_id": "CERT2026121719B05E8EBEE4", "code": "939526609329" },
      { "certificate_id": "CERT202612170008B4F89C55", "code": "979897167056" }
    ]
  }
}
```

`result=1` 表示发码成功并直接在响应中返回券码，无需再走发码回调。

### 签名算法（与官方文档一致）

待签名串：以 `client_secret` 开头，拼接除 `sign` 外按 key 字典升序排列的 URL 参数，末尾追加 `&http_body=` + 原始请求体：

```
<client_secret>&client_key=xxx&timestamp=1624293280123&http_body=<原始JSON报文>
```

- 新版签名：`SHA-256(str1)` 十六进制小写，放在请求头 `x-life-sign`
- 旧版签名：`MD5(str1)` 十六进制小写，放在 URL 参数 `sign`

## 部署到 Render（免费套餐）

1. 将本仓库推送到 GitHub（公开仓库即可，无需授权 Render 访问私有仓库）。
2. Render 控制台 → New → Web Service → 选择「Public Git repository」并填入仓库地址。
3. 配置：
   - Runtime：Node；Build Command：`npm install`；Start Command：`npm start`
   - Instance Type：**Free**
   - Health Check Path：`/health`
   - Environment Variables：添加 `CLIENT_KEY`、`CLIENT_SECRET`、`VERIFY_SIGN=true`
4. 点击 Deploy，部署成功后获得 `https://<服务名>.onrender.com` 地址。

也支持使用仓库内的 `render.yaml` 通过 Blueprint 一键创建（环境变量仍需在控制台补填）。

## 在抖音开放平台配置 SPI 回调

控制台 → 应用详情 → 开发设置 → SPI 回调，添加两个 HTTPS 地址：

- 预下单场景：`https://<服务名>.onrender.com/spi/pre-create-order`
- 发券场景：`https://<服务名>.onrender.com/spi/tripartite-code`

## 免费实例与生产化注意事项

- Render 免费实例 15 分钟无外部请求会休眠，冷启动约 30–60 秒；每月单实例 750 小时额度。
- 免费实例重启后内存清空，当前幂等记录会丢失。正式上线请把 `src/store.js` 替换为 Redis（Render Key Value）或数据库实现，接口语义不变。
- 文档中标注「加密」的手机号/身份证字段需另按《加密字段解密方法》解密，本服务预留了原始报文透传，未包含解密逻辑。
- 本服务未内置退款、发券回调、订单状态查询等其余 SPI；按需在 `server.js` 增加同构路由即可。
