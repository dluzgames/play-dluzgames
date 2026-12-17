const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const AdmZip = require('adm-zip');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'dluzplay2026';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(ADMIN_PASSWORD + '_dluz_play').digest('hex');

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const COVERS_DIR = path.join(UPLOADS_DIR, 'covers');
const DOWNLOADS_DIR = path.join(UPLOADS_DIR, 'downloads');
const UPLOADED_GAMES_DIR = path.join(UPLOADS_DIR, 'games');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PUBLIC_GAMES_DIR = path.join(PUBLIC_DIR, 'games');
const GAMES_FILE = path.join(DATA_DIR, 'games.json');
const SEED_FILE = path.join(ROOT_DIR, 'seed', 'games.seed.json');

for (const dir of [DATA_DIR, UPLOADS_DIR, COVERS_DIR, DOWNLOADS_DIR, UPLOADED_GAMES_DIR, PUBLIC_GAMES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

if (!fs.existsSync(GAMES_FILE)) {
  if (fs.existsSync(SEED_FILE)) {
    fs.copyFileSync(SEED_FILE, GAMES_FILE);
  } else {
    fs.writeFileSync(GAMES_FILE, '[]', 'utf8');
  }
}

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'jogo';
}

function readGames() {
  try {
    const raw = fs.readFileSync(GAMES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGames(games) {
  const tmp = GAMES_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(games, null, 2), 'utf8');
  fs.renameSync(tmp, GAMES_FILE);
}

function computeFormats(game) {
  const formats = [];
  if (game.browserUrl && String(game.browserUrl).trim()) formats.push('browser');
  if (game.apkUrl && String(game.apkUrl).trim()) formats.push('apk');
  if (game.pcUrl && String(game.pcUrl).trim()) formats.push('pc');
  return formats;
}

function sanitizeTags(tagsInput) {
  if (Array.isArray(tagsInput)) {
    return tagsInput.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 12);
  }
  if (typeof tagsInput === 'string') {
    return tagsInput.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12);
  }
  return [];
}

function sanitizeGame(input, existing = null) {
  const now = new Date().toISOString();
  const title = String(input.title || existing?.title || '').trim().slice(0, 120);
  const slug = slugify(input.slug || existing?.slug || title);
  const clean = {
    id: existing?.id || slug,
    slug,
    title,
    tagline: String(input.tagline ?? existing?.tagline ?? '').trim().slice(0, 200),
    description: String(input.description ?? existing?.description ?? '').trim().slice(0, 2500),
    engine: String(input.engine ?? existing?.engine ?? 'HTML5 / JS').trim().slice(0, 60),
    mode: String(input.mode ?? existing?.mode ?? 'Solo').trim().slice(0, 60),
    browserUrl: String(input.browserUrl ?? existing?.browserUrl ?? '').trim(),
    embedMode: input.embedMode === 'external' ? 'external' : 'iframe',
    crossOriginIsolated: Boolean(input.crossOriginIsolated ?? existing?.crossOriginIsolated ?? false),
    apkUrl: String(input.apkUrl ?? existing?.apkUrl ?? '').trim(),
    apkVersion: String(input.apkVersion ?? existing?.apkVersion ?? '').trim().slice(0, 40),
    apkSize: String(input.apkSize ?? existing?.apkSize ?? '').trim().slice(0, 40),
    pcUrl: String(input.pcUrl ?? existing?.pcUrl ?? '').trim(),
    pcVersion: String(input.pcVersion ?? existing?.pcVersion ?? '').trim().slice(0, 40),
    pcSize: String(input.pcSize ?? existing?.pcSize ?? '').trim().slice(0, 40),
    coverUrl: String(input.coverUrl ?? existing?.coverUrl ?? '').trim(),
    youtubeUrl: String(input.youtubeUrl ?? existing?.youtubeUrl ?? '').trim(),
    controls: String(input.controls ?? existing?.controls ?? '').trim().slice(0, 600),
    networkGuide: String(input.networkGuide ?? existing?.networkGuide ?? '').trim().slice(0, 1000),
    featured: Boolean(input.featured ?? existing?.featured ?? false),
    published: Boolean(input.published ?? existing?.published ?? true),
    tags: sanitizeTags(input.tags !== undefined ? input.tags : (existing?.tags || [])),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
  clean.formats = computeFormats(clean);
  return clean;
}

function makeToken() {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const exp = Number(payload);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!verifyToken(token)) {
    return res.status(401).json({ error: 'Sessão expirada ou senha inválida.' });
  }
  next();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Static & Game Frame serving (supports COOP/COEP for Godot 4 Web) ---
function serveGameFiles(baseDir) {
  return (req, res, next) => {
    const slug = slugify(req.params.slug);
    const games = readGames();
    const game = games.find((g) => g.slug === slug);
    if (game?.crossOriginIsolated) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    }
    const targetDir = path.join(baseDir, slug);
    if (!fs.existsSync(targetDir)) return next();
    express.static(targetDir, {
      index: 'index.html',
      setHeaders(r, filePath) {
        if (filePath.endsWith('.wasm')) r.setHeader('Content-Type', 'application/wasm');
        if (filePath.endsWith('.pck')) r.setHeader('Content-Type', 'application/octet-stream');
      }
    })(req, res, next);
  };
}

app.use('/games/:slug', serveGameFiles(PUBLIC_GAMES_DIR));
app.use('/uploads/games/:slug', serveGameFiles(UPLOADED_GAMES_DIR));
app.use('/uploads/covers', express.static(COVERS_DIR, { maxAge: '7d' }));
app.use('/uploads/downloads', express.static(DOWNLOADS_DIR, {
  setHeaders(res, filePath) {
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
  }
}));

// --- Public API ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'play-dluzgames', gamesCount: readGames().filter((g) => g.published).length });
});

