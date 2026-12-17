// 第 28 版。背景音乐按游戏场景选择，按优先级依次尝试本地音轨，缺失时使用通用曲目。
//
// 地名和音乐氛围的对应关系由人工维护。保留旧地名和越南语剧情关键词以识别历史记录。

import { getBossTier } from './bossTiers.js'
import { getArea, getRegion } from './regions.js'

// 区域按名称和别名分类，靠前的规则优先。
const AREA_TYPE_RULES = [
  {
    type: 'endgame', // 传说宝可梦的栖息地或异常空间
    words: [
      'ultra space', 'ultra wormhole', 'area zero', 'great crater', 'spear pillar',
      'turnback cave', 'sky pillar', 'cave of origin', 'giant chasm', 'dyna tree',
      'crown tundra', 'cerulean cave', 'mt. silver', 'mount silver',
    ],
  },
  {
    type: 'victory-road', // 冠军之路
    words: ['victory road', 'indigo', 'league', 'champion', 'plateau', 'lanakila', 'ever grande', 'wyndon'],
  },
  {
    type: 'tower', // 高塔与幽灵场景
    words: ['lavender', 'tower', 'pyre', 'burned', 'ruins', 'relic castle'],
  },
  {
    type: 'volcano',
    words: ['volcano', 'chimney', 'lavaridge', 'cinnabar', 'stark mountain', 'wela', 'jagged pass'],
  },
  {
    type: 'ice',
    words: ['ice path', 'snowpoint', 'snowbelle', 'frost', 'glaseado', 'montenevera', 'acuity', 'icefall'],
  },
  {
    type: 'cave', // 洞穴、山腹或矿坑
    words: [
      'cave', 'tunnel', 'mt. moon', 'mount moon', 'mt. coronet', 'coronet', 'mine',
      'chargestone', 'twist mountain', 'granite', 'seafloor', 'terminus', 'inlet grotto',
      'ten carat', 'hokulani', 'union',
    ],
  },
  {
    type: 'sea', // 海岸、岛屿和航道
    words: ['sea', 'island', 'islands', 'whirl', 'seafolk', 's.s. anne', 'ss anne', 'poni', 'dewford', 'slateport', 'hulbury', 'olivine'],
  },
  {
    type: 'forest', // 森林
    words: [
      'forest', 'woods', 'jungle', 'tangle', 'ilex', 'eterna', 'pinwheel', 'viridian',
      'petalburg', 'santalune', 'glimwood', 'lush', 'slumbering weald', 'dappled grove', 'kitakami',
    ],
  },
  {
    type: 'city', // 大城市
    words: [
      'city', 'saffron', 'celadon', 'goldenrod', 'castelia', 'lumiose', 'mesagoza',
      'motostoke', 'hammerlocke', 'jubilife', 'hearthome', 'veilstone', 'nimbasa',
      'lilycove', 'mauville', 'malie', 'levincia', 'cascarrafa', 'medali',
    ],
  },
  {
    type: 'town', // 起始村镇和宁静的小村庄
    words: [
      'pallet', 'town', 'new bark', 'littleroot', 'twinleaf', 'nuvema', 'vaniville',
      'postwick', 'wedgehurst', 'cabo poco', 'oldale', 'accumula', 'aquacorde', 'village',
    ],
  },
]

/** 获取区域的音乐类型，无法分类时使用地区主题。 */
export function classifyAreaType(area) {
  if (!area) return null
  const hay = `${area.name} ${(area.keys ?? []).join(' ')}`.toLowerCase()
  for (const rule of AREA_TYPE_RULES) {
    if (rule.words.some((w) => hay.includes(w))) return rule.type
  }
  return null
}

/** 探索音乐从特定场地依次回退到地区和通用探索曲。
 * @param {{regionKey, areaKey}|null} location
 * @returns {string[]} public/music 下不含扩展名的音轨键 */
export function resolveAreaTrackKeys(location) {
  const keys = []
  if (location) {
    const region = getRegion(location.regionKey)
    const area = getArea(location.regionKey, location.areaKey)
    const type = classifyAreaType(area)
    if (type) keys.push(`area-${type}`)
    if (region) keys.push(`region-${region.key}`)
  }
  keys.push('exploration')
  return keys
}

/** 根据对手的传说等级或身份选择战斗曲目，优先尝试最匹配的音轨。
 * @param {{name?:string}|null} enemyMon
 * @returns {string[]} */
export function resolveBattleTrackKeys(enemyMon, sceneText = '') {
  const tier = getBossTier(enemyMon?.name)
  if (tier?.key === 'high') return ['battle-legendary-high', 'battle-legendary', 'battle-boss', 'battle-wild', 'battle']
  if (tier) return ['battle-legendary', 'battle-boss', 'battle-wild', 'battle']
  // 第 67 版起，普通对手也会参考正文中的道馆、冠军、训练家等场景。
  const scene = resolveSceneTrackKeys(sceneText)
  if (scene && scene[0].startsWith('battle-')) return scene
  return ['battle-wild', 'battle']
}

