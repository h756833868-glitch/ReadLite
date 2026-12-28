// ReadLite - 核心服务单元测试（非 GUI，用纯 Node 验证 TxtReaderService）
// 验证：编码识别、章节解析、分页逻辑

const fs = require('fs');
const path = require('path');

// TxtReaderService 依赖 electron 的 app.getPath，这里 mock
const mockApp = { getPath: () => path.join(__dirname, '..', 'test', 'userdata') };
const Module = require('module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'electron') return require.resolve('electron');
  return origResolve.call(this, request, ...args);
};

const { TxtReaderService, CHAPTER_RE } = require('../src/main/TxtReaderService');

let pass = 0, fail = 0;
function assert(name, cond) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name); }
}

console.log('=== 测试1: UTF-8 文件读取 ===');
const r1 = new TxtReaderService();
const utf8 = r1.readFile(path.join(__dirname, 'sample.txt'));
assert('编码识别为 utf8', utf8.encoding === 'utf8');
assert('字符数 > 0', utf8.totalChars > 0);
assert('识别到章节（>=10章）', utf8.chapterCount >= 10);
assert('文件大小 > 0', utf8.size > 0);
console.log('  章节数:', utf8.chapterCount, '| 首章:', r1.chapters[0] && r1.chapters[0].title);

console.log('=== 测试2: GBK 编码识别 ===');
const iconv = require('iconv-lite');
const gbkBuf = iconv.encode('第一章 测试\n这是一段中文内容\n第二章 继续\n', 'gbk');
fs.writeFileSync(path.join(__dirname, 'gbk.txt'), gbkBuf);
const r2 = new TxtReaderService();
const gbk = r2.readFile(path.join(__dirname, 'gbk.txt'));
assert('识别为 gbk', gbk.encoding === 'gbk');
assert('内容正确解码', r2.getText().includes('这是一段中文内容'));
assert('GBK章节识别', r2.chapters.length >= 2);

console.log('=== 测试3: UTF-8 BOM ===');
const bomBuf = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('第一章 BOM测试\n正文内容\n', 'utf8')]);
fs.writeFileSync(path.join(__dirname, 'bom.txt'), bomBuf);
const r3 = new TxtReaderService();
const bom = r3.readFile(path.join(__dirname, 'bom.txt'));
assert('识别 BOM 为 utf8', bom.encoding === 'utf8');
assert('BOM 不残留', !r3.getText().includes('\uFEFF'));

console.log('=== 测试4: 章节定位 ===');
const r4 = new TxtReaderService();
r4.readFile(path.join(__dirname, 'sample.txt'));
const ch = r4.getChapterAt(100);
assert('能定位章节', ch !== null && ch.title !== undefined);
console.log('  offset=100 所在章节:', ch && ch.title);

console.log('=== 测试5: 章节正则 ===');
assert('匹配"第一章"', CHAPTER_RE.test('第一章 初入江湖'));
assert('匹配"第12章"', CHAPTER_RE.test('第12章 风起'));
assert('匹配"序章"', CHAPTER_RE.test('序章'));
assert('匹配"楔子"', CHAPTER_RE.test('楔子'));
assert('不匹配普通句子', !CHAPTER_RE.test('他走在路上，天色渐暗。'));

console.log('\n======== 结果: ' + pass + ' 通过, ' + fail + ' 失败 ========');
process.exit(fail > 0 ? 1 : 0);
