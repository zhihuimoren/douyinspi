'use strict';

const express = require('express');
const { verifyRequest } = require('./src/sign');
const store = require('./src/store');
const { generateExtOrderId, generateCertificates } = require('./src/codegen');
const logger = require('./src/logger');

const app = express();

// 关键：保留原始请求体文本，SPI 验签必须使用原始 body 而非重新序列化后的 JSON
app.use(
  express.json({
    limit: '2mb',
    verify: (req, res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

// JSON 解析失败（请求体不合法）
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    logger.warn('invalid json body', { path: req.path, logId: req.headers['x-bytedance-logid'] });
    return res.status(400).json({ data: { error_code: 20, description: 'invalid json body' } });
  }
  return next(err);
});

// 访问日志
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      costMs: Date.now() - start,
      logId: req.headers['x-bytedance-logid'] || '',
    });
  });
  next();
});

// 健康检查（无需验签），用于 Render 健康探测与自检
app.get('/', (req, res) => {
  res.json({
    service: 'douyin-tripartite-spi',
    status: 'ok',
    endpoints: [
      'POST /spi/pre-create-order',
      'POST /spi/tripartite-code',
      'GET /health',
      'GET /admin/records (optional)',
    ],
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', ts: Date.now() });
});

/**
 * SPI 通用鉴权中间件：
 * 1. 校验 x-life-clientkey 与配置的 CLIENT_KEY 一致；
 * 2. 按新版（x-life-sign / SHA-256）或旧版（query sign / MD5）校验签名；
 * 3. VERIFY_SIGN=false 时跳过验签，仅供本地联调。
 */
function spiAuth(req, res, next) {
  const logId = req.headers['x-bytedance-logid'] || '';
  const expectedClientKey = process.env.CLIENT_KEY;
  const clientSecret = process.env.CLIENT_SECRET;
  const verifySign = process.env.VERIFY_SIGN !== 'false';

  if (expectedClientKey && req.headers['x-life-clientkey'] !== expectedClientKey) {
    logger.warn('client_key mismatch', {
      logId,
      received: req.headers['x-life-clientkey'],
    });
    return res.status(401).json({ data: { error_code: 20, description: 'invalid x-life-clientkey' } });
  }

  if (verifySign) {
    if (!clientSecret) {
      logger.error('CLIENT_SECRET is not configured');
      return res.status(500).json({ data: { error_code: 20, description: 'server misconfigured' } });
    }
    const result = verifyRequest(req, clientSecret);
    if (!result.ok) {
      logger.warn('signature verification failed', {
        logId,
        signType: result.type,
        provided: result.provided,
        expected: result.expected,
      });
      return res.status(401).json({ data: { error_code: 20, description: 'signature verification failed' } });
    }
    req.signType = result.type;
  } else {
    logger.warn('signature verification disabled (VERIFY_SIGN=false)', { logId });
  }

  req.logId = logId;
  next();
}

function fail(res, errorCode, description, httpStatus = 200) {
  return res.status(httpStatus).json({ data: { error_code: errorCode, description } });
}

/**
 * 预下单 SPI
 * Action: trade.order.pre_create_order
 * 抖音在用户下单时调用，服务商需在 5s 内返回第三方订单号 ext_order_id；
 * 同一 order_id 重试必须返回相同结果（幂等）。
 */
app.post('/spi/pre-create-order', spiAuth, (req, res) => {
  const body = req.body || {};
  const { order_id: orderId } = body;

  if (!orderId) {
    logger.warn('pre-create-order missing order_id', { logId: req.logId });
    return fail(res, 20, 'missing required field: order_id');
  }

  const existing = store.getPreOrder(orderId);
  if (existing) {
    logger.info('pre-create-order idempotent hit', { orderId, logId: req.logId });
    return res.json({
      data: {
        error_code: 0,
        description: 'success',
        ext_order_id: existing.ext_order_id,
      },
    });
  }

  const extOrderId = generateExtOrderId();
  store.savePreOrder(orderId, {
    ext_order_id: extOrderId,
    request: body,
    sign_type: req.signType || 'skipped',
  });

  logger.info('pre-create-order success', {
    orderId,
    extOrderId,
    skuId: body.sku_id,
    count: body.count,
    logId: req.logId,
  });

  return res.json({
    data: {
      error_code: 0,
      description: 'success',
      ext_order_id: extOrderId,
    },
  });
});

/**
 * 发券 SPI
 * Action: fulfilment.order.tripartite_code
 * 抖音在发码环节调用，服务商需在 8s 内同步返回券码，result=1 表示发码成功；
 * 同一 order_id 重试必须返回相同券码（幂等）。
 */
app.post('/spi/tripartite-code', spiAuth, (req, res) => {
  const body = req.body || {};
  const { order_id: orderId, count } = body;

  if (!orderId) {
    logger.warn('tripartite-code missing order_id', { logId: req.logId });
    return fail(res, 20, 'missing required field: order_id');
  }

  const voucherCount = Number(count);
  if (!Number.isInteger(voucherCount) || voucherCount <= 0) {
    logger.warn('tripartite-code invalid count', { orderId, count, logId: req.logId });
    return fail(res, 20, 'invalid field: count must be a positive integer');
  }

  const existing = store.getCodeOrder(orderId);
  if (existing) {
    logger.info('tripartite-code idempotent hit', { orderId, logId: req.logId });
    return res.json({
      data: {
        error_code: 0,
        description: 'success',
        result: 1,
        third_order_id: existing.third_order_id || body.third_order_id || '',
        certificates: existing.certificates,
      },
    });
  }

  const certificates = generateCertificates(voucherCount);
  const preOrder = store.getPreOrder(orderId);
  const thirdOrderId = body.third_order_id || (preOrder && preOrder.ext_order_id) || '';

  store.saveCodeOrder(orderId, {
    third_order_id: thirdOrderId,
    certificates,
    request: body,
    sign_type: req.signType || 'skipped',
  });

  logger.info('tripartite-code success', {
    orderId,
    thirdOrderId,
    count: voucherCount,
    logId: req.logId,
  });

  return res.json({
    data: {
      error_code: 0,
      description: 'success',
      result: 1,
      third_order_id: thirdOrderId,
      certificates,
    },
  });
});

// 调试用：查看内存中的订单与券码记录。配置 ADMIN_TOKEN 后才开启。
app.get('/admin/records', (req, res) => {
  const token = process.env.ADMIN_TOKEN;
  if (!token) {
    return res.status(404).json({ data: { error_code: 20, description: 'not found' } });
  }
  if (req.headers['x-admin-token'] !== token && req.query.token !== token) {
    return res.status(401).json({ data: { error_code: 20, description: 'unauthorized' } });
  }
  return res.json(store.snapshot());
});

// 兜底异常处理，保证任何情况下都快速规范响应
app.use((err, req, res, next) => {
  logger.error('unhandled error', { message: err && err.message, stack: err && err.stack });
  res.status(500).json({ data: { error_code: 20, description: 'internal error' } });
});

const PORT = Number(process.env.PORT) || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    logger.info('douyin-tripartite-spi started', {
      port: PORT,
      verifySign: process.env.VERIFY_SIGN !== 'false',
    });
  });
}

module.exports = app;
