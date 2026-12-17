'use strict';

/* 本地自测：启动随机端口的服务，按官方算法构造签名，覆盖成功/幂等/验签失败/参数错误 */

process.env.CLIENT_KEY = 'test_client_key';
process.env.CLIENT_SECRET = 'test_client_secret';
process.env.VERIFY_SIGN = 'true';

const http = require('http');
const app = require('../server');
const { buildSignString, sha256Hex, md5Hex } = require('../src/sign');

const CLIENT_KEY = process.env.CLIENT_KEY;
const CLIENT_SECRET = process.env.CLIENT_SECRET;

let baseUrl;
let server;

function signedRequest(path, bodyObj, { signVersion = 'new', clientKey = CLIENT_KEY, wrongSign = false } = {}) {
  const timestamp = String(Date.now());
  const rawBody = JSON.stringify(bodyObj);
  const query = { client_key: clientKey, timestamp };
  const signString = buildSignString(CLIENT_SECRET, query, rawBody);
  const headers = {
    'content-type': 'application/json',
    'x-life-clientkey': clientKey,
    'x-bytedance-logid': `logid-${Math.random().toString(16).slice(2)}`,
  };
  let url = `${path}?client_key=${encodeURIComponent(clientKey)}&timestamp=${timestamp}`;
  if (signVersion === 'new') {
    headers['x-life-sign'] = wrongSign ? 'deadbeef' : sha256Hex(signString);
  } else {
    url += `&sign=${wrongSign ? 'deadbeef' : md5Hex(signString)}`;
  }
  return fetch(`${baseUrl}${url}`, { method: 'POST', headers, body: rawBody });
}

const cases = [];
function check(name, cond, detail) {
  cases.push({ name, pass: Boolean(cond), detail });
  const tag = cond ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
}

(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  // 1. 健康检查
  const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
  check('健康检查 GET /health', health.status === 'ok');

  // 2. 新版签名 - 预下单成功
  const preBody = {
    order_id: 'dy_order_1001',
    sku_id: 'sku_1',
    third_product_id: 'tp_1',
    third_sku_id: 'tsku_1',
    count: 2,
    order_type: 21,
    original_amount: 9900,
    merchant_discount_amount: 0,
    currency_code: 'CNY',
    create_order_time: Math.floor(Date.now() / 1000),
  };
  const preRes = await signedRequest('/spi/pre-create-order', preBody).then((r) => r.json());
  check(
    '预下单成功返回 error_code=0 且生成 ext_order_id',
    preRes.data && preRes.data.error_code === 0 && /^EXT\d{8}-[0-9A-F]{10}$/.test(preRes.data.ext_order_id || ''),
    JSON.stringify(preRes.data)
  );
  const extOrderId = preRes.data.ext_order_id;

  // 3. 预下单幂等：重复请求返回同一个 ext_order_id
  const preRes2 = await signedRequest('/spi/pre-create-order', preBody).then((r) => r.json());
  check('预下单幂等（重试返回相同 ext_order_id）', preRes2.data.ext_order_id === extOrderId);

  // 4. 新版签名 - 发券成功，按 count 返回券码
  const codeBody = {
    order_id: 'dy_order_1001',
    open_id: 'open_id_abc',
    sku_id: 'sku_1',
    third_sku_id: 'tsku_1',
    count: 2,
    third_order_id: extOrderId,
  };
  const codeRes = await signedRequest('/spi/tripartite-code', codeBody).then((r) => r.json());
  check(
    '发券成功 result=1 且返回 2 张 certificates',
    codeRes.data &&
      codeRes.data.error_code === 0 &&
      codeRes.data.result === 1 &&
      Array.isArray(codeRes.data.certificates) &&
      codeRes.data.certificates.length === 2 &&
      codeRes.data.certificates.every((c) => c.certificate_id && /^\d{12}$/.test(c.code)),
    JSON.stringify(codeRes.data)
  );

  // 5. 发券幂等：重试返回完全相同的券码
  const codeRes2 = await signedRequest('/spi/tripartite-code', codeBody).then((r) => r.json());
  check(
    '发券幂等（重试返回相同券码）',
    JSON.stringify(codeRes2.data.certificates) === JSON.stringify(codeRes.data.certificates)
  );

  // 6. 错误签名被拦截
  const badRes = await signedRequest('/spi/pre-create-order', { order_id: 'dy_order_bad' }, { wrongSign: true });
  check('错误签名返回 401', badRes.status === 401);

  // 7. 旧版 MD5 签名可通过
  const oldRes = await signedRequest(
    '/spi/pre-create-order',
    { order_id: 'dy_order_old' },
    { signVersion: 'old' }
  ).then((r) => r.json());
  check('旧版 MD5 签名校验通过', oldRes.data && oldRes.data.error_code === 0);

  // 8. client_key 不匹配被拦截
  const ckRes = await signedRequest(
    '/spi/pre-create-order',
    { order_id: 'dy_order_ck' },
    { clientKey: 'another_key' }
  );
  check('x-life-clientkey 不匹配返回 401', ckRes.status === 401);

  // 9. 缺少 order_id 返回 error_code=20
  const paramRes = await signedRequest('/spi/pre-create-order', { sku_id: 'x' }).then((r) => r.json());
  check('缺少 order_id 返回 error_code=20', paramRes.data && paramRes.data.error_code === 20);

  // 10. count 非法
  const countRes = await signedRequest('/spi/tripartite-code', { order_id: 'dy_order_c', count: 0 }).then((r) =>
    r.json()
  );
  check('发券 count=0 返回 error_code=20', countRes.data && countRes.data.error_code === 20);

  const failed = cases.filter((c) => !c.pass);
  console.log(`\n共 ${cases.length} 个用例，通过 ${cases.length - failed.length} 个，失败 ${failed.length} 个`);
  server.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('selftest crashed:', e);
  server && server.close();
  process.exit(1);
});
