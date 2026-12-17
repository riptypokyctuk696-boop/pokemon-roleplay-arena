# 简体中文化审计与回归记录

本次更新以 `169f8bb` 为基线。界面、内置提示词、默认文案、错误消息、源码注释和开发文档使用简体中文。历史更新日志按版本整理为中文摘要，原始日志通过 README 的固定提交链接保留。

## 界面和存档

- HTML 使用 `zh-CN`。旧界面设置读取时回退到简体中文，沿用 `zh` 存档短键。用户预设可明确指定非中文剧情语言。
- 组件直接渲染中文。旧译名仅供已知字段查表，页面载入后不会全局扫描和替换 DOM 文字。旧正文、预设正文、世界书、昵称和自定义内容保留原文。
- API 请求字段、模型参数、事件类型、包装标记、存档键、商品与物种 ID 均沿用现有协议。日期、天气和旧标签里有些内部键仍为越南语，界面显示时使用中文。
- 中文收款别名识别「你还收到了三百元奖金」等明确完结句。尾随的同额余额说明共享一次入账，继续用原有金额解析和账本。否定、假设及 NPC 自己收款仍被排除。

## 越南语残留清单

对仓库文本按常用越南语词、特有字母和音调组合筛查，并按调用点复核。字符命中包括旧数据、正则、查表键、协议、专名和回归样例。早期快照中 175 个文本文件有 154 个命中，当前变更的 177 个文本文件有 57 个命中（本报告单独统计）。音频、图片和地图资源文件保持原样。

| 保留类型 | 文件 | 用途 |
| --- | --- | --- |
| 历史翻译目录 | `src/i18n/uiLanguage.js`、`uiStaticExtras.js`、`zhStaticCatalog.js`、`shopLocalization.js`、`src/services/uiAutoTranslate.js` | 映射既有属性、商品来源文本和历史界面标记。兼容旧调用。 |
| 历史键和标签 | `src/components/IntroScreen.jsx`、`SimulationTester.jsx`、`ShopModal.jsx`、`src/context/GameContext.jsx`、`src/i18n/calendar.js`、`src/data/weather.js`、`pokemonAbilities.js`、`src/services/stateExtractor.js`、`semanticStateEngine.js`、`src/utils/storyStateProtocol.js` | 保留性别、时段、天气、档案键、未知特性标识、旧事件标签及机器字段。议价和旧状态补录指令只在标签中写协议字段，正文说明使用中文。 |
| 地点、物种与目录别名 | `src/data/regions.js`、`battleEnvironments.js`、`canonCharacters.js`、`canonProfiles.js`、`canonTrainers.js`、`pokemonEcology.js`、`pokemonGender.js`、`pokemonSpecies.js`、`pokemonHeldItems.js`、`shopGenerator.js`、`shopItems.js`、`trading.js` | 旧存档、历史别名及玩家多语输入可继续解析到相同地点、物种、道具和价格。 |
| 多语正文、动作和证据识别 | `src/components/AnimeBattleTester.jsx`、`RoleplayChat.jsx`、`src/data/identities.js`、`inputAdjudicator.js`、`musicTracks.js`、`playerPerks.js`、`storyDirector.js`、`storyScenes.js`、`worldProgress.js`、`src/services/gameplayEngine.js`、`src/i18n/storyLanguage.js`、`src/utils/actionChoices.js`、`battleOwnership.js`、`evolutionProtocol.js`、`manualStateRepair.js`、`ownedMonTarget.js`、`stateConsistency.js`、`stateCorrection.js`、`stateEvidence.js`、`stateScanPlan.js`、`storyArchive.js`、`storyNotebook.js`、`trainingProgress.js`、`wildBattleGate.js` | 除中文外继续识别玩家输入和旧剧情，用于交易、动作归属、音乐、状态和战斗分流。旧调用明确指定语言时仍可读取相应的行动选项标签。 |
| 预设来源标识 | `src/utils/outputCleanup.js`、`presetImport.js` | 匹配既有预设名称、系统块和模板字段。 |
| 回归输入 | `tests/battle-handoff.test.mjs`、`canon.test.mjs`、`gameplayLedger.test.mjs`、`zh-cn.test.mjs` | 验证历史标签、已有档案、越南语输入与预设语言要求依然可用。 |

## 验证范围

| 场景 | 检查内容 |
| --- | --- |
| 中文正文 | 以玩家实际所见正文构造模型请求。长文本、代词、已完成和取消的动作进入同一回合测试。 |
| 自定义数据 | 自创物品、宝可梦、技能或能力描述以及动态世界状态可入档。 |
| 独立事件 | 获得三瓶伤药与使用一瓶分别记录。考虑购买进化石后明确取消，无购买记录。 |
| 专项审核 | 审核携带最新账本。提取器和审核器都返回同一份礼物时只入账一次，遗漏的徽记继续补录。 |
| 账本持久化 | 浏览器刷新、重新生成、手动扫描不重复结算。旧标签、旧账本和缺失部分字段的旧存档继续加载。 |
| 响应协议 | 使用中文指令内的 JSONL 示例和模拟响应，覆盖正常结果、无变化、无效事件和解析恢复。 |
| 连续剧情 | 三个回合依次领取并使用道具、自创宝可梦入队、收取 300 元后支出 300 元。刷新后余额、背包和队伍一致。 |
| 引擎权威 | 单打、双打、投球成功与失败、捕获和升级、商店、治疗及 PC。以权威收据过滤剧情复述，满队两次捕获分别存入 PC。 |

自动化在本地和 Chrome 独立测试存档中执行。模型响应通过模拟接口提供，尚未验证具体线上模型的提取准确率。常规 `npm run build` 在当前 Windows 沙箱中遇到 esbuild 读取上级目录权限错误，基线同样复现。使用 Vite JS API 载入同一份配置完成生产构建，并用该产物执行浏览器测试。
