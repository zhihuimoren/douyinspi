'use strict';

/*
 * 公网联调脚本：对已部署的服务发起完整流程测试。
 *
 * 用法：
 *   1) 服务处于 VERIFY_SIGN=false（当前联调模式），直接运行：
 *        BASE_URL=https://douyinspi.onrender.com node test/remote-test.js
 *   2) 开启验签后，带上应用凭证运行，脚本会自动按官方规则生成签名：
 *        BASE_URL=https://douyinspi.onrender.com \
 *        CLIENT_KEY=你的client_key \
 *        CLIENT_SECRET=你的client_secret \
 *        node test/remote-test.js
 */

const { buildSignString, sha256Hex } = require('../src/sign');

const BASE_URL = (process.env.BASE_URL || 'https://douyinspi.onrender.com').replace(/\/$/, '');
const CLIENT_KEY = process.env.CLIENT_KEY || '';
const CLIENT_SECRET = process.env.CLIENT_SECRET || '';
const USE_SIGN = Boolean(CLIENT_KEY && CLIENT_SECRET);

function signedOptions(bodyObj) {
  const headers = { 'content-type': 'application/json' };
  let url = '';
  if (USE_SIGN) {
    const timestamp = String(Date.now());
    const rawBody = JSON.stringify(bodyObj);
    const sign = sha256Hex(buildSignString(CLIENT_SECRET, { client_key: CLIENT_KEY, timestamp }, rawBody));
    url = `?client_key=${encodeURIComponent(CLIENT_KEY)}&timestamp=${timestamp}`;
    headers['x-life-clientkey'] = CLIENT_KEY;
    headers['x-life-sign'] = sign;
    headers['x-bytedance-logid'] = `local-${timestamp}`;
  }
  return { url, options: { method: 'POST', headers, body: JSON.stringify(bodyObj) } };
}

async function post(path, bodyObj) {
  const { url, options } = signedOptions(bodyObj);
  const res = await fetch(`${BASE_URL}${path}${url}`, options);
  const json = await res.json();
  return { httpStatus: res.status, json };
}

function show(title, result) {
  console.log(`\n▼ ${title} [HTTP ${result.httpStatus}]`);
  console.log(JSON.stringify(result.json, null, 2));
}

(async () => {
  console.log('=== 抖音三方码 SPI 公网联调 ===');
  console.log('目标地址:', BASE_URL);
  console.log('签名模式:', USE_SIGN ? '开启（新版 SHA-256 自动签名）' : '关闭（VERIFY_SIGN=false 联调模式）');

  const orderId = `remote_${Date.now()}`;
  console.log('本次测试订单号:', orderId);

  show('健康检查 GET /health', {
    httpStatus: (await fetch(`${BASE_URL}/health`)).status,
    json: await (await fetch(`${BASE_URL}/health`)).json(),
  });

  const preBody = {
    order_id: orderId,
    sku_id: 'sku_demo_1',
    third_product_id: 'tp_demo_1',
    third_sku_id: 'tsku_demo_1',
    count: 2,
    order_type: 21,
    original_amount: 9900,
    merchant_discount_amount: 0,
    currency_code: 'CNY',
    create_order_time: Math.floor(Date.now() / 1000),
  };
  const pre1 = await post('/spi/pre-create-order', preBody);
  show('预下单（首次）', pre1);

  const pre2 = await post('/spi/pre-create-order', preBody);
  show('预下单（重试，应返回相同 ext_order_id）', pre2);

  const codeBody = {
    order_id: orderId,
    open_id: 'open_id_demo',
    sku_id: 'sku_demo_1',
    third_sku_id: 'tsku_demo_1',
    count: 2,
  };
  const code1 = await post('/spi/tripartite-code', codeBody);
  show('发券 count=2（首次）', code1);

  const code2 = await post('/spi/tripartite-code', codeBody);
  show('发券（重试，应返回相同券码）', code2);

  const ok =
    pre1.httpStatus === 200 &&
    pre1.json.data &&
    pre1.json.data.error_code === 0 &&
    pre2.json.data.ext_order_id === pre1.json.data.ext_order_id &&
    code1.json.data &&
    code1.json.data.result === 1 &&
    code1.json.data.certificates.length === 2 &&
    JSON.stringify(code2.json.data.certificates) === JSON.stringify(code1.json.data.certificates);

  console.log(`\n${ok ? '✅ 全部断言通过' : '❌ 存在失败项，请检查上方响应'}`);
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error('请求失败（免费实例休眠时首次调用可能需要等待，重试即可）:', e.message);
  process.exit(1);
});