/** 标题画面优先使用第 71 版加入的 title and adventure.mp3。 */
export const TITLE_TRACK_KEYS = ['title and adventure', 'title', 'exploration']

/** 商店背景音乐。 */
export const SHOP_TRACK_KEYS = ['shop']

/** 打开宝可梦中心时播放，兼容原文件名并支持休息曲目回退。 */
export const POKECENTER_TRACK_KEYS = ['pokecenter', 'pokemon center', 'rest', 'area-town']

/** 体力危急时临时覆盖战斗曲目。低血量音乐不可用时沿用战斗音乐。
 * @param {string[]} battleKeys 当前战斗曲目 */
export function resolveLowHpTrackKeys(battleKeys) {
  return ['low hp', ...(battleKeys ?? ['battle'])]
}

/** 警报阈值为最大体力的五分之一。 */
export const LOW_HP_RATIO = 0.2

/** 结果音效只播放一次，随后回到背景音乐。 */
export const VICTORY_TRACK_KEYS = ['victory']
export const DEFEAT_TRACK_KEYS = ['defeat']


// 第 67 版。根据最新正文识别音乐场景。多语短语只参与输入匹配。
//
// 同一位置命中多条时顺序决定优先级，冠军对战先于一般训练家。
const SCENE_RULES = [
  {
    keys: ['battle-champion-cynthia', 'battle-champion', 'battle-boss', 'battle'],
    words: ['cynthia'],
  },
  {
    keys: ['battle-champion', 'battle-boss', 'battle'],
    words: [
      'nhà vô địch', 'champion', 'tứ đại thiên vương', 'elite four', 'chung kết',
      'trận cuối cùng', 'ngôi vô địch',
    ],
  },
  {
    keys: ['battle-gym', 'battle-trainer', 'battle'],
    words: [
      'gym leader', 'chủ gym', 'phòng gym', 'thử thách gym', 'trận gym',
      'huy hiệu gym', 'giành huy hiệu', 'thủ lĩnh phòng tập',
    ],
  },
  {
    keys: ['battle-trainer-hard', 'battle-trainer', 'battle'],
    words: [
      'huấn luyện viên kỳ cựu', 'cao thủ', 'kẻ mạnh', 'đối thủ đáng gờm',
      'ace trainer', 'trainer kỳ cựu', 'thủ lĩnh băng', 'trùm',
    ],
  },
  {
    keys: ['battle-trainer', 'battle'],
    words: [
      'thách đấu', 'khiêu chiến', 'giao đấu với', 'đấu tập', 'trận đấu trainer',
      'huấn luyện viên khác', 'so tài',
    ],
  },
  {
    keys: ['pokecenter', 'rest', 'area-town'],
    words: [
      'trung tâm pokémon', 'trung tâm pokemon', 'pokémon center', 'pokemon center',
      'nurse joy', 'y tá joy', 'chữa trị cho pokémon', 'hồi phục pokémon',
      'máy hồi phục', 'quầy tiếp nhận pokémon',
    ],
  },
  {
    keys: ['rest', 'night', 'area-town'],
    words: [
      'cắm trại', 'dựng lều', 'quây quần', 'nghỉ chân', 'nghỉ ngơi', 'ngả lưng',
      'nhóm lửa trại', 'bữa tối', 'thả pokémon ra chơi', 'vuốt ve', 'ôm lấy',
      'chải lông', 'cho pokémon ăn',
    ],
  },
  {
    keys: ['area-endgame', 'battle-legendary', 'exploration'],
    words: [
      'huyền ảo', 'kỳ dị', 'không gian méo mó', 'ánh sáng huyền bí', 'cổ xưa bí ẩn',
      'luồng năng lượng lạ', 'thế giới khác', 'vết nứt không gian', 'điềm báo',
    ],
  },
]

/** 返回当前剧情场景的音乐候选列表，无法判断时保留原有音乐。
 * @param {string} text 最新一回合的正文
 * @returns {string[]|null} */
export function resolveSceneTrackKeys(text) {
  if (!text) return null
  // 仅检查末尾，避免开头对前情的回顾覆盖当前场景。
  const tail = text.slice(-1200).toLowerCase()
  // 以最后提到的场景为准。例如回忆昨天的道馆对战后进入宝可梦中心，应播放中心音乐。
  let best = null
  for (let r = 0; r < SCENE_RULES.length; r++) {
    const rule = SCENE_RULES[r]
    for (const w of rule.words) {
      const at = tail.lastIndexOf(w)
      if (at === -1) continue
      if (!best || at > best.at || (at === best.at && r < best.rank)) {
        best = { keys: rule.keys, at, rank: r }
      }
    }
  }
  return best?.keys ?? null
}

/** 按时段选择音乐，夜晚使用舒缓曲目。此项优先级最低。 */
export function resolveTimeOfDayTrackKeys(datePart) {
  if (datePart === 'đêm' || datePart === 'tối') return ['night', 'rest']
  return null
}