app.get('/api/games', (req, res) => {
  const games = readGames()
    .filter((g) => g.published)
    .map((g) => ({ ...g, formats: computeFormats(g) }))
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });
  res.json({ games });
});

app.get('/api/games/:slug', (req, res) => {
  const slug = slugify(req.params.slug);
  const game = readGames().find((g) => g.slug === slug && g.published);
  if (!game) return res.status(404).json({ error: 'Jogo não encontrado.' });
  res.json({ game: { ...game, formats: computeFormats(game) } });
});

// --- Admin Auth & CRUD ---
app.post('/api/admin/login', (req, res) => {
  const password = String(req.body?.password || '');
  if (!password || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Senha incorreta.' });
  }
  res.json({ token: makeToken() });
});

app.get('/api/admin/games', requireAdmin, (req, res) => {
  const games = readGames()
    .map((g) => ({ ...g, formats: computeFormats(g) }))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json({ games });
});

app.post('/api/admin/games', requireAdmin, (req, res) => {
  const games = readGames();
  const game = sanitizeGame(req.body || {});
  if (!game.title) return res.status(400).json({ error: 'Informe o título do jogo.' });
  if (games.some((g) => g.slug === game.slug)) {
    return res.status(409).json({ error: `Já existe um jogo com o slug "${game.slug}".` });
  }
  if (game.featured) games.forEach((g) => { g.featured = false; });
  games.unshift(game);
  writeGames(games);
  res.status(201).json({ game });
});

app.put('/api/admin/games/:slug', requireAdmin, (req, res) => {
  const targetSlug = slugify(req.params.slug);
  const games = readGames();
  const idx = games.findIndex((g) => g.slug === targetSlug);
  if (idx === -1) return res.status(404).json({ error: 'Jogo não encontrado.' });
  const updated = sanitizeGame(req.body || {}, games[idx]);
  if (!updated.title) return res.status(400).json({ error: 'Título inválido.' });
  if (updated.slug !== targetSlug && games.some((g) => g.slug === updated.slug)) {
    return res.status(409).json({ error: `Slug "${updated.slug}" já está em uso.` });
  }
  if (updated.featured) games.forEach((g) => { g.featured = false; });
  games[idx] = updated;
  writeGames(games);
  res.json({ game: updated });
});

app.delete('/api/admin/games/:slug', requireAdmin, (req, res) => {
  const targetSlug = slugify(req.params.slug);
  const games = readGames();
  const next = games.filter((g) => g.slug !== targetSlug);
  if (next.length === games.length) return res.status(404).json({ error: 'Jogo não encontrado.' });
  writeGames(next);
  res.json({ ok: true });
});

// --- File Upload (Cover, APK/PC binary, or HTML5/Godot ZIP) ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 250 * 1024 * 1024 }
});

