/**
 * 知识库：素材入库 → 解析文本 → 分块 → 向量化 → 检索。
 * 不引第三方解析库：docx/pptx 用 unzip+XML 提取，pdf 走 pdftotext（可选）。
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const store = require('./store');
const gw = require('./modelGateway');

const CHUNK_SIZE = 700;
const CHUNK_OVERLAP = 100;

const CATEGORIES = [
  { key: 'intro', label: '公司介绍' },
  { key: 'scene', label: '场景照片' },
  { key: 'product', label: '产品图' },
  { key: 'person', label: '人物出镜照' },
  { key: 'doc', label: '文档' },
  { key: 'other', label: '其他' }
];

const TEXT_EXT = ['.txt', '.md', '.markdown', '.json', '.csv'];
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'];
const DOC_EXT = ['.docx', '.pptx', '.xlsx', '.pdf', '.doc', '.ppt'];

function extOf(p) {
  return path.extname(p).toLowerCase();
}

/** 从 zip 容器里抽所有 XML 的 text 节点 */
async function extractOoxml(filePath, prefixes) {
  const unzip = await import('node:zlib').then(() => null).catch(() => null);
  void unzip;

  // 用系统 tar (Win10+ 自带 bsdtar 支持 zip) 兜底不靠谱，改用纯 JS 解析 zip 目录
  const buf = fs.readFileSync(filePath);
  const files = readZipEntries(buf);
  let text = '';
  for (const name of files) {
    if (!prefixes.some((p) => name.startsWith(p))) continue;
    if (!name.endsWith('.xml')) continue;
    const content = readZipFile(buf, name);
    if (!content) continue;
    const plain = content
      .toString('utf8')
      .replace(/<w:p[ >]/g, '\n<w:p ')
      .replace(/<a:p>/g, '\n<a:p>')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n');
    text += plain + '\n';
  }
  return text.trim();
}

