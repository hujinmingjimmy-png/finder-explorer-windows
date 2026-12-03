# 文件浏览器 1.2.0 · Windows 安装说明

此版本面向 Google Antigravity 桌面 App 2.35.1。文件卡片和侧栏使用 MCP Apps，由桌面 App 渲染。

1. 把整个 ZIP 解压到任意目录，例如 D 盘。
2. 双击解压目录中的 `install-windows.cmd`。电脑需要已有 Node.js 18 或更新版本，并且在终端运行 `node --version` 能查到版本。无需管理员权限，也无需运行 `npm install`。
3. 安装成功后，完整退出并重开 Antigravity。打开「自定义 → 已安装」，找到「文件浏览器」，按需启用。在对话里输入「用卡片展示当前工作区的文件」，或从侧栏 `+` 菜单打开「文件浏览器」。双击文件可在资源管理器中定位。

安装脚本把插件放到 `%USERPROFILE%\.gemini\config\plugins\finder-explorer`，并记录安装时使用的 Node.js 路径。如果电脑上有旧版，脚本会把原文件夹移到 `%USERPROFILE%\.gemini\config\plugin-backups`，终端会显示具体位置。需要恢复时，退出 Antigravity，把当前插件文件夹移开，再将备份放回原位置。

也可手动将解压后的 `finder-explorer` 文件夹复制到 `%USERPROFILE%\.gemini\config\plugins`。请确保 `plugin.json` 直接位于该文件夹内。若 MCP 服务无法启动，在插件页查看错误，或运行安装脚本以写入正确的 Node.js 路径。

文件卡片上的「打开」会交给系统默认应用。测试时先用普通文档，确认文件定位和打开行为符合预期。

[原项目](https://github.com/jinxingtaire/finder-explorer) · [Antigravity MCP Apps 文档](https://antigravity.google/docs/mcp-apps) · [MIT 许可证](LICENSE)
