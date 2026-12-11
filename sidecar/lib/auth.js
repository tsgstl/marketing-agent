/**
 * 会话与令牌。
 * - 桌面端：本机免鉴权（loopback）
 * - 移动端：扫码换取一次性 code → token，token 有时效
 * - API Key 永不明文出网：只有 /api/models 返回 masked 形式
 */
const crypto = require('crypto');
const store = require('./store');

const TOKEN_TTL = 12 * 60 * 60 * 1000; // 12h
const QR_TTL = 5 * 60 * 1000; // 扫码 code 5 分钟

function sha(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

/** 生成扫码 code + 二维码内容 */
function createQr(host, port) {
  const code = crypto.randomBytes(9).toString('hex');
  const expiresAt = Date.now() + QR_TTL;
  const list = store.read('qr', []).filter((x) => x.expiresAt > Date.now());
  list.push({ code, expiresAt, createdAt: new Date().toISOString() });
  store.write('qr', list);

  const url = `http://${host}:${port}/m?code=${code}`;
  return { code, url, expiresAt };
}

/** 用 code 换 token */
function exchange(code, deviceLabel) {
  const list = store.read('qr', []);
  const hit = list.find((x) => x.code === code && x.expiresAt > Date.now());
  if (!hit) return null;

  const token = crypto.randomBytes(24).toString('hex');
  const sessions = store.read('sessions', []).filter(
    (s) => s.expiresAt > Date.now()
  );
  sessions.push({
    tokenHash: sha(token),
    device: deviceLabel || 'mobile',
    createdAt: new Date().toISOString(),
    expiresAt: Date.now() + TOKEN_TTL
  });

  store.write('sessions', sessions);
  store.write(
    'qr',
    list.filter((x) => x.code !== code)
  );
  store.log('auth', { event: 'exchange', device: deviceLabel || 'mobile' });

  return { token, expiresAt: Date.now() + TOKEN_TTL };
}

/** 校验请求是否已授权 */
function verify(token) {
  if (!token) return false;
  const h = sha(token);
  const sessions = store.read('sessions', []);
  const now = Date.now();
  return sessions.some((s) => s.tokenHash === h && s.expiresAt > now);
}

function revokeAll() {
  store.write('sessions', []);
  store.log('auth', { event: 'revoke_all' });
}

function listSessions() {
  return store
    .read('sessions', [])
    .filter((s) => s.expiresAt > Date.now())
    .map((s) => ({
      device: s.device,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt
    }));
}

module.exports = {
  createQr,
  exchange,
  verify,
  revokeAll,
  listSessions,
  sha,
  TOKEN_TTL,
  QR_TTL
};
