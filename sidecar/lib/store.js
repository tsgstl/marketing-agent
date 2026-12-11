/**
 * 极简 JSON 持久化。所有集合一个文件，写入串行化，避免并发覆盖。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR =
  process.env.MA_DATA_DIR || path.join(os.homedir(), '.marketing-agent');

const DIRS = {
  root: DATA_DIR,
  db: path.join(DATA_DIR, 'db'),
  assets: path.join(DATA_DIR, 'assets'),
  output: path.join(DATA_DIR, 'output'),
  parse: path.join(DATA_DIR, 'parse'),
  logs: path.join(DATA_DIR, 'logs'),
  index: path.join(DATA_DIR, 'index')
};

for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });

const writeLocks = new Map();

function fileOf(name) {
  return path.join(DIRS.db, `${name}.json`);
}

function read(name, fallback) {
  const f = fileOf(name);
  if (!fs.existsSync(f)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return fallback;
  }
}

/** 串行写：同一集合的写操作排队执行 */
function write(name, data) {
  const prev = writeLocks.get(name) || Promise.resolve();
  const next = prev.then(
    () =>
      new Promise((resolve, reject) => {
        const f = fileOf(name);
        const tmp = `${f}.tmp`;
        try {
          fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
          fs.renameSync(tmp, f);
          resolve();
        } catch (e) {
          reject(e);
        }
      })
  );
  writeLocks.set(
    name,
    next.catch(() => {})
  );
  return next;
}

function insert(name, record) {
  const list = read(name, []);
  list.push(record);
  return write(name, list).then(() => record);
}

function update(name, id, patch) {
  const list = read(name, []);
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return Promise.resolve(null);
  list[idx] = { ...list[idx], ...patch, updatedAt: new Date().toISOString() };
  return write(name, list).then(() => list[idx]);
}

function remove(name, id) {
  const list = read(name, []).filter((x) => x.id !== id);
  return write(name, list).then(() => true);
}

function find(name, predicate) {
  return read(name, []).filter(predicate);
}

/** 追加日志：JSONL，按天切分 */
function log(kind, payload) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const line =
      JSON.stringify({ ts: new Date().toISOString(), kind, ...payload }) + '\n';
    fs.appendFileSync(path.join(DIRS.logs, `${day}.jsonl`), line, 'utf8');
  } catch {
    /* 日志失败不影响主流程 */
  }
}

function uid(prefix = '') {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}${prefix ? '_' : ''}${t}${r}`;
}

module.exports = {
  DIRS,
  read,
  write,
  insert,
  update,
  remove,
  find,
  log,
  uid,
  fileOf
};
