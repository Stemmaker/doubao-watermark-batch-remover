# AGENTS.md

## 项目概述

**Doubao Watermark Batch Remover and Downloader** - Chrome 扩展（Manifest V3），用于检测豆包图片、去水印下载及批量命名。

## 开发环境

- **平台**: Windows/macOS/Linux
- **浏览器**: Chrome/Edge 120+
- **Node.js**: 可选（无构建工具，纯 JS 开发）

## 构建与测试

### 加载扩展进行测试

1. 打开 Chrome，访问 `chrome://extensions/`
2. 开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择项目根目录 `gemini-watermark-batch-remover-download`
5. 刷新豆包页面（https://www.doubao.com/*）测试功能

### 本地开发

- **无需构建命令** - 代码为纯 JavaScript，直接编辑即可生效
- **热重载** - 扩展页面点击刷新按钮或重新加载图标
- **调试** - 使用 `chrome://extensions/` 中的「检查视图」打开 content script 和 background script 的开发者工具

### 代码检查

```bash
# JavaScript 语法检查
node --check background.js
node --check content.js
node --check page-inject.js
```

## 代码风格规范

### 语法与格式

- **严格模式**: 所有 JS 文件顶部添加 `'use strict';`
- **IIFE 封装**: `(() => { ... })();` 包裹模块级代码
- **缩进**: 2 空格，**必须使用分号**，引号保持一致

### 命名约定

| 类型 | 规范 | 示例 |
|------|------|------|
| 变量 | camelCase | `state.urls` |
| 常量 | UPPER_SNAKE_CASE | `DEFAULT_SETTINGS` |
| 函数 | camelCase | `normalizeUrl()` |
| CSS 类 | kebab-case | `.dwbd-panel` |

### 类型与导入

- **无 TypeScript** - 使用 JSDoc 说明复杂类型
- **null/undefined 检查**: `??` / `?.` 运算符
- **无 ES Modules** - 浏览器原生环境，不用 `import`/`export`
- **无 npm 包** - 纯原生 Web API
- **Chrome API**: 通过全局 `chrome` 对象访问

## 错误处理

### 原则

- **不吞掉关键错误**: 用户可见的错误应通过 UI 反馈
- **日志输出**: 使用 `console.error` 记录调试信息
- **静默处理**: 网络请求等可失败操作可静默跳过

```javascript
// ✅ 正确示例
try {
  const response = await fetch(url, { credentials: "omit", mode: "cors" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // ...
} catch (error) {
  failed += 1; // 统计失败计数，不中断流程
}

// ❌ 避免
try { ... } catch (e) {} // 静默吞掉所有错误
```

### 资源清理

- **Promise 泄漏**: 确保异步操作有超时或取消机制
- **事件监听**: 页面卸载时移除不必要的监听器

## 项目元数据

- **Author**: 橙家厨子
- **Email**: tomography2308@163.com
- **版本**: 1.0.0（见 manifest.json）

修改任何配置文件时，请保持上述作者信息一致。

## 目录结构

```
gemini-watermark-batch-remover-download/
├── icons/               # 扩展图标 (16/32/48/128px)
├── background.js        # Service Worker（极简）
├── content.js           # Content Script，主逻辑入口
├── content.css          # 注入样式
├── page-inject.js       # DOM 注入脚本（JSON 拦截）
└── manifest.json        # 扩展配置
```

## 关键实现细节

### Content Script 通信

- **注入脚本**: `page-inject.js` 通过 `window.postMessage` 与 `content.js` 通信
- **消息格式**: `{ source: "dwbd", type: "images"|"reset", urls: [...] }`
- **拦截机制**: 重写 `JSON.parse` 捕获 API 响应中的图片数据

### 状态管理

- 使用闭包内的 `state` 对象管理应用状态
- 状态包含: `urls`, `urlSet`, `selected`, `settings`, `dirHandle`
- `Set` 用于去重（`urlSet`），`Array` 用于顺序（`urls`）

### 去水印原理

- `normalizeUrl()` 移除 URL 中的水印参数（`watermark_*` 等）
- 通过获取原始图片 URL（`image_ori_raw.url`）而非含水印版本

## 扩展功能

| 功能 | 实现位置 |
|------|----------|
| 图片识别 | `content.js:collectDomImages()` |
| API 拦截 | `page-inject.js` |
| 去水印 | `content.js:normalizeUrl()` |
| 批量下载 | `content.js:handleDownload()` |
| 命名规则 | `content.js:buildFilenameForDownload()` |
| 目录选择 | File System Access API |

## 注意事项

1. **无需构建** - 修改 JS/CSS 后直接在扩展页面刷新
2. **跨域** - 已在 `manifest.json` 配置 `host_permissions`
3. **隐私** - 不收集用户数据，所有操作在本地完成
4. **兼容性** - 目标 Chrome 120+，使用现代 Web API
