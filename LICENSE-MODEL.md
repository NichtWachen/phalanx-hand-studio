# 模型来源与使用说明 — Phalanx Hand Studio

本项目只打包一套手部模型：以用户提供的 `TripoHand.glb` 为源模型、在用户保存的解剖骨架上重新生成蒙皮的版本。代码、界面与文档按 [LICENSE](LICENSE) 的 MIT 授权发布；根目录的 MIT LICENSE **不适用于**下列模型资产及其衍生文件：

- `TripoHand.glb`
- `src/assets/hand-tripo.glb`
- `src/assets/preset-icons.js`
- `tripo-hand/rig/` 中的 `.blend` / `.glb` 文件
- `docs/screenshots/` 与 `docs/exports/` 中渲染当前模型的图片
- `PHALANX-hand-studio.html` 与构建产物中内嵌的模型网格数据

## 源模型

- **TripoHand.glb**（项目根目录，481,104 字节）：9,999 顶点 / 19,994 三角面，闭合流形（0 边界边、0 非流形边、1 个连通体）；原始文件没有骨骼、蒙皮、UV 或动画，只有几何、法线和一个材质；指甲为网格自带的雕刻几何。
- 文件元数据中的 generator 为 `Beijing VAST…AIGC Content`（Tripo AI 生成）。该模型由项目提供方提供，并按**商用 / 私有授权**确认使用；文件内没有作者或授权字符串。
- **权利确认**：项目作者（Tripo 付费用户）确认：
  > 付费用户：您对在 Tripo 上生成的所有 3D 模型拥有完整的所有权和商用权。

  项目作者据此决定在本公开仓库中包含该模型及其衍生资产。该确认原文由项目作者提供；如 Tripo 服务条款或授权范围发生变化，请以最新条款为准。

## 当前手模（`src/assets/hand-tripo.glb`）

- **指甲与网格**：保留源模型原有指甲几何与拓扑；项目没有新增甲面着色器、指甲颜色或改变指甲拓扑。模型原有的 PBR 材质在网页中被项目自己的 Toon / Flat / Line 着色器替换。
- **骨架**：用户在 Blender 中按解剖结构重新绑定的 20 根变形骨骼（`palm`、`thumb_1..3`、`index_1..4`、`middle_1..4`、`ring_1..4`、`little_1..4`），父子关系为腕部根骨 → CMC → MCP → PIP → DIP。骨架输入为 `tripo-hand/rig/tripo-hand-rigged.blend`，该文件在绑定流程中保持只读、不被改写；导出后的骨骼位置与用户骨架一致。
- **蒙皮权重**：`tripo-hand/rig/rebind_weights.py` 丢弃源文件中沿用的旧权重，按用户骨架重新执行 Blender Bone Heat 自动权重并清理：9,999 个顶点全部有权重（0 个未绑定顶点），每顶点最多 4 个归一化影响，平均 2.2 个影响 / 顶点。输出为 `tripo-hand/rig/tripo-hand-rigged-weighted.blend` 与 `tripo-hand/rig/tripo-hand-rigged.glb`（当前 567,896 字节），网页使用复制到 `src/assets/hand-tripo.glb` 的同版本。
- **拇指 IP 轴系修正**：绑定流程在加权工作副本中把 `thumb_3`（IP）骨骼的局部轴系绕自身长轴滚转 +90°（右手系；等效于左手螺旋方向 -90°，与网页端 `stage.js` 的拇指 IP 关节轴系处理一致），以匹配拇指对掌时 IP 屈曲平面的解剖方向。该修正只改变关节轴系，不移动关节位置；权重统计与顶点绑定不受影响。修正记录见 `tripo-hand/rig/rig_meta.json` 的 `thumb_ip_roll`。
- **预设机位**：舒展从手背观察，比耶 / 指向 / 轻握从掌面 3/4 观察；机位定义见 `src/hand/models.js`。
- **权重与关节局限**：自动权重并非手工逐点刷权；指关节位置按用户解剖骨架保留（四指 MCP / PIP / DIP 从截面中心向背侧的比例实测约 0.26–0.76，不再采用早期的统一背侧比例规则）；大幅屈曲时线性混合蒙皮仍可能出现指节或拇指穿插。

## 项目对模型资产的修改

1. 将原始 Tripo 网格转换到项目静止坐标系（手指 +X、背侧 +Y、拇指 +Z），并缩放到总手长 0.2154542 m；保留原指甲几何。
2. 使用用户重新绑定的 20 关节解剖骨架；项目没有移动用户关节位置。
3. 重新计算蒙皮权重（Bone Heat + 每顶点最多 4 影响并归一化），并加入拇指 IP 的轴系滚转修正。
4. 导出 GLB 供网页蒙皮与联动使用；网页端联动控制层为项目实现（TripoHand 源文件没有控制骨骼或约束）。

## 分发与授权

- 模型及其衍生资产（`TripoHand.glb`、`src/assets/hand-tripo.glb`、`src/assets/preset-icons.js`、`tripo-hand/rig/` 中的绑定输出、`docs/screenshots/` 与 `docs/exports/` 中的渲染图、`PHALANX-hand-studio.html` 等构建产物中内嵌的模型数据）不自动适用 [LICENSE](LICENSE) 的 MIT 许可；本仓库在项目作者上述确认下公开它们，具体权利与使用范围以本文件和 Tripo 适用条款为准。
- 页脚「内容声明」按钮打开的文本来自 [Content announcement.md](Content announcement.md)，并已内嵌到网页与单文件 HTML。