app.post('/api/admin/upload', requireAdmin, upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    const kind = String(req.body?.kind || 'cover');
    const slug = slugify(req.body?.slug || path.parse(req.file.originalname).name);
    const ext = path.extname(req.file.originalname || '').toLowerCase();

    if (kind === 'cover') {
      const allowed = ['.png', '.jpg', '.jpeg', '.webp'];
      if (!allowed.includes(ext)) return res.status(400).json({ error: 'Use PNG, JPG ou WebP para capa.' });
      const filename = `${slug}-${Date.now()}${ext}`;
      fs.writeFileSync(path.join(COVERS_DIR, filename), req.file.buffer);
      return res.json({ url: `/uploads/covers/${filename}`, sizeBytes: req.file.size });
    }

    if (kind === 'apk' || kind === 'pc') {
      const safeName = `${slug}-${kind}-${Date.now()}${ext || '.bin'}`;
      fs.writeFileSync(path.join(DOWNLOADS_DIR, safeName), req.file.buffer);
      const mb = (req.file.size / (1024 * 1024)).toFixed(1).replace('.0', '') + ' MB';
      return res.json({ url: `/uploads/downloads/${safeName}`, sizeText: mb });
    }

    if (kind === 'webzip') {
      if (ext !== '.zip') return res.status(400).json({ error: 'Envie um arquivo .zip com index.html.' });
      const zip = new AdmZip(req.file.buffer);
      const entries = zip.getEntries();
      const targetRoot = path.join(UPLOADED_GAMES_DIR, slug);
      fs.rmSync(targetRoot, { recursive: true, force: true });
      fs.mkdirSync(targetRoot, { recursive: true });

      // Detect if all entries share a single top-level folder
      const nonEmptyDirs = entries.filter((e) => !e.isDirectory).map((e) => e.entryName.replace(/\\/g, '/'));
      let stripPrefix = '';
      if (nonEmptyDirs.length > 0 && nonEmptyDirs.every((n) => n.includes('/'))) {
        const firstSeg = nonEmptyDirs[0].split('/')[0] + '/';
        if (nonEmptyDirs.every((n) => n.startsWith(firstSeg)) && !nonEmptyDirs.some((n) => n === 'index.html')) {
          stripPrefix = firstSeg;
        }
      }

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        let rel = entry.entryName.replace(/\\/g, '/');
        if (stripPrefix && rel.startsWith(stripPrefix)) rel = rel.slice(stripPrefix.length);
        rel = rel.replace(/^\/+/, '');
        if (!rel || rel.includes('..')) continue;
        const dest = path.resolve(targetRoot, rel);
        if (!dest.startsWith(path.resolve(targetRoot) + path.sep) && dest !== path.resolve(targetRoot)) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, entry.getData());
      }

      if (!fs.existsSync(path.join(targetRoot, 'index.html'))) {
        return res.status(400).json({ error: 'O .zip precisa conter um arquivo index.html na raiz.' });
      }
      return res.json({ url: `/uploads/games/${slug}/index.html` });
    }

    res.status(400).json({ error: 'Tipo de upload inválido.' });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Erro ao processar arquivo.' });
  }
});

// --- Dynamic OpenGraph SSR for /jogar/:slug ---
app.get('/jogar/:slug', (req, res) => {
  const slug = slugify(req.params.slug);
  const game = readGames().find((g) => g.slug === slug && g.published);
  const templatePath = path.join(PUBLIC_DIR, 'index.html');
  let html = fs.readFileSync(templatePath, 'utf8');

  if (game) {
    const title = `${escapeHtml(game.title)} — DLuz Play`;
    const desc = escapeHtml(game.tagline || game.description || 'Jogue agora no DLuz Play.');
    const ogImg = game.coverUrl ? escapeHtml(game.coverUrl) : '';
    html = html
      .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
      .replace(/content="DLuz Play — Jogos Criados com IA"/g, `content="${title}"`)
      .replace(/content="Jogue direto no navegador ou baixe para Android e PC\."/g, `content="${desc}"`);
    if (ogImg) {
      html = html.replace('</head>', `  <meta property="og:image" content="${ogImg}" />\n</head>`);
    }
  }
  res.send(html);
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.use(express.static(PUBLIC_DIR, { maxAge: 0, etag: true }));

app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`DLuz Play online em http://localhost:${PORT}`);
});
