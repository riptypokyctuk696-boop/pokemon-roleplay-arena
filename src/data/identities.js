// ---------- 30 种身份（第 32 轮）----------
// 写实或《宝可梦特别篇》风格。宝可梦世界如同真实社会，
// 有生计、执照、警察，也有走私宝可梦、偷猎和收保护费
// 等真正的犯罪，避免滑稽的反派。身份有别于 RPG 职业。
// 它代表角色的社会起点，决定导演的事件池
// （poolKey 对应 storyDirector.js 中的 IDENTITY_POOLS）
// 以及外界如何看待角色。
//
// 玩家可在 playerCharacter 的 customIdentity
// 自定义身份。此时 poolKey 默认为 wanderer，
// 自填的描述直接写入提示词。

export const IDENTITIES_V2 = [
  // ---- 平民与开放式起点 ----
  { key: 'wanderer', poolKey: 'wanderer', name: '自由新人', desc: '刚够年龄申领训练家执照的普通年轻人。无牵无挂，一无所有，一切都还在前方。' },
  { key: 'farmhand', poolKey: 'laborer', name: '宝可梦农场雇工', desc: '在大奶罐的棚舍和树果田间长大，惯做体力活。对宝可梦的认识全靠田间经验，少有书本知识。' },
  { key: 'fisher', poolKey: 'laborer', name: '渔家子弟', desc: '生在海边渔家。天没亮就起床，看得懂风浪，知道大海能养人，也会夺走人命。' },
  { key: 'miner', poolKey: 'laborer', name: '矿工子女', desc: '生在矿镇，身边是煤尘、矿灯和坑道。岩石属性的宝可梦既是伙伴，有时也是祸患。深知一天工钱的分量。' },
  { key: 'orphan', poolKey: 'laborer', name: '自立的孤儿', desc: '在孤儿院长大，打小就靠自己。没什么可失去的，也无人撑腰，想要什么都得亲手去争取。' },

  // ---- 世家与权贵 ----
  {
    key: 'clan', poolKey: 'clan', name: '名门世家子弟', startingMoney: 300000,
    desc: '出身显赫的训练家世家。金钱和人脉能为你敲开无数扇门，婚约、礼仪和长辈的期望也同样能把门锁死。',
    resources: '有家族账户或家族支持。角色可申请预支或接受家族转账。若正文确认到账，必须按实际金额更新 MONEY，不能因钱包余额少而否认。',
  },
  { key: 'clan-fallen', poolKey: 'clan', name: '没落世家后人', desc: '姓氏曾显赫一时，如今只剩空架子。往日声名既是家底也是债务，还有不少人盼着这个名字彻底消失。' },
  { key: 'elite-child', poolKey: 'league', name: '知名训练家子女', startingMoney: 80000, desc: '父母一方在全区家喻户晓，走到哪儿都被拿来比较。这道影子是助力还是枷锁，由你决定。', resources: '家人有名望和人脉，正文确认时可获得合理的经济支持。' },

  // ---- 灰色地带与犯罪（严肃基调）----
  { key: 'street', poolKey: 'street', name: '街头江湖客', desc: '在城市地下圈子里长大，熟悉各种门路，欠下几笔难还的人情。档案厚到偶尔会引起调查员的注意。' },
  { key: 'crime-runner', poolKey: 'criminal', name: '犯罪组织跑腿人', desc: '曾经或仍在为犯罪组织打杂，送货不过问内容，望风、打听消息。赚的干净钱很少，退路也越来越窄。' },
  { key: 'ex-grunt', poolKey: 'criminal', name: '金盆洗手的前队员', desc: '离开犯罪组织后正努力过清白日子。可组织不喜欢知情太多的人自在走动，警方也还记得这个名字。' },
  { key: 'smuggler-child', poolKey: 'criminal', name: '宝可梦走私商子女', desc: '家人经营着谁也不敢写在纸上的生意，私下买卖宝可梦。童年伴着深夜的货运声和邻居躲闪的目光。' },
  { key: 'informant', poolKey: 'criminal', name: '双面线人', desc: '靠给地下势力和警方卖消息谋生。人人都需要你，谁也不信你。像走钢丝，往哪边摔都疼。' },
  { key: 'poacher-turned', poolKey: 'criminal', name: '改过的偷猎帮工', desc: '曾为糊口跟过宝可梦偷猎团，如今已洗手不干。既懂陷阱也懂销赃渠道，护林员和恶人都想得到这些知识。' },

  // ---- 执法 ----
  { key: 'police-trainee', poolKey: 'police', name: '警校学员', desc: '警校实习期，制服崭新，理想未改。很快就会发现，纸面上的规章与街头的现实有差距。' },
  { key: 'police-family', poolKey: 'police', name: '警察世家子弟', desc: '家里几代人都在本地当警察。从小看什么都讲程序，也听过父母在饭桌上从来没说完的案子。' },
  { key: 'intl-police-aide', poolKey: 'police', name: '国际警察实习助理', desc: '在国际警察办公室做文书。虽是案头工作，经手的档案却揭开了远比新闻里庞大的地下世界。' },

  // ---- 护林与自然 ----
  { key: 'ranger', poolKey: 'ranger', name: '见习护林员', desc: '学习巡林、拆除陷阱、救助野生宝可梦，也不得不面对一个事实。偷猎早已形成一门产业。' },
  { key: 'park-warden', poolKey: 'ranger', name: '保护区帮工', desc: '在宝可梦保护区喂食、打扫棚舍、记录健康状况。比谁都亲近宝可梦，工作却毫不起眼。' },

  // ---- 学术 ----
  { key: 'scholar', poolKey: 'scholar', name: '研究助理', desc: '在宝可梦研究室领薪打杂，录数据、洗试管、跑野外。有时会发现数据与博士公布的结果对不上。' },
  { key: 'archaeologist', poolKey: 'scholar', name: '考古学徒', desc: '跟着考古队发掘遗迹。大多时候只管扫尘搬运，偶尔却能从刻有古代宝可梦的石板上读到史书未载的故事。' },

  // ---- 医疗 ----
  { key: 'nurse-trainee', poolKey: 'medic', name: '宝可梦中心实习生', desc: '在宝可梦中心轮班，包扎、值夜、安慰急救室外哭泣的训练家。看过观众席上看不见的对战代价。' },
  { key: 'field-medic', poolKey: 'medic', name: '野外救援队员', desc: '野外救援队的见习成员。暴风雨、山崩、生手训练家遇险，大家往外逃时，你得往里跑。' },

  // ---- 联盟与竞技 ----
  { key: 'gym-trainee', poolKey: 'league', name: '道馆弟子', desc: '吃住都在本地道馆。扫地、排日程、给挑战者当陪练，换来师父一回回的悉心指点。' },
  { key: 'league-dropout', poolKey: 'league', name: '中途退赛的联盟选手', desc: '曾踏上联盟赛场，却因落败、缺钱或难言之隐而中途退出。如今再走旧路，眼光已大不相同。' },

  // ---- 媒体 ----
  { key: 'journalist', poolKey: 'media', name: '见习记者', desc: '为地方报社跑新闻，报道节庆、事故和赛事。渐渐发现被压下来的新闻才最值得一读。' },
  { key: 'photographer', poolKey: 'media', name: '野生宝可梦摄影师', desc: '靠拍野生宝可梦谋生。为一瞬的画面蹲守灌木丛数小时，镜头偶尔也会拍到不该拍的东西。' },

  // ---- 表演与服务 ----
  { key: 'performer', poolKey: 'performer', name: '宝可梦街头艺人', desc: '与宝可梦一同卖艺。行人多时吃得饱，雨天就挨饿。人行道是舞台，过路人是观众。' },
  { key: 'merchant', poolKey: 'merchant', name: '行商子女', startingMoney: 30000, desc: '家人随季节在城镇间贩货。什么都知道行情，哪个集市都有熟人，深知最赚钱的商品是消息。', resources: '可借助家里的货本和商路，只有正文确认收到款项或转账到账时才能增加资助金额。' },
  { key: 'breeder', poolKey: 'breeder', name: '培育场子女', desc: '家人持证培育宝可梦，熟知各个血系的血统与习性，最痛恨给行业抹黑的走私贩。' },
]

