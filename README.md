# douyin-spi

抖音生活服务 **SPI + Webhook 合并服务**（Python / Flask / gunicorn），可直接部署到 Render 免费实例。

## 接口清单（共 18 个路由）

SPI 回调（均为 POST，路径前缀 `/api/spi`）：

| 能力 | 路径 |
| --- | --- |
| 快点-通知外部商家创单 | `/api/spi/create_order` |
| 会员入会 | `/api/spi/member_join` |
| 会员退会 | `/api/spi/member_leave` |
| 综合预约库存拉取 | `/api/spi/inventory_pulling` |
| 综合-创建预约单 | `/api/spi/create_appointment` |
| 三方码-预下单 | `/api/spi/pre_create_order` |
| 三方码-发券 | `/api/spi/create_code` |
| 订座-查询桌台实时库存 | `/api/spi/booking_stock_query` |
| KTV-设备启动 | `/api/spi/open_door` |
| 餐饮订座-查询是否可订 | `/api/spi/booking_check` |
| 餐饮订座-下预订单（同步接单） | `/api/spi/push_order` |
| 餐饮订座-取消预订 | `/api/spi/booking_cancel` |
| 三方码退款信息同步 | `/api/spi/refund_notice` |
| 综合预约-发起退款 | `/api/spi/comprehensive_after_sale` |

其他：

- `POST /webhook`：消息回调，支持 `verify_webhook` 的 challenge 校验、SHA1 签名校验（开关）、msg_id 去重
- `GET /health`：健康检查
- `GET /logs`：查看内存中最近 500 条 webhook 消息
- `GET/POST /config`：查看/修改 app_secret 与验签开关
- `GET /`：服务与接口清单

## 本地运行

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py            # 监听 PORT 环境变量，默认 8000
# 或生产方式
gunicorn app:app --bind 0.0.0.0:8000
```

快速验证：

```bash
curl http://127.0.0.1:8000/health
curl -X POST http://127.0.0.1:8000/api/spi/pre_create_order \
  -H "content-type: application/json" \
  -d '{"order_id":"t1","sku_id":"s1","count":1}'
```

## Render 部署

- Build Command：`pip install -r requirements.txt`
- Start Command：`gunicorn app:app --bind 0.0.0.0:$PORT`
- 健康检查路径：`/health`
- 端口由 Render 注入的 `PORT` 环境变量决定，无需手动配置
- 免费实例 15 分钟无请求休眠，冷启动约 30–60 秒

仓库内 `render.yaml` 已声明上述配置（runtime: python、plan: free、region: singapore）。

## 当前实现说明与注意事项

1. SPI 接口默认**不校验签名**，返回均为成功 Mock 数据，便于联调；正式上线前需按抖音 SPI 签名规则补充校验。
2. 预下单外部单号、券码均为随机生成，**当前未做按 order_id 幂等**，重复请求会生成新号码；生产环境需接入 Redis/数据库保证幂等。
3. 发券响应字段为 `codes`（字符串数组），与部分文档中的 `certificates` 对象结构不同，对接前请按实际文档核对。
4. `APP_SECRET` 目前是代码内占位值 `your_app_secret_here`，仅用于 webhook SHA1 验签；正式使用应改为环境变量注入。
5. 消息日志、去重记录保存在进程内存中，实例重启后清空。
