# ReadLite

隐蔽式悬浮 TXT 阅读器 —— 一款类似迷你提词器的 Windows 悬浮阅读工具。

把本地 TXT 文件内容以单行/双行形式悬浮显示在其它应用窗口上方，占用极少屏幕空间，不影响正常使用。

## 特性

- ✅ 始终置顶、无边框、透明背景、可调透明度
- ✅ 鼠标穿透（点击直达下层应用，Esc 退出）
- ✅ 三种阅读模式：横向字幕滚动 / 定时分页 / 纵向提词器
- ✅ 单行 / 双行显示，自由切换
- ✅ 每行字数、显示行数严格按设置生效（含标点）
- ✅ 窗口自动适配尺寸（根据行数/字数/字号收缩，消除空白）
- ✅ 切换动画（无动画 / 淡入淡出 / 直接显示）
- ✅ 全局快捷键 F8 隐藏/恢复、F9 播放/暂停、F10 切换模式
- ✅ 自动识别 UTF-8 / GBK / GB2312 / Big5 编码
- ✅ 章节识别与跳转、阅读进度记忆、书签管理、最近阅读
- ✅ 护眼配色预设（黑夜/豆沙绿/护眼黄/浅蓝/纸白）
- ✅ 安装包支持密码保护（防止随意安装）
- ✅ 系统托盘驻留，关闭设置窗口不退出
- ✅ 完全本地运行，不联网、不上传、无需登录

## 快速开始

```bash
# 开发模式
npm install
npm start

# 运行单元测试
node test/unit-test.js

# 打包（便携版 + 安装包）
npx electron-builder --win portable
npx electron-builder --win nsis
```

> 注意：在某些沙箱/无头环境中需去除 `ELECTRON_RUN_AS_NODE` 环境变量：
> `env -u ELECTRON_RUN_AS_NODE npx electron .`

## 项目结构

```
ReadLite/
├── src/
│   ├── main/               # 主进程
│   │   ├── main.js         # 入口，串联所有模块
│   │   ├── FloatingWindow.js  # 悬浮阅读窗口
│   │   ├── MainWindow.js      # 主设置窗口
│   │   ├── TrayService.js     # 系统托盘
│   │   ├── TxtReaderService.js # TXT 读取 + 编码识别 + 章节解析
│   │   ├── SettingsService.js  # 配置管理
│   │   └── HotkeyManager.js    # 全局快捷键
│   ├── preload/            # 预加载脚本
│   │   ├── floating.js
│   │   └── main.js
│   └── renderer/           # 渲染层
│       ├── floating.html/css/js   # 悬浮窗（含阅读引擎）
│       └── main.html/css/js       # 设置界面
├── test/                   # 测试文件与单元测试
├── docs/                   # 使用说明、快捷键、测试报告
├── build/                  # 图标资源 + NSIS 安装密码脚本(installer.nsh)
└── package.json
```

## 技术栈

- Electron 33（跨平台桌面框架，底层调用 Windows 原生 API）
- 原生能力：Topmost、无边框透明窗、鼠标穿透、全局热键、系统托盘

## 文档

- [使用说明](docs/使用说明.md)
- [快捷键说明](docs/快捷键说明.md)
- [测试报告](docs/测试报告.md)

## 隐私

完全本地运行，不需要账号、注册、登录或服务器，不上传用户文件及阅读内容。
