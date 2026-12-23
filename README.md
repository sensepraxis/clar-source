# 澄源 · 水产养殖药残监测数据的智能化收集、预警、分析服务

> 让每一滴水的残留都看得见 —— 从苗种到市场，收进来、判出来、警起来、追下去。

一套完整可运行的 B/S 监测业务系统：产品首页 + 登录门禁 + 五环节全链条数据管理 + 字典驱动宽表 + 自动预警 + 可选溯源关联与逆向追踪 + 自绘 SVG 图表。

全站浅色界面，白底体系。

---

## 一、快速开始

### 方式 A：一键脚本（推荐）

```powershell
.\start.ps1            # 构建前端 + 启动后端，单端口访问
.\start.ps1 -Dev       # 开发模式：Vite(5173) + 后端(8000) 热重载
.\start.ps1 -NoBuild   # 跳过前端构建
```

启动后访问 **http://127.0.0.1:8000**

首次运行脚本会自动安装前后端依赖、构建前端产物、初始化数据库并播种演示数据。

### 方式 B：手动

```powershell
# 后端
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 前端（另开一个终端）
cd frontend
npm install
npm run dev        # 或 npm run build（后端会自动托管 frontend/dist）
```

后端另有独立脚本 `backend\start-backend.ps1`，只起后端不动前端。

### 默认账号

| 账号 | 密码 | 角色 |
| --- | --- | --- |
| `admin` | `admin123` | 系统管理员（可确认 / 解除溯源关联） |

其他账号（普通操作员）由管理员在 **设置 → 账号管理 → 新增账号** 中创建，密码 PBKDF2-HMAC-SHA256(200k 轮) 落盘于 `storage/users.json`，永不返回给前端。

> 首次启动会自动初始化 SQLite 库、播种药品字典、关联规则与演示检测数据。首次登录后请在「设置 → 账号管理」中修改密码。

---

## 二、功能地图

### 1. 产品首页（`/`）

营销落地页，白底浅色：价值主张、六大核心能力、五环节介绍、样例链路推演、溯源关联说明、CTA 引导登录。

### 2. 登录门禁（`/login`）

前端路由守卫 + 后端中间件双重门禁。会话令牌 HMAC-SHA256 签名，密钥落盘 `storage/.session_secret`，重启不掉线。

### 3. 全链条维度数据管理

| 环节 | 路由 | 统计口径（示例） |
| --- | --- | --- |
| 苗种 | `/app/stage/seedling` | 批次合格率 |
| 养殖 | `/app/stage/aquaculture` | 出塘合格率 |
| 加工 | `/app/stage/processing` | 成品批次合格率 |
| 贮运 | `/app/stage/storage` | 冷链达标率 |
| 市场 | `/app/stage/market` | 抽检合格率 |

每个环节**独立**拥有：列表页、筛选（编号/样品/单位/品种 + 判定 + 风险）、导入模板、导出、统计口径说明、专属图表组、环节特有业务字段（苗种来源 / 养殖面积 / 冷链温度 / 摊位号 …）。

环节定义、模板列、统计口径统一声明在 `backend/app/services/constants.py`，不散落在各处硬编码。

### 4. 字典表驱动宽表

`drug_items` 字典表 → 驱动检测数据宽表列、导入模板表头、录入表单、判定逻辑、预警规则、统计维度。

内置 10 种参数（含需求要求的 5 种以上）：