/** 按键查找身份，找不到时回退为自由新人。 */
export function getIdentityV2(key) {
  return IDENTITIES_V2.find((i) => i.key === key) ?? IDENTITIES_V2[0]
}

const RICH_CUSTOM_IDENTITY = /富豪|富有|富裕|有钱|富二代|富家|豪门|财阀|贵族|皇室|王室|世家|家族.*(?:钱|财|富|权)|继承|đại gia|giàu|tài phiệt|tỷ phú|triệu phú|quý tộc|hoàng gia|gia tộc.*(?:tiền|giàu|quyền)|thừa kế/i

/** 初始资金随身份变化，非所有角色都从 3,000 开始。 */
export function startingMoneyForIdentity(identityKey, playerCharacter = {}) {
  const custom = playerCharacter?.customIdentity
  if (custom && RICH_CUSTOM_IDENTITY.test(`${custom.name ?? ''} ${custom.desc ?? ''}`)) return 300000
  return Number(getIdentityV2(identityKey)?.startingMoney) || 3000
}

/**
 * 每轮都向主 API 与变量更新 API 发送固定设定，
 * 确保身份、出身和资源不会随上下文窗口滚动而丢失。
 */
export function buildIdentityContext({
  identityKey, playerCharacter = {}, playerName = '', playerProfile = {},
  regionName = '', areaName = '',
} = {}) {
  const preset = getIdentityV2(identityKey)
  const custom = playerCharacter?.customIdentity
  const customLooksRich = custom && RICH_CUSTOM_IDENTITY.test(`${custom.name ?? ''} ${custom.desc ?? ''}`)
  const identity = custom?.name || custom?.desc
    ? {
      ...preset,
      ...custom,
      resources: custom.resources ?? preset.resources ?? (customLooksRich
        ? '自定义身份表明角色财力雄厚或有家族支持。允许合理请求或接受资助，正文确认现金到手或转账到账后，按实更新 MONEY。'
        : ''),
    }
    : preset
  const parts = [
    '[系统·固定角色设定，写作与提取变量时始终遵循，禁止提及本备注。]',
    `主角为${playerName || playerProfile?.name || '玩家'}${playerCharacter?.gender ? `，性别为${({ Nam: '男', Nữ: '女', Khác: '其他', male: '男', female: '女', other: '其他' })[playerCharacter.gender] ?? playerCharacter.gender}` : ''}${playerCharacter?.age || playerProfile?.age ? `，${playerCharacter.age || playerProfile.age} 岁` : ''}。`,
    playerCharacter?.appearance ? `外貌为${playerCharacter.appearance}。` : '',
    `身份为${identity.name}。${identity.desc}`,
    identity.resources ? `与身份相符的资源为${identity.resources}` : '',
    regionName || areaName ? `已选出身地为${regionName || playerCharacter?.originRegionKey || '地区未知'}的${areaName || '未选城市'}。` : '',
    `钱包或存档显示余额为 ₽${Math.max(0, Number(playerProfile?.money) || 0).toLocaleString('zh-CN')}。这是现有资金，角色依然有权动用符合身份的资源。正文中所有实际收支均须按实声明 MONEY。`,
  ]
  return parts.filter(Boolean).join('\n')
}
