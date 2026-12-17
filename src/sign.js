'use strict';

const crypto = require('crypto');

/**
 * 构造待签名串 str1，严格遵循抖音《SPI 签名规则》：
 * 1. 以 client_secret 开头；
 * 2. URL 参数中除 sign 外，按 key 字典升序排列，逐值按字典升序拼接 key=value；
 * 3. POST 请求在末尾追加 http_body=原始请求体（http_body 不参与排序）；
 * 4. 各项之间用 '&' 连接。
 *
 * @param {string} clientSecret 应用 client_secret
 * @param {Record<string, string|string[]>} query Express 解析后的 URL query（已 decode）
 * @param {string} rawBody 原始 HTTP 请求体文本（UTF-8）
 * @returns {string} 待签名串
 */
function buildSignString(clientSecret, query, rawBody) {
  const keys = Object.keys(query || {})
    .filter((k) => k.toLowerCase() !== 'sign')
    .sort();

  let str = clientSecret || '';

  keys.forEach((key) => {
    const rawValues = query[key];
    const values = (Array.isArray(rawValues) ? [...rawValues] : [rawValues]).sort();
    values.forEach((value) => {
      str += `&${key}=${value == null ? '' : value}`;
    });
  });

  // POST 请求体固定以 http_body 为 key 追加到最后，内容不参与排序
  if (rawBody !== undefined && rawBody !== null) {
    str += `&http_body=${rawBody}`;
  }

  return str;
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').toLowerCase();
}

function md5Hex(text) {
  return crypto.createHash('md5').update(text, 'utf8').digest('hex').toLowerCase();
}

/**
 * 校验 SPI 请求签名。
 * 新版：请求头 x-life-sign，算法 SHA-256；旧版：URL query sign，算法 MD5。
 * 新接入应用优先校验新版签名，兼容旧版。
 *
 * @returns {{ok: boolean, type: 'new'|'old'|'none', expected: string, provided: string}}
 */
function verifyRequest(req, clientSecret) {
  const rawBody = req.rawBody != null ? req.rawBody : '';
  const signString = buildSignString(clientSecret, req.query, rawBody);
  const expectedNew = sha256Hex(signString);
  const expectedOld = md5Hex(signString);

  const headerSign = String(req.headers['x-life-sign'] || '').trim().toLowerCase();
  const querySign = String((req.query && req.query.sign) || '').trim().toLowerCase();

  if (headerSign) {
    return { ok: headerSign === expectedNew, type: 'new', expected: expectedNew, provided: headerSign };
  }
  if (querySign) {
    return { ok: querySign === expectedOld, type: 'old', expected: expectedOld, provided: querySign };
  }
  return { ok: false, type: 'none', expected: expectedNew, provided: '' };
}

module.exports = {
  buildSignString,
  sha256Hex,
  md5Hex,
  verifyRequest,
};
