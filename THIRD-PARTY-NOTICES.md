# Third-party notices / 第三方组件说明

Phalanx Hand Studio 的源代码以 MIT License 发布（见 [LICENSE](LICENSE)）。它使用或打包了以下第三方组件；这些组件保留各自作者的版权与许可证。

完整许可证文本见 [licenses/](licenses/)。

| 组件 | 版本 | 许可证 | 使用方式 | 许可证文本 |
| --- | --- | --- | --- | --- |
| [three.js](https://threejs.org/) | 0.187.0 | MIT | 网页三维渲染引擎；打包进构建产物 | [licenses/three-MIT.txt](licenses/three-MIT.txt) |
| [Jost](https://github.com/indestructible-type/Jost)（经 [@fontsource/jost](https://fontsource.org/fonts/jost) 引入） | 5.3.1 | SIL Open Font License 1.1 | 界面拉丁字体（200 / 300 / 400）；字体数据内嵌于构建产物 | [licenses/jost-OFL-1.1.txt](licenses/jost-OFL-1.1.txt) |
| [Vite](https://vite.dev/) | 7.3.8 | MIT | 开发服务器与构建工具；仅开发 / 构建阶段使用 | [licenses/vite-MIT.txt](licenses/vite-MIT.txt) |
| [vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) | 2.3.4 | MIT | 生成单文件 HTML；仅构建阶段使用 | [licenses/vite-plugin-singlefile-MIT.txt](licenses/vite-plugin-singlefile-MIT.txt) |
| [playwright-core](https://playwright.dev/) | 1.66.0 | Apache-2.0 | 开发验证脚本；仅开发阶段使用，不随网页分发 | [licenses/playwright-core-Apache-2.0.txt](licenses/playwright-core-Apache-2.0.txt) |

## 模型与内容

- `TripoHand.glb`、`src/assets/hand-tripo.glb`、`tripo-hand/rig/` 中的绑定输出、`src/assets/preset-icons.js`、`docs/` 中的模型渲染与导出，以及单文件 HTML 中内嵌的模型网格数据，不属于上述第三方代码许可，也不自动适用 MIT；其来源、权利确认与使用范围见 [LICENSE-MODEL.md](LICENSE-MODEL.md)。
- 网页「内容声明」正文及 [Content announcement.md](Content announcement.md) 由项目作者提供。
- `node_modules/` 中的传递依赖（Rollup、esbuild、PostCSS 等的工具链依赖）仅用于开发 / 构建，不随网页分发；其许可证以各自包内的 LICENSE 文件为准。