| 参数 | 类别 | 限量 (μg/kg) | 禁用药 | 限量依据 |
| --- | --- | --- | --- | --- |
| 孔雀石绿 | 禁用药 | — | ✅ | 农业农村部公告第 194 号 / GB 31650-2019 |
| 氯霉素 | 禁用药 | — | ✅ | 农业农村部公告第 194 号 / GB 31650-2019 |
| 氯霉素类(氢氯霉素) | 禁用药 | — | ✅ | 农业农村部公告第 194 号 |
| 硝基呋喃类(总量) | 禁用药 | — | ✅ | 农业农村部公告第 194 号（禁用药） |
| 地西泮 | 限用药物 | 2 | | GB 31650-2019 最大残留限量 |
| 恩诺沙星 | 常规用药 | 100 | | GB 31650-2019 水产动物最大残留限量 |
| 土霉素 | 常规用药 | 100 | | GB 31650-2019 水产动物最大残留限量 |
| 四环素 | 常规用药 | 100 | | GB 31650-2019 水产动物最大残留限量 |
| 磺胺甲噁唑 | 常规用药 | 100 | | GB 31650-2019 水产动物最大残留限量 |
| 氟苯尼考 | 常规用药 | 1000 | | GB 31650-2019 水产动物最大残留限量 |

每种参数还带别名（如 `孔雀石绿 / 碱性绿 / malachite green`）用于导入时的模糊识别。

**新增一个药物参数** → 五环节导入模板多一列、录入表单多一项、判定与预警自动纳入、统计多一维度 —— 全程不改业务代码（`/app/drugs` 可现场验证）。

### 5. 自动预警

三级工单：严重（禁用药检出 / 超标 ≥ 2 倍）、预警（超出限量）、关注（接近限量）。检测数据写入后自动扫描生成工单，支持按等级 / 状态筛选、处置留痕（`/app/alerts`）。

字典改了限量后可一键 `POST /api/drugs/rescan` 全量重算。

### 6. 可选溯源关联与逆向追踪

- **规则可配**（`/app/settings` → 关联规则）：从哪个环节到哪个环节、拿哪些字段匹配、全等还是任一、优先级。可选匹配字段：样品名称 / 抽样日期 / 被抽样单位名称 / 品种 / 批次号 / 产地 / 数量。内置 5 条默认规则，含需求示例「样品名称 + 抽样日期 + 被抽样单位名称」。
- **只出候选，不自动建链**：系统按规则跑出候选，**必须管理员确认**才成为数据链。
- **逆向追踪**：从市场端沿已确认关联逐环节回溯到苗种端，逐环标注判定 / 风险等级 / 超标参数与倍数 / 命中字段，并给出溯源结论（残留扩散点定位）。
- **可解可查**：解除关联需填原因，解除与确认都写入操作日志（操作人 / 时间 / 命中字段 / 环节对）。

### 7. 主体目录与系统设置

- **主体目录**（`/app/subjects`）：8 类主体（苗种供应商 / 养殖户 / 养殖基地 / 加工企业 / 仓储物流 / 批发商 / 零售商 / 交易市场）的增删改查与检测量统计，主体按产业链 `chain_name` 串联。
- **系统设置**（`/app/settings`）：账号管理、关联规则配置、参数与口径说明。

---

## 三、图表

全部为**零依赖自绘 SVG**（`frontend/src/components/charts/chart-kit.tsx`，约 980 行），无第三方图表库：

| 图表 | 用途 |
| --- | --- |
| 折线图 / 面积图 | 合格率走势、检测量走势 |
| 柱状图（含堆叠） | 参数检出排行、区域 TOP、品种 TOP、环节 × 月份构成 |
| 环形图 | 风险等级构成 |
| 热力图 | 环节 × 月份检测量矩阵 |
| 迷你柱状图 | 列表内嵌的 TOP 榜单 |

统一品牌色（青 `#0e9fae` / 紫 `#7c5cf0`），浅色主题（页面底 `#f6f8fb`、卡片 `#ffffff`），全部响应式。

---

## 四、技术栈

**后端**：Python 3.14 · FastAPI · SQLite（WAL + 外键）· Pydantic v2 · OpenPyXL · PBKDF2(200k 轮) · HMAC-SHA256 滑动令牌

**前端**：React 19 · TypeScript 5.9 · Vite 8 · Tailwind CSS v4 · React Router v7 · Lucide React

**代码规模**：后端 28 个 Python 文件约 6,000 行；前端 40 个 TS/TSX 文件约 10,000 行。

**部署形态**：开发态前端由 Vite 独立提供；`frontend/dist` 存在时后端**同端口托管**静态站 + SPA history fallback（`backend/www` 亦可）。

