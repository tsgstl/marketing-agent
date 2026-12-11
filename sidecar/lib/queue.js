/**
 * 任务引擎：内存为准 + 异步落盘 + 并发上限 + 失败重试 + WS 进度推送。
 *
 * 关键点：persist 是异步的，任何"写入后立刻从磁盘读"的写法都会读到旧值。
 * 因此运行期以 mem 中的对象为唯一真源，磁盘只用于重启恢复。
 */
const store = require('./store');

const MAX_CONCURRENT = Number(process.env.MA_CONCURRENCY || 2);
const MAX_RETRY = Number(process.env.MA_MAX_RETRY || 2);

/** id → task 对象（引用共享，改字段即生效） */
const mem = new Map();
const running = new Set();
const waiting = [];
const handlers = new Map();
const listeners = new Set();

let loaded = false;

/** 首次访问时把磁盘任务读进内存，中断的在跑任务标记为失败 */
function loadOnce() {
  if (loaded) return;
  loaded = true;
  const disk = store.read('tasks', []);
  for (const t of disk) {
    if (t.status === 'running') {
      t.status = 'failed';
      t.error = '上次运行中断（进程退出）';
      t.message = '已中断';
      waiting.length = 0;
    }
    mem.set(t.id, t);
  }
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(task) {
  for (const fn of listeners) {
    try {
      fn(task);
    } catch {
      /* 单个订阅者异常不影响他人 */
    }
  }
}

function persistAll() {
  const all = [...mem.values()].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  return store.write('tasks', all);
}

function get(id) {
  loadOnce();
  return mem.get(id) || null;
}

function list(filter = {}) {
  loadOnce();
  let tasks = [...mem.values()];
  if (filter.planId) tasks = tasks.filter((t) => t.planId === filter.planId);
  if (filter.status) tasks = tasks.filter((t) => t.status === filter.status);
  if (filter.type) tasks = tasks.filter((t) => t.type === filter.type);
  return tasks.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function submit(spec) {
  loadOnce();

  const task = {
    id: store.uid('task'),
    type: spec.type,
    planId: spec.planId || null,
    title: spec.title || spec.type,
    payload: spec.payload || {},
    status: 'queued',
    percent: 0,
    message: '排队中',
    attempts: 0,
    error: null,
    result: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null
  };

  mem.set(task.id, task);
  handlers.set(task.id, spec.handler);
  waiting.push(task.id);

  void persistAll();
  emit(task);
  pump();

  return task;
}

function pump() {
  while (running.size < MAX_CONCURRENT && waiting.length) {
    const id = waiting.shift();
    const task = mem.get(id);
    if (!task || task.status === 'canceled') continue;
    if (running.has(id)) continue;
    void run(id);
  }
}

async function run(id) {
  const task = mem.get(id);
  const handler = handlers.get(id);

  if (!task || !handler) {
    if (task && !handler) {
      task.status = 'failed';
      task.message = '没有可用的处理器（进程重启后无法恢复）';
      task.error = 'handler missing';
      void persistAll();
      emit(task);
    }
    return;
  }

  running.add(id);
  task.status = 'running';
  task.startedAt = task.startedAt || new Date().toISOString();
  task.attempts += 1;
  task.percent = 1;
  task.message = '开始执行';
  task.updatedAt = new Date().toISOString();
  void persistAll();
  emit(task);

  const ctx = {
    progress(percent, message) {
      task.percent = Math.max(0, Math.min(100, Math.round(percent)));
      if (message) task.message = message;
      task.updatedAt = new Date().toISOString();
      emit(task);
    },
    log(message) {
      task.message = message;
      task.updatedAt = new Date().toISOString();
      emit(task);
    }
  };

  try {
    const result = await handler(task.payload, ctx, task);
    task.status = 'done';
    task.percent = 100;
    task.message = '完成';
    task.result = result ?? null;
    task.finishedAt = new Date().toISOString();
  } catch (e) {
    task.error = e.message || String(e);
    if (task.attempts <= MAX_RETRY) {
      task.status = 'queued';
      task.percent = 0;
      task.message = `第 ${task.attempts} 次失败，重试排队：${task.error}`;
      waiting.push(id);
      store.log('task', { event: 'retry', id, attempt: task.attempts, error: task.error });
    } else {
      task.status = 'failed';
      task.message = `失败：${task.error}`;
      task.finishedAt = new Date().toISOString();
      store.log('task', { event: 'failed', id, error: task.error });
    }
  } finally {
    running.delete(id);
    task.updatedAt = new Date().toISOString();
    await persistAll();
    emit(task);
    pump();
  }
}

function cancel(id) {
  const idx = waiting.indexOf(id);
  if (idx >= 0) {
    waiting.splice(idx, 1);
    const task = mem.get(id);
    if (task) {
      task.status = 'canceled';
      task.message = '已取消';
      void persistAll();
      emit(task);
    }
    return true;
  }
  return false;
}

function retry(id) {
  const task = mem.get(id);
  if (!task) return false;
  task.status = 'queued';
  task.attempts = 0;
  task.error = null;
  task.percent = 0;
  task.message = '手动重试排队';
  waiting.push(id);
  void persistAll();
  emit(task);
  pump();
  return true;
}

function stats() {
  const all = list();
  return {
    total: all.length,
    queued: all.filter((t) => t.status === 'queued').length,
    running: all.filter((t) => t.status === 'running').length,
    done: all.filter((t) => t.status === 'done').length,
    failed: all.filter((t) => t.status === 'failed').length,
    concurrency: MAX_CONCURRENT,
    maxRetry: MAX_RETRY
  };
}

module.exports = {
  submit,
  list,
  get,
  cancel,
  retry,
  stats,
  subscribe,
  MAX_CONCURRENT,
  MAX_RETRY
};
