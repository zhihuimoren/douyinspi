'use strict';

/**
 * 轻量内存存储，用于 SPI 接口幂等。
 * 抖音会因超时/网络问题重试，同一 order_id 必须返回同一份结果。
 *
 * 注意：Render 免费实例休眠或重启后内存会清空。
 * 生产环境请替换为 Redis / 数据库等持久化存储（接口语义保持不变即可）。
 */

const preOrders = new Map(); // order_id -> 预下单记录
const codeOrders = new Map(); // order_id -> 发券记录

const TTL_MS = 24 * 60 * 60 * 1000; // 记录保留 24 小时

function purgeExpired(map) {
  const now = Date.now();
  for (const [key, value] of map.entries()) {
    if (now - value.createdAt > TTL_MS) {
      map.delete(key);
    }
  }
}

// 预下单
function savePreOrder(orderId, record) {
  purgeExpired(preOrders);
  preOrders.set(orderId, { ...record, createdAt: Date.now() });
}

function getPreOrder(orderId) {
  return preOrders.get(orderId);
}

// 发券
function saveCodeOrder(orderId, record) {
  purgeExpired(codeOrders);
  codeOrders.set(orderId, { ...record, createdAt: Date.now() });
}

function getCodeOrder(orderId) {
  return codeOrders.get(orderId);
}

function snapshot() {
  purgeExpired(preOrders);
  purgeExpired(codeOrders);
  return {
    preOrders: Array.from(preOrders.entries()).map(([orderId, v]) => ({ order_id: orderId, ...v })),
    codeOrders: Array.from(codeOrders.entries()).map(([orderId, v]) => ({ order_id: orderId, ...v })),
  };
}

module.exports = {
  savePreOrder,
  getPreOrder,
  saveCodeOrder,
  getCodeOrder,
  snapshot,
};
