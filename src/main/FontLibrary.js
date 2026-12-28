
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const MAX_FONT_BYTES = 32 * 1024 * 1024;
const FONT_NAME = /^([a-f0-9]{64})--(.+)\.(ttf|otf|woff|woff2)$/i;
const FONT_HEADERS = {
  '.ttf': ['00010000', '74727565'],
  '.otf': ['4f54544f'],
  '.woff': ['774f4646'],
  '.woff2': ['774f4632']
};

class FontLibrary {
  constructor(userData) {
    this.directory = path.join(userData, 'fonts');
  }

  async list() {
    let entries;
    try {
      entries = await fs.readdir(this.directory, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
    return entries.flatMap(entry => {
      const font = entry.isFile() && entry.name.match(FONT_NAME);
      return font ? [{ id: 'readlite-font-' + font[1], name: font[2], filename: entry.name }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  async importFiles(files) {
    await fs.mkdir(this.directory, { recursive: true });
    const existing = new Set((await this.list()).map(font => font.id));
    const result = { added: 0, duplicates: 0, failed: [] };
    for (const file of files) {
      const filename = path.basename(file);
      const extension = path.extname(file).toLowerCase();
      try {
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size > MAX_FONT_BYTES || !FONT_HEADERS[extension]) {
          throw new Error('Unsupported font file');
        }
        const bytes = await fs.readFile(file);
        if (bytes.length < 12 || bytes.length > MAX_FONT_BYTES ||
            !FONT_HEADERS[extension].includes(bytes.subarray(0, 4).toString('hex'))) {
          throw new Error('Invalid font header');
        }
        const hash = createHash('sha256').update(bytes).digest('hex');
        const id = 'readlite-font-' + hash;
        if (existing.has(id)) {
          result.duplicates++;
          continue;
        }
        const name = path.basename(filename, path.extname(filename)).slice(0, 100);
        await fs.writeFile(path.join(this.directory, hash + '--' + name + extension), bytes, { flag: 'wx' });
        existing.add(id);
        result.added++;
      } catch (error) {
        if (error.code === 'EEXIST') result.duplicates++;
        else result.failed.push(filename);
      }
    }
    return result;
  }

  async read(id) {
    if (typeof id !== 'string' || !/^readlite-font-[a-f0-9]{64}$/.test(id)) return null;
    const font = (await this.list()).find(entry => entry.id === id);
    if (!font) return null;
    const file = path.join(this.directory, font.filename);
    try {
      const stat = await fs.stat(file);
      if (stat.size > MAX_FONT_BYTES) return null;
      return await fs.readFile(file);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
}

module.exports = { FontLibrary };
