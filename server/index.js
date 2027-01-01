// ToolPool review server: receives tools the app submits (with the person's consent)
// and shows them to the owner on a password-protected page. No secrets live in this file.
const crypto = require('node:crypto');
const express = require('express');
const { BlobServiceClient } = require('@azure/storage-blob');

const { STORAGE_CONNECTION, APP_KEY, REVIEW_PASSWORD, PORT = 8080 } = process.env;
const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const MAX_PER_HOUR = 40;

const container = BlobServiceClient.fromConnectionString(STORAGE_CONNECTION).getContainerClient('tools');
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '45mb' }));

const same = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const hits = new Map();
const limited = (ip) => {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_HOUR;
};

const imageType = (buf) => {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  return null;
};

app.get('/health', (_req, res) => res.json({ ok: true }));

app.post('/api/submit', async (req, res) => {
  if (!same(req.get('x-toolpool-key'), APP_KEY)) return res.status(401).json({ error: 'Not allowed' });
  if (limited(req.ip)) return res.status(429).json({ error: 'Too many submissions' });
  const b = req.body ?? {};
  if (b.consent !== true) return res.status(400).json({ error: 'Consent is required' });
  const name = text(b.name, 120);
  if (!name) return res.status(400).json({ error: 'Tool name is required' });
  const photos = Array.isArray(b.photos) ? b.photos.slice(0, MAX_PHOTOS) : [];
  const files = [];
  for (const p of photos) {
    const buf = Buffer.from(typeof p === 'string' ? p : '', 'base64');
    const type = imageType(buf);
    if (!type || buf.length > MAX_PHOTO_BYTES) return res.status(400).json({ error: 'Photos must be JPEG or PNG under 6 MB' });
    files.push({ buf, type });
  }
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(4).toString('hex')}`;
  const record = {
    id,
    receivedAt: new Date().toISOString(),
    submitter: text(b.submitter, 80),
    name,
    brand: text(b.brand, 80),
    model: text(b.model, 80),
    category: text(b.category, 40),
    condition: text(b.condition, 40),
    description: text(b.description, 1000),
    accessories: text(b.accessories, 300),
    location: text(b.location, 80),
    photos: files.length,
  };
  try {
    await container.createIfNotExists();
    const json = JSON.stringify(record);
    await container.getBlockBlobClient(`${id}/tool.json`).upload(json, Buffer.byteLength(json), {
      blobHTTPHeaders: { blobContentType: 'application/json' },
    });
    for (const [i, f] of files.entries()) {
      await container.getBlockBlobClient(`${id}/${i}`).upload(f.buf, f.buf.length, { blobHTTPHeaders: { blobContentType: f.type } });
    }
    res.json({ ok: true, id });
  } catch (e) {
    console.error('submit failed', e);
    res.status(500).json({ error: 'Could not save' });
  }
});

const owner = (req, res, next) => {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  const [user, ...rest] = scheme === 'Basic' ? Buffer.from(token ?? '', 'base64').toString().split(':') : [];
  if (user === 'rob' && same(rest.join(':'), REVIEW_PASSWORD)) return next();
  res.set('WWW-Authenticate', 'Basic realm="ToolPool review"').status(401).send('Sign in');
};

const allRecords = async () => {
  await container.createIfNotExists();
  const out = [];
  for await (const blob of container.listBlobsFlat()) {
    if (!blob.name.endsWith('/tool.json')) continue;
    const buf = await container.getBlobClient(blob.name).downloadToBuffer();
    out.push(JSON.parse(buf.toString()));
  }
  return out.sort((a, b) => b.id.localeCompare(a.id));
};

app.get('/review', owner, async (_req, res) => {
  try {
    const rows = await allRecords();
    const cards = rows
      .map((r) => {
        const imgs = Array.from({ length: r.photos }, (_, i) => `<img src="/review/photo/${esc(r.id)}/${i}" alt="${esc(r.name)} photo ${i + 1}">`).join('');
        const fact = (label, v) => (v ? `<div><b>${label}:</b> ${esc(v)}</div>` : '');
        return `<section><h2>${esc(r.name)}</h2><div class="imgs">${imgs}</div>
${fact('From', r.submitter)}${fact('Brand', r.brand)}${fact('Model', r.model)}${fact('Category', r.category)}${fact('Condition', r.condition)}${fact('Accessories', r.accessories)}${fact('Location', r.location)}${fact('Description', r.description)}
<small>${esc(r.receivedAt)}</small>
<form method="post" action="/review/delete/${esc(r.id)}" onsubmit="return confirm('Delete this submission?')"><button>Delete</button></form></section>`;
      })
      .join('');
    res.type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ToolPool review</title>
<style>body{font-family:system-ui;background:#f5f6f0;margin:auto;padding:16px;max-width:900px}h1{color:#183f31}section{background:#fff;border-radius:14px;padding:14px;margin:12px 0}.imgs img{height:140px;margin:4px;border-radius:8px;object-fit:contain;background:#eee}button{background:#a33;color:#fff;border:0;padding:8px 14px;border-radius:8px}small{color:#666;display:block;margin:6px 0}</style>
<h1>ToolPool submissions (${rows.length})</h1>${cards || '<p>Nothing submitted yet.</p>'}`);
  } catch (e) {
    console.error('review failed', e);
    res.status(500).send('Error');
  }
});

app.get('/review/photo/:id/:n', owner, async (req, res) => {
  if (!/^[\w-]+$/.test(req.params.id) || !/^\d$/.test(req.params.n)) return res.status(400).end();
  try {
    const blob = container.getBlobClient(`${req.params.id}/${req.params.n}`);
    const props = await blob.getProperties();
    res.type(props.contentType ?? 'image/jpeg').send(await blob.downloadToBuffer());
  } catch {
    res.status(404).end();
  }
});

app.post('/review/delete/:id', owner, async (req, res) => {
  if (!/^[\w-]+$/.test(req.params.id)) return res.status(400).end();
  for await (const blob of container.listBlobsFlat({ prefix: `${req.params.id}/` })) {
    await container.deleteBlob(blob.name);
  }
  res.redirect('/review');
});

app.listen(PORT, () => console.log(`ToolPool review server on ${PORT}`));