---

## 五、配置

配置分三层，后端按顺序加载，后者覆盖前者：

| 层 | 位置 | 说明 |
| --- | --- | --- |
| 默认值（只读） | `backend/config.defaults.env` | 出厂配置，不含业务口令以外的敏感信息 |
| 用户覆盖 | `<数据目录>/.env` | 部署时改这里 |
| 环境变量 | 进程环境 | 优先级最高 |

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `APP_NAME` | 澄源 · 水产养殖药残监测 | 应用标题 |
| `API_PREFIX` | `/api` | 接口前缀 |
| `MAX_UPLOAD_BYTES` | 20971520（20MB） | 导入文件大小上限 |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | 允许的跨域来源，逗号分隔 |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | `admin` / `admin123` | **仅首次启动**用于播种管理员，之后以 `storage/users.json` 为准 |
| `AUTH_TOKEN_TTL` | 900（秒） | 会话有效期，15 分钟滑动过期 |
| `CHENGYUAN_DATA` | — | 数据目录路径，环境变量；打包态默认 `%LOCALAPPDATA%\ChengYuan` |

数据目录（开发态即 `backend/`）结构：

```
backend/storage/
├─ clar.db             SQLite 主库（WAL 模式）
├─ users.json          账号库（PBKDF2 哈希）
├─ .session_secret     会话签名密钥（32 字节 hex）
├─ server.log          应用日志
├─ master_data/        主体目录 / 关联规则等
└─ uploads/ results/   导入文件与结果
```

> ⚠️ 修改 `AUTH_PASSWORD` **不会**自动改已有账号密码 —— 请到「设置 → 账号管理」里改。

---

## 六、目录结构

```
clar-source/
├─ start.ps1                  一键启动脚本
├─ backend/
│  ├─ app/
│  │  ├─ core/                配置 / 路径 / 日志 / 鉴权
│  │  ├─ api/                 路由（auth / user / 业务）
│  │  ├─ schemas/             Pydantic 模型
│  │  ├─ services/            drugs / records / importer / stats / alerts / trace / subjects / seed
│  │  └─ main.py              应用入口 + 登录门禁 + SPA 托管
│  ├─ tests/                  冒烟测试（api / import / trace）
│  ├─ config.defaults.env     出厂配置
│  ├─ reset_demo.py           演示数据重置
│  └─ storage/clar.db         SQLite 数据库
├─ tools/
│  ├─ capture_screenshots.py  产品截图生成（无头浏览器 → docs/screenshots）
│  ├─ deploy_remote.py        远程部署工具（paramiko）
│  └─ build_*_docx.py         软著三件套 docx 生成脚本
├─ docs/
│  ├─ 部署说明.md              服务器部署 / 运维 / 故障排查
│  ├─ screenshots/            产品截图（9 张全页）
│  ├─ screenshots-light/      白底版产品截图
│  ├─ manual_figs/            产品说明书配图
│  └─ arch_figs/              架构图
└─ frontend/
   ├─ src/
   │  ├─ pages/               Landing / Login / WorkspaceApp + 7 个业务页
   │  ├─ components/          layout / ui / charts（自绘 SVG 图表库）/ workbench
   │  ├─ api/                 类型化 API 客户端 + 拦截器
   │  └─ lib/                 鉴权态 / 元信息 / 格式化
   └─ dist/                   构建产物
```

---

## 七、接口一览

所有业务接口挂在 `/api` 下，除登录、登出、当前用户与健康检查外均需 `Authorization: Bearer <token>`。

