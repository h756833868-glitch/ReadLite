// ReadLite - TXT 文件读取服务（主进程）
// 负责读取本地 TXT、编码自动识别、大文件分块读取、章节识别

const fs = require('fs');
const iconv = require('iconv-lite');
const jschardet = require('jschardet');

// 章节标题正则（常见中文小说章节格式）
const CHAPTER_RE = /^\s*(第[0-9零一二三四五六七八九十百千万两〇]+[章卷回节部集篇]|[0-9]{1,4}[、.．]\s*\S|序章|楔子|前言|后记|番外|尾声|引子|终章|尾声)\s*.*$/;
const CHAPTER_TITLE_RE = /^\s*(第[0-9零一二三四五六七八九十百千万两〇]+[章卷回节部集篇]|序章|楔子|前言|后记|番外|尾声|引子|终章)\s*.*$/;

class TxtReaderService {
  constructor() {
    this.filePath = null;
    this.encoding = 'utf8';
    this.chapters = [];        // [{ title, index, start }]
    this.totalChars = 0;
    this.buffer = null;        // 解码后的完整文本（内存中）
  }

  /**
   * 读取并解码整个文件（内存模式，适用于绝大多数小说）
   */
  readFile(filePath) {
    const stat = fs.statSync(filePath);
    const raw = fs.readFileSync(filePath);

    // 自动识别编码
    this.encoding = this._detectEncoding(raw);
    const text = iconv.decode(raw, this.encoding);

    this.filePath = filePath;
    this.buffer = text;
    this.totalChars = text.length;
    this._parseChapters(text);

    return {
      filePath,
      encoding: this.encoding,
      totalChars: this.totalChars,
      chapterCount: this.chapters.length,
      size: stat.size
    };
  }

  _detectEncoding(raw) {
    // 1. UTF-8 BOM
    if (raw.length >= 3 && raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF) {
      return 'utf8';
    }
    // 2. UTF-16 LE/BE BOM
    if (raw.length >= 2 && raw[0] === 0xFF && raw[1] === 0xFE) return 'utf16le';
    if (raw.length >= 2 && raw[0] === 0xFE && raw[1] === 0xFF) return 'utf16be';

    // 3. 先尝试 UTF-8 严格解码（不替换非法字符）
    const sample = raw.slice(0, 65536);
    const utf8Ok = iconv.decode(sample, 'utf8');
    // 检查是否含替换字符（说明不是合法 UTF-8）
    if (!utf8Ok.includes('\uFFFD')) {
      return 'utf8';
    }

    // 4. 用 jschardet 猜测
    const det = jschardet.detect(raw);
    if (det && det.encoding) {
      const enc = det.encoding.toLowerCase();
      if (enc.includes('gb') || enc === 'gb2312' || enc === 'gb18030') return 'gbk';
      if (enc.includes('big5')) return 'big5';
      if (enc.includes('utf')) return 'utf8';
    }

    // 5. 默认 GBK（中文场景最常见）
    return 'gbk';
  }

  /**
   * 解析章节标题及位置
   */
  _parseChapters(text) {
    this.chapters = [];
    const lines = text.split(/\r?\n/);
    let charIndex = 0;
    const lineBreaks = text.matchAll(/\r?\n/g);
    let lastChapter = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.length > 0 && trimmed.length <= 40 && CHAPTER_RE.test(trimmed)) {
        // 去重：若与前一个章节标题相同且位置非常接近（同一标题行重复），跳过
        if (lastChapter && lastChapter.title === trimmed &&
            (charIndex - lastChapter.charIndex) < 500) {
          // 跳过重复标题
        } else {
          const ch = {
            title: trimmed,
            lineIndex: i,
            charIndex: charIndex
          };
          this.chapters.push(ch);
          lastChapter = ch;
        }
      }
      const nextBreak = lineBreaks.next().value;
      if (nextBreak) charIndex = nextBreak.index + nextBreak[0].length;
    }
  }

  /**
   * 获取当前字符偏移所在的章节
   */
  getChapterAt(charOffset) {
    let current = null;
    for (const ch of this.chapters) {
      if (ch.charIndex <= charOffset) {
        current = ch;
      } else {
        break;
      }
    }
    return current;
  }

  /**
   * 获取章节列表（精简）
   */
  getChapters() {
    return this.chapters.map(c => ({ title: c.title, charIndex: c.charIndex }));
  }

  getText() {
    return this.buffer || '';
  }

  getInfo() {
    return {
      filePath: this.filePath,
      encoding: this.encoding,
      totalChars: this.totalChars,
      chapters: this.getChapters()
    };
  }
}

module.exports = { TxtReaderService, CHAPTER_RE, CHAPTER_TITLE_RE };
