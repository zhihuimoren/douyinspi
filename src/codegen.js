'use strict';

const crypto = require('crypto');

function randomDigits(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += String(bytes[i] % 10);
  }
  return out;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function datePart() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

/**
 * 生成第三方订单号（预下单成功后回传给抖音的 ext_order_id）
 * 形如 EXT20261217-8F3A9C2B1D
 */
function generateExtOrderId() {
  const rand = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `EXT${datePart()}-${rand}`;
}

/**
 * 生成一张券码凭证。
 * @param {number} index 本笔订单内的券序号（从 1 开始）
 * @param {number} total 本笔订单券总数
 * @returns {{certificate_id: string, code: string}}
 */
function generateCertificate(index, total) {
  const seq = String(index).padStart(Math.max(4, String(total).length), '0');
  const certificateId = `CERT${datePart()}${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  // 12 位数字券码，便于线下核销录入/扫码识别
  const code = `9${randomDigits(11)}`;
  return { certificate_id: certificateId, code, seq };
}

/**
 * 按发券数量批量生成凭证（幂等场景外只调用一次）。
 */
function generateCertificates(count) {
  const total = Number(count) || 1;
  const list = [];
  for (let i = 1; i <= total; i += 1) {
    const cert = generateCertificate(i, total);
    list.push({ certificate_id: cert.certificate_id, code: cert.code });
  }
  return list;
}

module.exports = {
  generateExtOrderId,
  generateCertificates,
};
