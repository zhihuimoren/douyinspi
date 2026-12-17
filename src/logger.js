'use strict';

/* 轻量结构化日志，直接输出到 stdout，Render Logs 可实时查看 */

function write(level, message, extra) {
  const line = {
    time: new Date().toISOString(),
    level,
    message,
    ...(extra || {}),
  };
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

module.exports = {
  info: (message, extra) => write('INFO', message, extra),
  warn: (message, extra) => write('WARN', message, extra),
  error: (message, extra) => write('ERROR', message, extra),
};