| 分组 | 端点 |
| --- | --- |
| 健康 | `GET /api/health` |
| 认证 | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/logout` · `POST /api/auth/password` |
| 账号 | `GET/POST /api/users` · `PUT/DELETE /api/users/{username}` · `POST /api/users/{username}/password` |
| 字典 | `GET/POST /api/drugs` · `PUT/DELETE /api/drugs/{code}` · `POST /api/drugs/rescan` |
| 检测数据 | `GET/POST /api/records` · `GET/PUT/DELETE /api/records/{id}` · `POST /api/records/bulk-delete` |
| 导入导出 | `GET /api/stages/{stage}/import-template(.xlsx)` · `POST /api/stages/{stage}/import/preview` · `POST /api/stages/{stage}/import` · `GET /api/stages/{stage}/export` |
| 主体 | `GET/POST /api/subjects` · `PUT/DELETE /api/subjects/{id}` |
| 统计 | `GET /api/stats/overview` · `GET /api/stats/stage/{stage}` |
| 预警 | `GET /api/alerts` · `POST /api/alerts/{id}/handle` |
| 溯源 | `GET/POST /api/trace/rules` · `PUT/DELETE /api/trace/rules/{id}` · `GET /api/trace/candidates` · `GET/POST /api/trace/links` · `POST /api/trace/links/{id}/confirm` · `POST /api/trace/links/{id}/reject` · `DELETE /api/trace/links/{id}` · `GET /api/trace/logs` · `GET /api/trace/path/{record_id}` · `GET /api/trace/market-entries` |
| 元信息 | `GET /api/meta`（环节定义 / 字典 / 主体类型等） |

交互式 API 文档：**http://127.0.0.1:8000/docs**

---

## 八、测试

```powershell
cd backend
python tests/smoke_api.py      # 67 项：CRUD / 字典 / 五环节统计 / 预警 / 溯源 / 权限
python tests/smoke_import.py   # 20 项：模板下载 → 填写 → 导入 → 导出
python tests/smoke_trace.py    # 21 项：候选 → 确认 → 逆向追踪 → 解除 → 日志
```

当前状态：**108 / 108 全部通过**（需后端已在 8000 端口运行）。

---

## 九、演示数据重置

```powershell
cd backend
python reset_demo.py
```

重置演示数据（检测记录 161 条 / 主体 126 家 / 关联 13 条 / 预警 107 条），
药品字典、关联规则、系统账号不受影响。

> 已确认的关联会保留在 `trace_links`，重置时一并重建为同链相邻环节的确认态连接。

---

## 十、服务器部署

生产部署走 **Nginx → uvicorn(127.0.0.1) → FastAPI + SQLite**，程序目录与数据目录分离，升级不动数据。

完整步骤（目录规划、systemd 单元、Nginx vhost、备份、故障排查、上线前检查清单）见：

**[`docs/部署说明.md`](docs/部署说明.md)**

远程部署辅助脚本：

```powershell
python tools/deploy_remote.py check            # 部署前体检
python tools/deploy_remote.py upload <tar.gz>  # 上传产物
python tools/deploy_remote.py deploy           # 解压 + 重启 + 验收
```

---

## 十一、产品截图

`docs/screenshots/`（深色）与 `docs/screenshots-light/`（白底）下各预生成 9 张全页截图：
首页 / 看板 / 市场环节 / 字典 / 预警 / 溯源 / 主体 / 设置 / 逆向追踪路径。

改动前端后可一键刷新：

```powershell
pip install playwright
python tools/capture_screenshots.py                    # 输出到 docs/screenshots
python tools/capture_screenshots.py --out D:\shots     # 或指定目录
```

工具复用本机 Edge / Chrome，无需额外下载浏览器；需先保证后端已在 `127.0.0.1:8000` 运行。

---

## 十二、软著交付物

`tools/` 下保留了软著申请材料的生成脚本，可按需重新出图、重新排版：

| 脚本 | 产物 |
| --- | --- |
| `build_manual_docx.py` | 澄源-产品说明书.docx |
| `build_arch_docx.py` | 澄源-技术架构设计文档.docx |
| `build_source_docx.py` | 澄源-源代码文档.docx |
| `capture_manual_figs.py` | 说明书配图采集 |
| `gen_arch_diagrams.py` / `arch_figs.py` / `arch_svg.py` | 架构图绘制 |

产物存放于 `D:\公司\感物知行\知识产权\软著\澄源：水产养殖药残检测数据分析系统\`。
