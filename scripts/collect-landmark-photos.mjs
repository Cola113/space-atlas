#!/usr/bin/env node
/**
 * 下载并归类「星际图鉴」地标配图素材。
 *
 * 输入：work/landmark-photos/plan.json（策划清单）
 * 输出：work/landmark-photos/originals/<body>/<feature>/<n>-<slug>.<ext>
 *       work/landmark-photos/manifest.json（分类、来源、许可、尺寸）
 *       work/landmark-photos/summary.md（人读摘要）
 *
 * 许可策略：
 *  - NASA 图库条目按 NASA Media Usage Guidelines 可再使用；条目若含第三方
 *    © / All rights reserved 且未标 CC 许可，则跳过并记录。
 *  - Wikimedia Commons 只接受 Public domain / CC0 / CC BY / CC BY-SA，
 *    许可缺失或其它协议一律跳过。
 *
 * 用法：node scripts/collect-landmark-photos.mjs [planPath]
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../work/landmark-photos/', import.meta.url));
const planPath = process.argv[2] ? join(process.cwd(), process.argv[2]) : join(root, 'plan.json');
const outRoot = join(root, 'originals');
const UA = 'SpaceAtlas/1.0 (landmark photo curation; contact: local)';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const ALLOWED_COMMONS = /^(public domain|pd\b|pd-|cc0|cc by(-sa)?( \d(\.\d)?)?$)/i;

const plan = JSON.parse(await readFile(planPath, 'utf8'));
const suffix = /plan(-[a-z0-9-]+)\.json$/i.exec(planPath)?.[1] ?? '';
const manifest = { generatedAt: new Date().toISOString(), plan: relative(process.cwd(), planPath), policy: plan.policy, targets: [], skipped: [] };
let downloaded = 0, bytes = 0;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const exists = async path => { try { await access(path); return true; } catch { return false; } };
const slug = s => String(s).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-|-$/g, '');
const clean = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function getJson(url, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      try { return JSON.parse(text); } catch { throw new Error(`non-JSON response: ${text.slice(0, 80)}`); }
    } catch (error) { last = error; await sleep(1500 * (i + 1)); }
  }
  throw last;
}

async function download(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (!/^image\//i.test(type)) throw new Error(`not an image (${type})`);
  const buffer = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buffer);
  return buffer;
}

function nasaPickAsset(hrefs) {
  const usable = hrefs.filter(h => !/\.(tiff?|mp4|mov|webm)$/i.test(h));
  const rank = h => (/~orig\.(jpe?g|png)$/i.test(h) ? 0 : /~large\.(jpe?g|png)$/i.test(h) ? 1 : /~medium\.(jpe?g|png)$/i.test(h) ? 2 : /~small\./i.test(h) ? 4 : 3);
  return usable.sort((a, b) => rank(a) - rank(b))[0];
}

async function nasaPhoto(id) {
  const data = (await getJson(`https://images-api.nasa.gov/search?nasa_id=${encodeURIComponent(id)}`)).collection?.items?.[0]?.data?.[0];
  if (!data) throw new Error('NASA id not found');
  const credit = clean(data.secondary_creator || data.photographer || data.center);
  if (/all rights reserved|©(?!\s*cc)|copyright(?!\s*status)/i.test(credit) && !/cc by/i.test(credit))
    throw new Error(`third-party rights notice: ${credit}`);
  const asset = await getJson(`https://images-api.nasa.gov/asset/${encodeURIComponent(id)}`);
  const href = nasaPickAsset((asset.collection?.items || []).map(i => i.href));
  if (!href) throw new Error('no downloadable image asset');
  const ext = (extname(new URL(href).pathname) || '.jpg').toLowerCase();
  const license = /cc by/i.test(credit) ? 'CC BY (as credited)' : 'NASA-PD';
  return {
    key: id, ext, url: href, title: clean(data.title), description: clean(data.description).slice(0, 400),
    credit, license, licenseUrl: '', date: data.date_created || '', sourcePage: `https://images.nasa.gov/details/${id}`,
    role: /illustration|artist|concept|animation/i.test(`${data.title} ${data.description}`) ? 'still/illustration' : 'observation',
  };
}

async function commonsPhoto(title) {
  const params = new URLSearchParams({
    action: 'query', titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata|size',
    iiurlwidth: '1600', format: 'json', origin: '*',
  });
  const pages = (await getJson(`${COMMONS_API}?${params}`)).query?.pages || {};
  const page = Object.values(pages).find(p => p.imageinfo?.[0]);
  if (!page) throw new Error('Commons file not found');
  const info = page.imageinfo[0], meta = info.extmetadata || {};
  const license = clean(meta.LicenseShortName?.value);
  if (!license || !ALLOWED_COMMONS.test(license)) throw new Error(`license not allowed: ${license || 'unknown'}`);
  const url = info.thumburl || info.url;
  if (!url) throw new Error('no file url');
  const ext = (extname(new URL(url).pathname) || '.jpg').toLowerCase();
  const description = clean(meta.ImageDescription?.value).slice(0, 400);
  return {
    key: title.replace(/^File:/, '').replace(/ /g, '_'), ext, url,
    title: title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
    description, credit: clean(meta.Artist?.value) || 'Wikimedia Commons',
    license, licenseUrl: clean(meta.LicenseUrl?.value), date: clean(meta.DateTimeOriginal?.value),
    sourcePage: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_')).replace(/%3A/g, ':')}`,
    role: /illustration|artist|concept/i.test(`${title} ${description}`) ? 'illustration' : 'observation',
    width: info.width, height: info.height,
  };
}

for (const target of plan.targets) {
  const entry = { body: target.body, feature: target.feature, kind: target.kind, photos: [], status: 'ok' };
  const dir = join(outRoot, target.body, target.feature);
  await mkdir(dir, { recursive: true });
  let index = 0;
  for (const pick of target.picks) {
    index += 1;
    try {
      const photo = pick.provider === 'nasa' ? await nasaPhoto(pick.id) : await commonsPhoto(pick.title);
      if (photo.role === 'illustration') throw new Error('illustration / artist concept skipped');
      const name = `${String(index).padStart(2, '0')}-${slug(photo.key.replace(/\.[a-z0-9]+$/i, ''))}${photo.ext}`;
      const dest = join(dir, name);
      const buffer = await exists(dest) ? await readFile(dest) : await download(photo.url, dest);
      const sha = createHash('sha256').update(buffer).digest('hex').slice(0, 16);
      const meta = await sharp(dest).metadata();
      if (!meta.width || meta.width < 640) throw new Error(`too small: ${meta.width}x${meta.height}`);
      const record = {
        file: relative(root, dest).replaceAll('\\', '/'), provider: pick.provider, sourceId: photo.key,
        title: photo.title, credit: photo.credit, license: photo.license, licenseUrl: photo.licenseUrl,
        sourcePage: photo.sourcePage, date: photo.date, width: meta.width, height: meta.height,
        bytes: buffer.length, sha256_16: sha, role: photo.role, description: photo.description,
      };
      entry.photos.push(record);
      downloaded += 1; bytes += buffer.length;
      console.log(`  ok   ${target.body}/${target.feature}/${name} (${meta.width}x${meta.height}, ${(buffer.length / 1024).toFixed(0)} KB, ${photo.license})`);
      await sleep(pick.provider === 'commons' ? 1400 : 180);
    } catch (error) {
      manifest.skipped.push({ body: target.body, feature: target.feature, pick, reason: error.message });
      console.log(`  skip ${target.body}/${target.feature} ${pick.id || pick.title}: ${error.message}`);
    }
  }
  entry.status = entry.photos.length ? 'ok' : 'missing';
  manifest.targets.push(entry);
}

const covered = manifest.targets.filter(t => t.photos.length).length;
const gaps = manifest.targets.filter(t => !t.photos.length).map(t => `${t.body}/${t.feature}`);
manifest.summary = {
  landmarksPlanned: manifest.targets.length, landmarksWithPhotos: covered, photos: downloaded,
  skipped: manifest.skipped.length, bytes, megabytes: +(bytes / 1048576).toFixed(2), gaps,
};
await writeFile(join(root, `manifest${suffix}.json`), JSON.stringify(manifest, null, 2));

const lines = [
  '# 地标配图素材下载摘要', '',
  `- 生成时间：${manifest.generatedAt}`,
  `- 目标地标：${manifest.summary.landmarksPlanned}，已配到图：${manifest.summary.landmarksWithPhotos}`,
  `- 已下载图片：${manifest.summary.photos} 张，共 ${manifest.summary.megabytes} MB`,
  `- 跳过条目：${manifest.summary.skipped}`,
  `- 无图地标：${gaps.join('、') || '无'}`, '',
  '| 天体 | 地标 | 类型 | 张数 | 许可 |', '|---|---|---|---|---|',
  ...manifest.targets.map(t => `| ${t.body} | ${t.feature} | ${t.kind} | ${t.photos.length} | ${[...new Set(t.photos.map(p => p.license))].join(' / ') || '—'} |`),
  '', '## 跳过明细', '',
  ...(manifest.skipped.length ? manifest.skipped.map(s => `- ${s.body}/${s.feature} · ${s.pick.id || s.pick.title}：${s.reason}`) : ['- 无']),
];
await writeFile(join(root, `summary${suffix}.md`), lines.join('\n') + '\n');

const creditLines = [
  `# 地标配图署名清单${suffix ? '（扩展）' : ''}`, '',
  `共 ${downloaded} 张。卡片与致谢页按此逐条署名；NASA 条目遵循 NASA Media Usage Guidelines。`, '',
];
for (const target of manifest.targets) {
  creditLines.push(`## ${target.body} / ${target.feature}（${target.kind}）`, '');
  for (const photo of target.photos) {
    creditLines.push(`- **${photo.title}**`, `  - 文件：\`${photo.file}\``, `  - 来源：${photo.sourcePage}`,
      `  - 署名：${photo.credit || 'NASA'} · ${photo.license}${photo.licenseUrl ? ' · ' + photo.licenseUrl : ''}`,
      `  - 观测/发布：${photo.date || '—'} · ${photo.width}×${photo.height} · ${(photo.bytes / 1024).toFixed(0)} KB`);
  }
  creditLines.push('');
}
await writeFile(join(root, `credits${suffix}.md`), creditLines.join('\n'));

console.log(`\n完成：${downloaded} 张，${(bytes / 1048576).toFixed(1)} MB；有图地标 ${covered}/${manifest.targets.length}`);