/** 读取 zip 中央目录，返回条目名列表 */
function readZipEntries(buf) {
  const names = [];
  let i = buf.length - 22;
  while (i > 0 && buf.readUInt32LE(i) !== 0x06054b50) i--;
  if (i <= 0) return names;
  const count = buf.readUInt16LE(i + 10);
  let off = buf.readUInt32LE(i + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const name = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');
    names.push(name);
    off += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

/** 解压单个条目（仅 stored / deflate） */
function readZipFile(buf, name) {
  let i = buf.length - 22;
  while (i > 0 && buf.readUInt32LE(i) !== 0x06054b50) i--;
  if (i <= 0) return null;
  const count = buf.readUInt16LE(i + 10);
  let off = buf.readUInt32LE(i + 16);

  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) return null;
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const entryName = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');

    if (entryName === name) {
      const method = buf.readUInt16LE(localOff + 8);
      const compSize = buf.readUInt32LE(localOff + 18);
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const raw = buf.slice(dataStart, dataStart + compSize);
      if (method === 0) return raw;
      if (method === 8) {
        try {
          return require('zlib').inflateRawSync(raw);
        } catch {
          return null;
        }
      }
      return null;
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** PDF：优先 pdftotext，失败返回提示 */
function extractPdf(filePath) {
  return new Promise((resolve) => {
    execFile(
      'pdftotext',
      ['-enc', 'UTF-8', '-nopgbrk', filePath, '-'],
      { maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({
            text: '',
            warning: '未检测到 pdftotext，PDF 文本未提取（可安装 poppler 或改用 OCR）'
          });
        } else {
          resolve({ text: stdout });
        }
      }
    );
  });
}

/** 解析单个文件为纯文本 */
async function parseFile(filePath) {
  const ext = extOf(filePath);

  if (TEXT_EXT.includes(ext)) {
    return { text: fs.readFileSync(filePath, 'utf8') };
  }
  if (IMAGE_EXT.includes(ext)) {
    return {
      text: '',
      warning: '图片未做 OCR，仅入库为素材（供图像生成时选用）'
    };
  }
  if (ext === '.docx') {
    return { text: await extractOoxml(filePath, ['word/']) };
  }
  if (ext === '.pptx') {
    return { text: await extractOoxml(filePath, ['ppt/slides/']) };
  }
  if (ext === '.xlsx') {
    return { text: await extractOoxml(filePath, ['xl/sharedStrings']) };
  }
  if (ext === '.pdf') {
    return extractPdf(filePath);
  }
  if (ext === '.doc' || ext === '.ppt') {
    return {
      text: '',
      warning: '旧版二进制 Office 格式无法直接解析，请另存为 docx/pptx'
    };
  }
  return { text: fs.readFileSync(filePath, 'utf8').slice(0, 200000) };
}

/** 按段落 + 长度切块 */
function chunk(text) {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paras = clean.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const chunks = [];
  let buf = '';

  const push = () => {
    if (buf.trim()) chunks.push(buf.trim());
    buf = '';
  };

  for (const p of paras) {
    if (p.length > CHUNK_SIZE) {
      push();
      for (let i = 0; i < p.length; i += CHUNK_SIZE - CHUNK_OVERLAP) {
        chunks.push(p.slice(i, i + CHUNK_SIZE));
      }
      continue;
    }
    if ((buf + '\n\n' + p).length > CHUNK_SIZE) {
      const tail = buf.slice(-CHUNK_OVERLAP);
      push();
      buf = tail + '\n\n' + p;
    } else {
      buf = buf ? `${buf}\n\n${p}` : p;
    }
  }
  push();
  return chunks;
}

function cosine(a, b) {
  if (!a.length || !b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/** 入库并向量化 */
async function ingest({ filePath, name, category, tags }) {
  const assetId = store.uid('asset');
  const ext = extOf(filePath);
  const kind = IMAGE_EXT.includes(ext)
    ? 'image'
    : DOC_EXT.includes(ext)
      ? 'document'
      : 'text';

  let parsed = { text: '', warning: '' };
  try {
    parsed = await parseFile(filePath);
  } catch (e) {
    parsed = { text: '', warning: `解析失败：${e.message}` };
  }

  const chunks = chunk(parsed.text || '');
  let vectors = [];
  let embedWarning = '';

  if (chunks.length) {
    try {
      vectors = await gw.embed(chunks);
    } catch (e) {
      embedWarning = `向量化失败：${e.message}`;
    }
  }

  const record = {
    id: assetId,
    name: name || path.basename(filePath),
    filePath,
    ext,
    kind,
    category: category || 'other',
    tags: tags || [],
    size: fs.statSync(filePath).size,
    parsedAt: new Date().toISOString(),
    parseStatus: parsed.text ? 'parsed' : parsed.warning ? 'partial' : 'skipped',
    warning: [parsed.warning, embedWarning].filter(Boolean).join('；'),
    chunkCount: chunks.length,
    vectorCount: vectors.length,
    textPreview: (parsed.text || '').slice(0, 400)
  };

  const existing = store.read('assets', []);
  existing.push(record);
  await store.write('assets', existing);

  const idx = store.read('chunks', []);
  chunks.forEach((c, i) => {
    idx.push({
      id: `${assetId}_${i}`,
      assetId,
      order: i,
      text: c,
      vector: vectors[i] || []
    });
  });
  await store.write('chunks', idx);

  store.log('kb', {
    event: 'ingest',
    assetId,
    chunks: chunks.length,
    vectors: vectors.length
  });

  return record;
}

/** 语义检索；无向量时退化为关键词匹配 */
async function search(query, topK = 6) {
  const chunks = store.read('chunks', []);
  if (!chunks.length) return [];

  let qVec = [];
  try {
    const [v] = await gw.embed([query]);
    qVec = v || [];
  } catch {
    qVec = [];
  }

  const scored = chunks.map((c) => {
    let score = 0;
    if (qVec.length && c.vector?.length) {
      score = cosine(qVec, c.vector);
    } else {
      const q = query.toLowerCase();
      score = c.text.toLowerCase().includes(q) ? 0.5 : 0;
    }
    return { ...c, score, vector: undefined };
  });

  return scored
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

function assets() {
  return store.read('assets', []);
}

async function removeAsset(id) {
  await store.write(
    'assets',
    store.read('assets', []).filter((a) => a.id !== id)
  );
  await store.write(
    'chunks',
    store.read('chunks', []).filter((c) => c.assetId !== id)
  );
}

module.exports = {
  CATEGORIES,
  ingest,
  search,
  assets,
  removeAsset,
  parseFile,
  chunk,
  readZipEntries
};
