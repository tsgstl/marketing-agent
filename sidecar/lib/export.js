/**
 * 导出引擎：Markdown / HTML / Word(docx) / PDF(打印用 HTML) / PPT(pptx)。
 * docx / pptx 依赖可选包，未安装时给出明确提示而不是崩溃。
 */
const fs = require('fs');
const path = require('path');
const store = require('./store');

const OUT_DIR = store.DIRS.output;

function safeName(s) {
  return String(s || 'untitled')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 60);
}

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 极简 Markdown → HTML（够用即可，不引 markdown 解析器） */
function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;
  let inCode = false;

  const inline = (s) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');

  for (const raw of lines) {
    const line = raw;
    if (/^```/.test(line)) {
      inCode = !inCode;
      out.push(inCode ? '<pre><code>' : '</code></pre>');
      continue;
    }
    if (inCode) {
      out.push(inline(line));
      continue;
    }
    if (/^\s*$/.test(line)) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      const lv = h[1].length;
      out.push(`<h${lv}>${inline(h[2])}</h${lv}>`);
      continue;
    }
    const li = line.match(/^\s*[-*+]\s+(.*)$/);
    if (li) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push('</ul>');
  if (inCode) out.push('</code></pre>');
  return out.join('\n');
}

function htmlDoc(title, body) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  @page { size: A4; margin: 20mm 18mm; }
  body { font-family: "Microsoft YaHei","PingFang SC",sans-serif; color:#1a1a1a; line-height:1.8; font-size:14px; }
  h1 { font-size:24px; border-bottom:2px solid #4b6bfb; padding-bottom:8px; }
  h2 { font-size:18px; margin-top:24px; color:#2b3a67; }
  h3 { font-size:15px; margin-top:18px; color:#3d4d7a; }
  p { margin:8px 0; }
  ul { margin:8px 0 8px 22px; }
  code { background:#f2f3f7; padding:2px 5px; border-radius:3px; font-family:Consolas,monospace; }
  pre { background:#f7f8fb; padding:14px; border-radius:6px; overflow-x:auto; }
  table { border-collapse:collapse; width:100%; margin:12px 0; }
  th,td { border:1px solid #dcdfe8; padding:8px 10px; }
  th { background:#f2f4fa; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

async function exportMarkdown({ title, content }) {
  const name = `${safeName(title)}-${ts()}.md`;
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, content, 'utf8');
  return { path: p, name, format: 'md', size: fs.statSync(p).size };
}

async function exportHtml({ title, content }) {
  const name = `${safeName(title)}-${ts()}.html`;
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, htmlDoc(title, mdToHtml(content)), 'utf8');
  return { path: p, name, format: 'html', size: fs.statSync(p).size };
}

async function exportDocx({ title, content }) {
  let docx;
  try {
    docx = require('docx');
  } catch {
    throw new Error(
      '未安装 docx 依赖。执行 pnpm add -D docx 后可导出 Word；当前可先用 HTML 导出并用 Word 打开另存'
    );
  }

  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = docx;
  const children = [new Paragraph({ text: title, heading: HeadingLevel.TITLE })];

  for (const line of content.split('\n')) {
    if (/^\s*$/.test(line)) {
      children.push(new Paragraph({ text: '' }));
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const map = [
        HeadingLevel.HEADING_1,
        HeadingLevel.HEADING_2,
        HeadingLevel.HEADING_3,
        HeadingLevel.HEADING_4
      ];
      children.push(
        new Paragraph({
          text: h[2],
          heading: map[Math.min(h[1].length, 4) - 1]
        })
      );
      continue;
    }
    const li = line.match(/^\s*[-*+]\s+(.*)$/);
    if (li) {
      children.push(new Paragraph({ text: li[1], bullet: { level: 0 } }));
      continue;
    }
    children.push(
      new Paragraph({ children: [new TextRun({ text: line, size: 22 })] })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  const buf = await Packer.toBuffer(doc);
  const name = `${safeName(title)}-${ts()}.docx`;
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, buf);
  return { path: p, name, format: 'docx', size: buf.length };
}

async function exportPptx({ title, content }) {
  let PptxGenJS;
  try {
    PptxGenJS = require('pptxgenjs');
  } catch {
    throw new Error(
      '未安装 pptxgenjs 依赖。执行 pnpm add -D pptxgenjs 后可导出 PPT'
    );
  }

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const sections = content.split(/^##\s+/m).filter((s) => s.trim());

  const cover = pptx.addSlide();
  cover.background = { color: '0F1115' };
  cover.addText(title, {
    x: 0.8,
    y: 2.4,
    w: 8.4,
    h: 1.2,
    fontSize: 36,
    bold: true,
    color: 'FFFFFF'
  });
  cover.addText(new Date().toLocaleDateString('zh-CN'), {
    x: 0.8,
    y: 3.7,
    fontSize: 14,
    color: '8B93A7'
  });

  for (const sec of sections) {
    const [head, ...rest] = sec.split('\n');
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    slide.addText(head.trim(), {
      x: 0.6,
      y: 0.4,
      w: 8.8,
      h: 0.8,
      fontSize: 24,
      bold: true,
      color: '2B3A67'
    });
    const bullets = rest
      .map((l) => l.replace(/^\s*[-*+]\s+/, '').trim())
      .filter(Boolean)
      .slice(0, 8);
    if (bullets.length) {
      slide.addText(bullets.map((b) => ({ text: b, options: { bullet: true } })), {
        x: 0.8,
        y: 1.4,
        w: 8.4,
        h: 4.6,
        fontSize: 15,
        color: '333333',
        lineSpacing: 26
      });
    }
  }

  const buf = await pptx.write({ outputType: 'nodebuffer' });
  const name = `${safeName(title)}-${ts()}.pptx`;
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, buf);
  return { path: p, name, format: 'pptx', size: buf.length };
}

/** PDF：产出可打印 HTML，用户在预览里 Ctrl+P 另存为 PDF */
async function exportPdf({ title, content }) {
  const name = `${safeName(title)}-${ts()}.print.html`;
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, htmlDoc(title, mdToHtml(content)), 'utf8');
  return {
    path: p,
    name,
    format: 'pdf-via-print',
    size: fs.statSync(p).size,
    hint: '已生成打印版 HTML，打开后 Ctrl+P 选择「另存为 PDF」'
  };
}

const HANDLERS = {
  md: exportMarkdown,
  html: exportHtml,
  docx: exportDocx,
  pptx: exportPptx,
  pdf: exportPdf
};

async function run(format, payload) {
  const fn = HANDLERS[format];
  if (!fn) throw new Error(`不支持的导出格式：${format}`);
  const res = await fn(payload);
  store.log('export', { format, name: res.name, size: res.size });
  return res;
}

function listOutputs() {
  return fs
    .readdirSync(OUT_DIR)
    .map((name) => {
      const p = path.join(OUT_DIR, name);
      const st = fs.statSync(p);
      return {
        name,
        path: p,
        size: st.size,
        mtime: st.mtime.toISOString(),
        format: path.extname(name).replace('.', '')
      };
    })
    .sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
}

module.exports = { run, listOutputs, mdToHtml, htmlDoc, OUT_DIR };
