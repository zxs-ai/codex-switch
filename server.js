const http  = require('http');
const fs    = require('fs');
const path  = require('path');
const os    = require('os');
const { execFileSync, spawn } = require('child_process');
const PORT  = 7824;
const ZSHRC = path.join(os.homedir(), '.zshrc');

const BLOCK_START = '# Codex CLI Configuration (Proxy)';
const BLOCK_END   = '# /Codex CLI Configuration';

function buildBlock(apiKey, baseUrl) {
  return [
    BLOCK_START,
    `export OPENAI_API_KEY="${apiKey}"`,
    `export OPENAI_BASE_URL="${baseUrl}"`,
    BLOCK_END,
  ].join('\n');
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyToZshrc(apiKey, baseUrl) {
  let content = fs.existsSync(ZSHRC) ? fs.readFileSync(ZSHRC, 'utf8') : '';
  const newBlock = buildBlock(apiKey, baseUrl);

  const blockPattern = new RegExp(
    escapeRegex(BLOCK_START) + '[\\s\\S]*?' + escapeRegex(BLOCK_END)
  );

  const replaced = content.replace(blockPattern, newBlock);
  if (replaced !== content) {
    content = replaced;
  } else {
    content = content
      .split('\n')
      .filter(l => !/OPENAI_API_KEY|OPENAI_BASE_URL/.test(l))
      .join('\n')
      .trimEnd();
    content += '\n\n' + newBlock + '\n';
  }

  fs.writeFileSync(ZSHRC, content, 'utf8');
}

function openZshrc() {
  try {
    spawn('open', [ZSHRC], { detached: true, stdio: 'ignore' }).unref();
  } catch (e) {
    console.error('open failed:', e.message);
  }
}

// ── HTTP Server ──────────────────────────────────────────
const server = http.createServer((req, res) => {
  // CORS: 仅允许本地请求
  const allowedOrigins = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];
  const origin = req.headers.origin;
  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // GET / → serve UI
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
    return;
  }

  // GET /read-zshrc
  if (req.method === 'GET' && req.url === '/read-zshrc') {
    try {
      const content = fs.existsSync(ZSHRC) ? fs.readFileSync(ZSHRC, 'utf8') : '(文件不存在)';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, content }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, msg: e.message }));
    }
    return;
  }

  // POST /apply  body: { apiKey, baseUrl }
  if (req.method === 'POST' && req.url === '/apply') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { apiKey, baseUrl } = JSON.parse(body);
        if (!apiKey)  throw new Error('OPENAI_API_KEY 不能为空');
        if (!baseUrl) throw new Error('OPENAI_BASE_URL 不能为空');

        applyToZshrc(apiKey, baseUrl);
        openZshrc();

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, msg: e.message }));
      }
    });
    return;
  }

  // POST /source
  if (req.method === 'POST' && req.url === '/source') {
    try {
      const lines = [
        'try',
        '  tell application "Terminal"',
        '    do script "source ~/.zshrc && echo \\\\"✅ Codex 配置已生效！\\\\"" in front window',
        '  end tell',
        'end try'
      ];
      const args = lines.flatMap(l => ['-e', l]);
      execFileSync('osascript', args);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, msg: e.message }));
    }
    return;
  }

  res.writeHead(404); res.end();
});

server.listen(PORT, () => {
  console.log(`✅ 运行中 → 浏览器打开 http://localhost:${PORT}`);
  console.log(`   写入文件: ${ZSHRC}`);
});
