
# WIM（微信消息舆情分析）
 

[![视频标题](./public/1.png)]([https://www.youtube.com/watch?v=VIDEO_ID](https://youtu.be/TFu56Qfr8HI))
查看视频：https://youtu.be/TFu56Qfr8HI
[查看视频](https://youtu.be/TFu56Qfr8HI "视频效果")

**项目概述**
- WIM（WeChat Insight Monitor）是一套用于采集与分析微信好友/群聊记录的前后端应用。
- 微信消息的采集利用的是RPA，经过测试不会封号。
- 前端使用 Next.js 构建，提供好友/群聊列表、聊天流展示与 AI 舆情分析等功能。
- 后端基于 FastAPI + SQLite，集成 `pywechat.WechatAuto` 抓取聊天记录，并调用 DeepSeek 模型进行舆情分析。

**技术栈**
- 前端：`Next.js`、`React`、`TailwindCSS`
- 后端：`FastAPI`、`SQLite3`、`pydantic-ai`、`pywechat`
- 运行环境：Windows（建议），Node.js 18+，Python 3.11/3.12/3.13（项目配置为 3.13）
- 微信版本要求：3.9.12。后续会支持更新的微信版本
**目录结构**
- `app/`：Next.js 应用目录，`/wim` 为主页面
- `backend/`：后端代码与数据库
  - `api_server.py`：FastAPI 应用入口
  - `main.py`：数据抓取/入库封装与数据库初始化
  - `data.db`：SQLite 数据库文件（运行后生成）

**环境要求**
- Node.js：建议 `>=18`
- Python：建议 `3.13`（项目根目录存在 `.python-version`）
- Windows 下安装并配置 `pywechat` 依赖所需环境

**安装与启动（前端）**
- 在项目根目录执行：
  - `npm install`
  - `npm run dev`
- 浏览器访问：`http://localhost:3000/wim`
- 默认首页已重定向到 `/wim`，访问 `http://localhost:3000/` 也会进入 WIM 页面。

**安装与启动（后端，推荐 uv 工具）**
- 切换到后端目录：`cd backend`
- 使用 `uv` 运行并安装依赖：
  - `uv sync` 
  - `uv run uvicorn api_server:app --reload`
  - 首次运行会根据 `pyproject.toml` 自动安装依赖
- 后端启动地址：`http://127.0.0.1:8000`

**安装与启动（后端，使用 venv/pip）**
- 切换到后端目录：`cd backend`
- 创建虚拟环境并激活：
  - `python -m venv .venv`
  - `./.venv/Scripts/activate`（Windows PowerShell）
- 安装依赖：
  - `pip install -r requirements.txt`（若无该文件，可按 `pyproject.toml` 安装相应依赖）
- 启动后端：
  - `python -m uvicorn api_server:app --reload`

**环境变量配置（后端）**
- 在 `backend/.env.local` 中配置 DeepSeek API：
  - `DEEPSEEK_API_KEY=你的key`
  - `DEEPSEEK_BASE_URL=https://api.deepseek.com/v1`（如使用官方地址）
- 若未配置 `DEEPSEEK_API_KEY`，AI 分析接口会返回错误。

**常用功能**
- 同步好友与群聊列表（页面左侧“同步好友”按钮）：
  - 调用后端接口清空并重建 `friends_info` 与 `groups_info` 表
  - 成功后前端刷新左侧列表
- 抓取聊天记录（页面中栏“同步信息”按钮）：
  - 选择好友或群聊后，调用后端抓取聊天记录并写入数据库
  - 支持区分好友/群聊，遵循“不保存图片”的规则
- AI 舆情分析（页面右侧“Ai分析”按钮）：
  - 针对当前选定好友或群聊，使用其全部聊天记录进行分析（前端传入 `number: 0`）
  - 返回总数、正负中性、主题与风险预警等结构化结果

**后端接口**
- `GET /health`：后端健康检查
- `GET /friends`：返回好友列表（来源 `friends_info`）
- `GET /groups`：返回群聊列表（来源 `groups_info`）
- `POST /api/sync-contacts`
  - 入参：`{ clear?: boolean }`（默认 `true`）
  - 行为：清空并重建好友与群聊列表
  - 返回：`{ success: true, friends: number, groups: number }`
- `POST /api/fetch-and-save-chat-history`
  - 入参：`{ name: string, type: "friend"|"group", number?: int, capture_screen?: boolean, folder_path?: string }`
  - 行为：抓取指定好友/群聊聊天记录并写入 `chat_history`
  - 返回：`{ success: true, saved: number, count: number, type: string }`
- `POST /api/get-chat-history`
  - 入参：`{ friendName: string, friendId?: number, number?: int, order?: "asc"|"desc" }`
  - 行为：从数据库读取聊天记录，按时间排序，返回规范化字段
  - 返回：`{ success: true, history: list, total: number, friend_id?: number, used_nickname?: string }`
- `POST /api/opinion-analysis`
  - 入参：`{ friendName?: string, friendId?: number, number?: int }`（当 `number <= 0` 时取全量）
  - 行为：对选定对象的聊天记录进行 AI 舆情分析
  - 返回：包含正负中性与主题、风险预警、耗时与情绪评分等字段

**数据库**
- 文件路径：`backend/data.db`
- 表：
  - `friends_info`：好友信息
  - `groups_info`：群聊信息
  - `chat_history`：聊天记录（好友与群聊复用）

**常见问题**
- Windows PowerShell 执行多条命令时，请使用 `;` 分隔而非 `&&`
- `pywechat` 模块未找到：请确认虚拟环境已激活或依赖已安装
- AI 分析失败：检查 `DEEPSEEK_API_KEY` 是否已配置并有效

**开发与调试**
- 前端代码质量检查：`npm run lint`
- 后端开发建议使用 `--reload`，便于代码热重载
- 数据库文件位于后端目录，便于快速查看调试


## 联系作者
![联系作者](./public/2.jpg)
