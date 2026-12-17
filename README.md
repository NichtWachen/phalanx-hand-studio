# Phalanx Hand Studio

**手部线稿参考生成器 / cel-shaded hand reference generator**

一个极简编辑风格的三渲二手部参考工具：用 Three.js 渲染一只 20 关节手部模型，调整姿势、双色布光、线宽与配色，然后导出透明底 PNG。界面全部由 HTML / CSS 实现，Canvas 只负责手部模型。

**[Live Demo](https://nichtwachen.github.io/phalanx-hand-studio/)** · [GitHub Repository](https://github.com/NichtWachen/phalanx-hand-studio) · [Issues](https://github.com/NichtWachen/phalanx-hand-studio/issues) · [MIT License](LICENSE) for code and documentation

![原生渲染手势总览](docs/screenshots/00-contact-sheet.png)

> **Phalanx**（指骨）— 手部由一节节指骨构成，绘画参考也由此开始。

## 目录

- [功能](#功能)
- [界面截图](#界面截图)
- [快速开始](#快速开始)
- [使用指南](#使用指南)
- [技术栈](#技术栈)
- [内容声明](#内容声明)
- [模型与绑定](#模型与绑定)
- [本地验证](#本地验证)
- [项目结构](#项目结构)
- [已知局限](#已知局限)
- [许可证与第三方组件](#许可证与第三方组件)

## 功能

- **单一 20 关节手模**：`src/assets/hand-tripo.glb`。骨架为 20 根变形骨骼，沿腕部 → CMC → MCP → PIP → DIP 的链式结构；指甲几何与拓扑保留。
- **联动 / 单关节双面板**
  - 标签顺序为 **联动 LINK → 单关节 JOINT**，默认打开 LINK。
  - 联动层是独立、持久的叠加层：手部控制盘和五根单指滑杆的取值只在 LINK 面板中被用户改变，切换标签、修改单关节、归零关节或载入预设都不会烘焙或重置它。
  - 单关节面板只保留「屈曲 / 侧摆」两个滑杆，并显示、编辑关节基础层；实际姿态为「基础层 + 联动层」。
- **手势预设**：舒展 / 比耶 / 指向 / 轻握四套内置手势；最多 24 个自定义手势。舒展预设全部关节为零，仅食指 MCP 侧摆 `+2°`、小指 MCP 侧摆 `-5°`。
- **着色模式**：二分 CEL（自定义双色阶）、平色 FLAT、纯线稿 LINE；线稿粗细、光源方位 / 仰角 / 明暗阈值均可调。
- **配色**
  - `默认 / Default`：亮面 `#F2EBE5`，暗面 `#E2D6D1`。
  - `深色 / Dark`：亮面 `#F2E1D8`，暗面 `#CFA29C`。
  - `自定义 / Custom`：可编辑亮面与暗面颜色，并保存到浏览器设置。
- **MIRROR**：位于 RESET 上方、与 RESET 同尺寸。只镜像模型本体，不改变光照方向与骨骼旋转逻辑；镜像会反映在导出中。
- **透明 PNG 导出**：S / M / L 三档（1200×1500 / 1800×2250 / 2400×3000），导出文件名为 `phalanx_*.png`，背景透明、不含界面。
- **内容声明**：页脚「内容声明」按钮打开项目声明，正文与 [Content announcement.md](Content%20announcement.md) 保持同步。

## 界面截图

| 联动面板 · LINK | 单关节面板 · JOINT |
| --- | --- |
| ![联动面板](docs/screenshots/05-link.png) | ![单关节面板](docs/screenshots/06-joint.png) |
| **舒展预设 · OPEN** | **镜像与自定义配色** |
| ![舒展预设](docs/screenshots/01-open.png) | ![镜像与自定义配色](docs/screenshots/07-mirror-custom.png) |
| **内容声明** | **手势预设与原生导出** |
| ![内容声明](docs/screenshots/08-statement.png) | 见 [docs/screenshots/](docs/screenshots/) 与 [docs/exports/](docs/exports/) |

## 快速开始

环境：Node.js ≥ 20（开发时使用 Node 24.13），npm。

```bash
npm install
npm run dev                # http://127.0.0.1:5173/
npm run build              # dist/（静态站点）
npm run build:standalone   # dist-standalone/ + 根目录 PHALANX-hand-studio.html
```

### 单文件网页

根目录的 **[PHALANX-hand-studio.html](PHALANX-hand-studio.html)** 是构建后的单文件版本（1,637,411 字节，约 1.56 MiB）：内嵌 Three.js、Jost 字体子集、样式、脚本、手模与预设缩略图，页面没有外部网络请求。可直接用浏览器打开，或部署到任意静态空间。

- 快捷键：`R` 重置视角；在命名输入框中按 `Enter` 保存手势；滑杆 / 联动控制盘支持方向键。
- 修改内容声明时，请同步编辑 [Content announcement.md](Content%20announcement.md) 与 `index.html` 的 `#statement-content`，然后重新执行 `npm run build:standalone`。

### 自定义配色与 MIRROR

- 选中「自定义 / Custom」后，配色栏下方会出现亮面 / 暗面取色器；颜色与镜像状态写入 `localStorage`（`phalanx.settings.v1`）。
- MIRROR 只缩放模型局部 Z 轴，舞台灯光与关节四元数保持不变；它不会写入 GLB。
- RESET 只重置相机视角，与镜像、光照、姿势无关。

## 使用指南

1. **联动 LINK**：拖动左侧二维控制盘（上下为握拢 / 舒展，左右为张合），或使用右侧单指滑杆叠加该指三节的联动屈伸。联动值是持久叠加层，不会被后续的单关节编辑或预设载入重置；要清除它请点击「联动归零」。
2. **单关节 JOINT**：在骨骼示意图上点选关节，拖动两个滑杆调整基础层的屈曲 / 侧摆；或点击「当前关节归零」。实际姿态 = 基础层 + 联动层。
3. **预设**：点击手势卡片安装基础层并切换到推荐视角；联动层保持当前值，因此联动非零时看到的是「预设 + 联动」。
4. **保存手势**：自定义手势保存关节基础层，不保存联动层。联动层只在当前页面会话中保持，刷新页面后归零。
5. **配色与光影**：在「02 光影与材质」选择 CEL / FLAT / LINE；CEL 下可调双色配色与布光，FLAT / LINE 下自动隐藏或禁用不适用的控件。
6. **导出**：在「05 导出」选择 S / M / L 后点击按钮，文件以透明底 PNG 下载。

## 技术栈

| 层次 | 实现 |
| --- | --- |
| 三维渲染 | [Three.js](https://threejs.org/) 0.187（WebGL2）；自定义 GLSL：二分 Toon、反向外壳 / 反向外壳描线、遮挡关系处理 |
| 界面 | 原生 HTML + CSS + ES Modules；等宽数字、细线框架、编辑式版式；无前端框架 |
| 字体 | Jost（OFL-1.1，经 `@fontsource/jost` 引入 latin 200 / 300 / 400） |
| 构建 | Vite 7.3.8、`vite-plugin-singlefile` 2.3.4；单文件构建内联全部资源 |
| 手模管线 | Blender 5.x + Python：用户解剖骨架 + Bone Heat 蒙皮 + 每顶点最多 4 影响归一化；拇指 IP 轴系滚转修正 |
| 验证 | Playwright Core 连接无头 Edge（CDP / SwiftShader）；Chromium DevTools 截屏与 PNG 像素断言 |
| 平台 | Windows（开发与验证环境）；应用本身为纯浏览器静态站点 |

## 内容声明

以下正文同步自 [Content announcement.md](Content%20announcement.md)，并显示在网页的「内容声明」对话框中：

> 该网页主体程序与框架及网页交互由DeepSeek进行开发，人类作者NichtWachen负责项目规划、审美约束、部分内容生产与实机交互测试等。
>
> 考虑到目前LLM Agents（以及人类作者本身）对于手部等有机型建模能力的欠缺，模型Mesh本身使用Tripo直接生成（私有/可商用）；其骨骼与权重由DeepSeek给出大致框架，由NichtWachen精细调整位置。
>
> 在未来该项目可能改用手工建模等来源的，更加精致、平滑、符合二次元风格且非扩散式生成的Mesh，以减少渲染产生的杂线与不规范。

## 模型与绑定

### 来源

- **TripoHand.glb**（项目根目录，481,104 字节）由 Tripo AI 生成，文件元数据 generator 为 `Beijing VAST…AIGC Content`。模型原始状态没有骨骼、蒙皮、UV 或动画；9,999 顶点 / 19,994 三角面，闭合流形；指甲为网格自带雕刻几何。
- 项目作者（Tripo 付费用户）确认对生成的模型拥有完整所有权和商用权，并据以在公开仓库中发布模型及其衍生资产。详细确认与适用范围见 [LICENSE-MODEL.md](LICENSE-MODEL.md)。
- 项目未改动指甲几何或拓扑，也未增加甲面着色 / 指甲颜色；网页使用项目自己的 Toon / Flat / Line 着色器。

### 骨架与权重

- 骨架来自用户按解剖结构重新绑定的 **[tripo-hand/rig/tripo-hand-rigged.blend](tripo-hand/rig/tripo-hand-rigged.blend)**：20 根变形骨骼，父子关系为 `palm` → 四指 CMC → MCP → PIP → DIP，拇指为 CMC → MCP → IP。
- [tripo-hand/rig/rebind_weights.py](tripo-hand/rig/rebind_weights.py) 在该骨架上丢弃旧权重、重新执行 Blender Bone Heat 自动权重并清理：
  - 9,999 个顶点全部有权重（0 未绑定）；
  - 每顶点最多 4 个影响，全部归一化；
  - 平均 2.2 个影响 / 顶点。
- 输出：[tripo-hand-rigged-weighted.blend](tripo-hand/rig/tripo-hand-rigged-weighted.blend)、[tripo-hand-rigged.glb](tripo-hand/rig/tripo-hand-rigged.glb)（567,896 字节），网页使用 `src/assets/hand-tripo.glb` 同版本。源 `.blend` 在流程中保持只读。
- 四指 MCP / PIP / DIP 位置来自用户解剖骨架；从截面中心向背侧的实测比例约 0.26–0.76。
- **拇指 IP 修正**：`thumb_3` 的局部铰链轴系绕自身长轴滚转 +90°（右手系；等效左手螺旋 −90°），源 roll 从 −20.475° 修正为 69.525°；网页端对 `thumb_3` 的屈曲 / 侧摆轴做同样的轴系旋转。该修正只改变关节轴系，不移动关节位置、不改变权重统计。
- 重新生成绑定（需要 Blender 5.x）：

  ```bash
  blender -b --factory-startup -P tripo-hand/rig/rebind_weights.py
  cp tripo-hand/rig/tripo-hand-rigged.glb src/assets/hand-tripo.glb
  ```

  该脚本会覆盖同名输出文件；如需保留旧版本请先备份。权重统计与轴系修正记录见 [rig_meta.json](tripo-hand/rig/rig_meta.json)。

### 推荐机位

舒展从手背观察；比耶 / 指向 / 轻握从掌面 3/4 观察。机位在 [src/hand/models.js](src/hand/models.js) 中定义，切换预设时自动适配包围范围。RESET 回到当前预设的推荐机位。

## 本地验证

验证脚本连接本地无头浏览器（Playwright CDP），默认端点为 `http://127.0.0.1:9222`，可用环境变量 `CDP_URL` 覆盖。请先启动开发服务器，并让带远程调试端口的浏览器保持运行。

```bash
npm run verify          # 开发服务器端到端（34 项）
npm run verify:bundle   # 单文件 file://（14 项）

# 示例：启动无头 Edge（Windows）后运行
# "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" ^
#   --headless=new --remote-debugging-port=9222 ^
#   --user-data-dir=%LOCALAPPDATA%\Temp\phalanx-edge-profile ^
#   --use-angle=swiftshader --enable-unsafe-swiftshader ^
#   --ignore-gpu-blocklist --disable-extensions --no-first-run about:blank
```

| 检查 | 结果 |
| --- | --- |
| 开发服务器端到端 | **34 / 34**，见 [docs/verification/dev-results.json](docs/verification/dev-results.json) |
| 单文件 `file://` | **14 / 14**，见 [docs/verification/bundle-results.json](docs/verification/bundle-results.json) |

截图与导出：

```bash
npm run screens              # docs/screenshots/ 与 docs/exports/
python tools/make-sheet.py   # 汇总 docs/screenshots/00-contact-sheet.png
npm run icons                # 重新生成预设缩略图（需要 dev server + CDP 浏览器）
```

## 项目结构

```text
.
├─ index.html                        网页结构（Vite 入口）
├─ PHALANX-hand-studio.html          构建后的单文件网页
├─ package.json / package-lock.json / vite.config.js
├─ Content announcement.md           内容声明源文件
├─ LICENSE                           MIT（代码与文档）
├─ LICENSE-MODEL.md                  手模来源、权利确认与使用说明
├─ THIRD-PARTY-NOTICES.md            第三方组件许可证说明
├─ licenses/                         第三方许可证全文
├─ src/
│  ├─ main.js                        界面逻辑、状态、导出
│  ├─ style.css                      编辑式界面样式
│  ├─ assets/
│  │  ├─ hand-tripo.glb              当前 20 关节手模
│  │  └─ preset-icons.js             由原生渲染器生成的预设缩略图
│  └─ hand/
│     ├─ stage.js                    Three.js 舞台、材质、姿势、MIRROR、导出
│     ├─ presets.js                  关节 / 预设 / 配色 / 联动规则
│     ├─ models.js                   模型注册与推荐机位
│     └─ shaders.js                  Toon / 外壳描线着色器
├─ tools/
│  ├─ verify.mjs                    开发服务器端到端验证
│  ├─ verify-bundle.mjs             单文件验证
│  ├─ screens.mjs / make-sheet.py   截图与总览图
│  ├─ preset-icons.mjs              预设缩略图生成
│  ├─ copy-standalone.mjs           单文件复制到根目录
│  └─ serve-dist.mjs                本地静态预览
├─ tripo-hand/
│  ├─ rig/
│  │  ├─ tripo-hand-rigged.blend    用户解剖骨架（只读源）
│  │  ├─ tripo-hand-rigged-weighted.blend  权重 + 拇指 IP 修正工作副本
│  │  ├─ tripo-hand-rigged.glb
│  │  ├─ rebind_weights.py
│  │  ├─ rig_meta.json / joints.json
├─ docs/
│  ├─ screenshots/                  界面截图与手势总览
│  ├─ exports/                      透明底 1200×1500 PNG
│  └─ verification/                 最近一次验证结果
├─ TripoHand.glb                    源模型（未绑定）
└─ references/ selfmade-hand/       本地参考与早期自研实验（不随仓库发布）
```

## 已知局限

- 蒙皮为 Blender Bone Heat 自动权重后清理（每顶点最多 4 影响），并非手工逐点刷权；未穷举全部关节极限组合，大幅屈曲时线性混合蒙皮可能出现指节或拇指穿插。
- 拇指 IP 轴系修正按约 90° 执行；更精细的对掌角度可在 `rebind_weights.py` 中调整后重新验证。
- 联动层只在当前页面会话中持续保留，刷新页面后归零；自定义手势只保存关节基础层，不保存联动层。
- MIRROR 只影响网页渲染与导出，不修改 GLB 资产；镜像后左右手语义互换。
- 验证在 Windows + headless Edge + SwiftShader 完成，其他浏览器 / GPU 组合未做穷举测试。
- 模型本身来自 AI 生成流程，轮廓和渲染杂线可能随视角变化；后续计划见 [Content announcement.md](Content%20announcement.md)。

## 许可证与第三方组件

- **代码 / 界面 / 着色器 / 脚本 / 文档**：MIT，见 [LICENSE](LICENSE)。
- **手模及其衍生资产**：`TripoHand.glb`、`src/assets/hand-tripo.glb`、`tripo-hand/rig/` 中的绑定输出、`src/assets/preset-icons.js`、`docs/` 中的渲染图、单文件 HTML 中内嵌的模型网格不自动适用 MIT；来源、权利确认与适用范围见 [LICENSE-MODEL.md](LICENSE-MODEL.md)。
- **第三方组件**：Three.js (MIT)、Jost (OFL-1.1)、Vite (MIT)、vite-plugin-singlefile (MIT)、Playwright Core (Apache-2.0) 等，完整说明与许可证文本见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) 与 [licenses/](licenses/)。
