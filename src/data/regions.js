// 九个地区按各代游戏旅程排列代表性区域，配置合理的野生等级区间。
//
// 地理数据经手工整理，物种、数值和招式列表仍由资料库提供。
//
// 地点匹配不区分大小写，优先长关键词。保留旧预设使用的多语地名。

export const REGIONS = [
  {
    key: 'kanto', name: 'Kanto', gen: 1,
    areas: [
      { key: 'pallet', name: 'Pallet Town', keys: ['Pallet'], level: [2, 5] },
      { key: 'viridian-route', name: 'Route 1-2 / Viridian Forest', keys: ['Route 1', 'Route 2', 'Viridian'], level: [2, 7] },
      { key: 'pewter', name: 'Pewter City / Mt. Moon', keys: ['Pewter', 'Mt. Moon', 'Mount Moon'], level: [7, 12] },
      { key: 'cerulean', name: 'Cerulean / Route 24-25', keys: ['Cerulean', 'Route 24', 'Route 25', 'Nugget Bridge'], level: [10, 16] },
      { key: 'vermilion', name: 'Vermilion / S.S. Anne', keys: ['Vermilion', 'S.S. Anne', 'SS Anne'], level: [14, 20] },
      { key: 'lavender', name: 'Lavender / Rock Tunnel', keys: ['Lavender', 'Rock Tunnel', 'Pokémon Tower', 'Pokemon Tower'], level: [17, 24] },
      { key: 'celadon', name: 'Celadon / Saffron', keys: ['Celadon', 'Saffron', 'Silph'], level: [22, 30] },
      { key: 'fuchsia', name: 'Fuchsia / Safari Zone', keys: ['Fuchsia', 'Safari Zone'], level: [24, 34], safari: true },
      { key: 'cinnabar', name: 'Cinnabar / Seafoam Islands', keys: ['Cinnabar', 'Seafoam'], level: [28, 40] },
      { key: 'victory-road-kanto', name: 'Victory Road / Indigo Plateau', keys: ['Victory Road', 'Indigo Plateau', 'Indigo'], level: [40, 50] },
      { key: 'cerulean-cave', name: 'Cerulean Cave', keys: ['Cerulean Cave', 'Unknown Dungeon'], level: [50, 65] },
    ],
  },
  {
    key: 'johto', name: 'Johto', gen: 2,
    areas: [
      { key: 'newbark', name: 'New Bark Town / Route 29-31', keys: ['New Bark', 'Route 29', 'Route 30', 'Route 31'], level: [2, 6] },
      { key: 'violet', name: 'Violet City / Sprout Tower', keys: ['Violet City', 'Sprout Tower', 'Ruins of Alph'], level: [4, 9] },
      { key: 'azalea', name: 'Azalea / Union Cave / Ilex Forest', keys: ['Azalea', 'Union Cave', 'Ilex'], level: [7, 13] },
      { key: 'goldenrod', name: 'Goldenrod City / National Park', keys: ['Goldenrod', 'National Park'], level: [10, 16] },
      { key: 'ecruteak', name: 'Ecruteak / Burned Tower', keys: ['Ecruteak', 'Burned Tower', 'Tin Tower', 'Bell Tower'], level: [13, 20] },
      { key: 'olivine', name: 'Olivine / Whirl Islands', keys: ['Olivine', 'Whirl Islands', 'Cianwood'], level: [17, 25] },
      { key: 'mahogany', name: 'Mahogany / Lake of Rage', keys: ['Mahogany', 'Lake of Rage'], level: [20, 30] },
      { key: 'blackthorn', name: 'Blackthorn / Ice Path / Dragon\'s Den', keys: ['Blackthorn', 'Ice Path', "Dragon's Den"], level: [26, 36] },
      { key: 'victory-road-johto', name: 'Victory Road (Johto)', keys: ['Victory Road'], level: [38, 48] },
      { key: 'mt-silver', name: 'Mt. Silver', keys: ['Mt. Silver', 'Mount Silver'], level: [55, 70] },
    ],
  },
  {
    key: 'hoenn', name: 'Hoenn', gen: 3,
    areas: [
      { key: 'littleroot', name: 'Littleroot / Route 101-103', keys: ['Littleroot', 'Route 101', 'Route 102', 'Route 103', 'Oldale'], level: [2, 6] },
      { key: 'petalburg', name: 'Petalburg / Petalburg Woods', keys: ['Petalburg', 'Rustboro'], level: [4, 10] },
      { key: 'dewford', name: 'Dewford / Granite Cave', keys: ['Dewford', 'Granite Cave', 'Slateport'], level: [8, 15] },
      { key: 'mauville', name: 'Mauville / Route 110-111', keys: ['Mauville', 'Route 110', 'Route 111', 'Verdanturf'], level: [12, 19] },
      { key: 'fallarbor', name: 'Fallarbor / Mt. Chimney / Lavaridge', keys: ['Fallarbor', 'Mt. Chimney', 'Lavaridge', 'Jagged Pass'], level: [15, 23] },
      { key: 'fortree', name: 'Fortree / Route 119-120', keys: ['Fortree', 'Route 119', 'Route 120', 'Weather Institute'], level: [22, 30] },
      { key: 'lilycove', name: 'Lilycove / Mt. Pyre', keys: ['Lilycove', 'Mt. Pyre'], level: [26, 34] },
      { key: 'mossdeep', name: 'Mossdeep / Seafloor Cavern', keys: ['Mossdeep', 'Seafloor Cavern', 'Sootopolis'], level: [30, 40] },
      { key: 'victory-road-hoenn', name: 'Victory Road / Ever Grande', keys: ['Victory Road', 'Ever Grande'], level: [40, 50] },
      { key: 'sky-pillar', name: 'Sky Pillar / Cave of Origin', keys: ['Sky Pillar', 'Cave of Origin'], level: [50, 68] },
    ],
  },
  {
    key: 'sinnoh', name: 'Sinnoh', gen: 4,
    areas: [
      { key: 'twinleaf', name: 'Twinleaf / Lake Verity / Route 201', keys: ['Twinleaf', 'Lake Verity', 'Route 201', 'Sandgem'], level: [2, 6] },
      { key: 'jubilife', name: 'Jubilife / Oreburgh', keys: ['Jubilife', 'Oreburgh'], level: [4, 10] },
      { key: 'floaroma', name: 'Floaroma / Eterna Forest', keys: ['Floaroma', 'Eterna', 'Valley Windworks'], level: [8, 15] },
      { key: 'hearthome', name: '家缘市 / 天冠山山脚', keys: ["Hearthome / Mt. Coronet (chân núi)", 'Hearthome', 'Solaceon'], level: [14, 21] },
      { key: 'veilstone', name: 'Veilstone / Pastoria', keys: ['Veilstone', 'Pastoria', 'Great Marsh'], level: [18, 27], safari: true },
      { key: 'canalave', name: 'Canalave / Iron Island', keys: ['Canalave', 'Iron Island', 'Fuego Ironworks'], level: [24, 33] },
      { key: 'snowpoint', name: 'Snowpoint / Route 216-217', keys: ['Snowpoint', 'Route 216', 'Route 217', 'Acuity'], level: [30, 40] },
      { key: 'coronet', name: 'Mt. Coronet / Spear Pillar', keys: ['Mt. Coronet', 'Spear Pillar'], level: [38, 50] },
      { key: 'victory-road-sinnoh', name: 'Victory Road / Pokémon League', keys: ['Victory Road', 'Pokémon League', 'Pokemon League'], level: [42, 52] },
      { key: 'stark-mountain', name: 'Stark Mountain / Turnback Cave', keys: ['Stark Mountain', 'Turnback Cave', 'Battle Zone'], level: [52, 68] },
    ],
  },
  {
    key: 'unova', name: 'Unova', gen: 5,
    areas: [
      { key: 'nuvema', name: 'Nuvema / Route 1 / Accumula', keys: ['Nuvema', 'Accumula'], level: [2, 6] },
      { key: 'striaton', name: 'Striaton / Dreamyard', keys: ['Striaton', 'Dreamyard'], level: [4, 10] },
      { key: 'nacrene', name: 'Nacrene / Pinwheel Forest', keys: ['Nacrene', 'Pinwheel'], level: [8, 14] },
      { key: 'castelia', name: 'Castelia City', keys: ['Castelia'], level: [12, 19] },
      { key: 'nimbasa', name: 'Nimbasa / Desert Resort', keys: ['Nimbasa', 'Desert Resort', 'Relic Castle'], level: [16, 24] },
      { key: 'driftveil', name: 'Driftveil / Chargestone Cave', keys: ['Driftveil', 'Chargestone'], level: [22, 30] },
      { key: 'mistralton', name: 'Mistralton / Twist Mountain', keys: ['Mistralton', 'Twist Mountain', 'Celestial Tower'], level: [26, 34] },
      { key: 'opelucid', name: 'Opelucid / Dragonspiral Tower', keys: ['Opelucid', 'Dragonspiral'], level: [32, 42] },
      { key: 'victory-road-unova', name: 'Victory Road (Unova)', keys: ['Victory Road'], level: [42, 52] },
      { key: 'giant-chasm', name: 'Giant Chasm', keys: ['Giant Chasm'], level: [50, 66] },
    ],
  },
  {
    key: 'kalos', name: 'Kalos', gen: 6,
    areas: [
      { key: 'vaniville', name: 'Vaniville / Aquacorde / Santalune Forest', keys: ['Vaniville', 'Aquacorde', 'Santalune'], level: [2, 7] },
      { key: 'lumiose-low', name: '密阿雷市郊外', keys: ["Lumiose City (ngoại vi)", 'Lumiose'], level: [6, 13] },
      { key: 'camphrier', name: 'Camphrier / Connecting Cave', keys: ['Camphrier', 'Connecting Cave', 'Ambrette'], level: [10, 17] },
      { key: 'geosenge', name: 'Geosenge / Reflection Cave / Shalour', keys: ['Geosenge', 'Reflection Cave', 'Shalour'], level: [15, 23] },
      { key: 'coumarine', name: 'Coumarine / Route 13-14', keys: ['Coumarine', 'Lumiose Badlands'], level: [20, 28] },
      { key: 'laverre', name: 'Laverre / Poké Ball Factory', keys: ['Laverre', 'Poké Ball Factory', 'Pokeball Factory'], level: [24, 32] },
      { key: 'anistar', name: 'Anistar / Frost Cavern / Dendemille', keys: ['Anistar', 'Frost Cavern', 'Dendemille'], level: [28, 38] },
      { key: 'snowbelle', name: 'Snowbelle / Pokémon Village', keys: ['Snowbelle', 'Pokémon Village', 'Pokemon Village'], level: [34, 44] },
      { key: 'victory-road-kalos', name: 'Victory Road (Kalos)', keys: ['Victory Road'], level: [44, 55] },
      { key: 'terminus-cave', name: 'Terminus Cave', keys: ['Terminus Cave'], level: [48, 62] },
    ],
  },
  {
    key: 'alola', name: 'Alola', gen: 7,
    areas: [
      { key: 'melemele', name: '美乐美乐岛 / 利利小镇 / 好奥乐市', keys: ["Đảo Melemele / Iki Town / Hau'oli", 'Melemele', 'Iki Town', "Hau'oli", 'Hauoli'], level: [2, 8] },
      { key: 'verdant', name: 'Verdant Cavern / Ten Carat Hill', keys: ['Verdant Cavern', 'Ten Carat'], level: [6, 12] },
      { key: 'akala', name: '阿卡拉岛 / 慷待市 / 欧哈纳镇', keys: ["Đảo Akala / Heahea / Paniola", 'Akala', 'Heahea', 'Paniola', 'Brooklet Hill'], level: [10, 18] },
      { key: 'wela', name: 'Wela Volcano / Lush Jungle', keys: ['Wela', 'Lush Jungle', 'Konikoni'], level: [16, 24] },
      { key: 'ulaula', name: '乌拉乌拉岛 / 马利埃静市', keys: ["Đảo Ula'ula / Malie City", "Ula'ula", 'Ulaula', 'Malie'], level: [20, 28] },
      { key: 'thrifty', name: 'Mount Hokulani / Thrifty Megamart', keys: ['Hokulani', 'Thrifty Megamart', 'Tapu Village'], level: [26, 34] },
      { key: 'poni', name: '波尼岛 / 海洋居民之村', keys: ["Đảo Poni / Seafolk Village", 'Poni', 'Seafolk'], level: [32, 42] },
      { key: 'vast-poni', name: 'Vast Poni Canyon / Altar', keys: ['Vast Poni', 'Altar of the Sunne', 'Altar of the Moone'], level: [40, 50] },
      { key: 'mount-lanakila', name: 'Mount Lanakila / Pokémon League', keys: ['Lanakila'], level: [44, 55] },
      { key: 'ultra-space', name: 'Ultra Space / Ultra Wormhole', keys: ['Ultra Space', 'Ultra Wormhole'], level: [55, 70] },
    ],
  },
  {
    key: 'galar', name: 'Galar', gen: 8,
    areas: [
      { key: 'postwick', name: 'Postwick / Wedgehurst / Slumbering Weald', keys: ['Postwick', 'Wedgehurst', 'Slumbering Weald'], level: [2, 7] },
      { key: 'wild-area-south', name: '旷野地带南部', keys: ["Wild Area (phía nam)", 'Wild Area', 'Motostoke Riverbank', 'Dappled Grove'], level: [7, 18] },
      { key: 'motostoke', name: 'Motostoke / Galar Mine', keys: ['Motostoke', 'Galar Mine'], level: [10, 17] },
      { key: 'hulbury', name: 'Turffield / Hulbury', keys: ['Turffield', 'Hulbury'], level: [14, 22] },
      { key: 'hammerlocke', name: 'Hammerlocke / Route 6', keys: ['Hammerlocke'], level: [20, 28] },
      { key: 'stow-on-side', name: 'Stow-on-Side / Glimwood Tangle / Ballonlea', keys: ['Stow-on-Side', 'Glimwood', 'Ballonlea'], level: [24, 32] },
      { key: 'circhester', name: 'Circhester / Route 8-9', keys: ['Circhester'], level: [28, 38] },
      { key: 'spikemuth', name: 'Spikemuth / Route 10', keys: ['Spikemuth'], level: [34, 44] },
      { key: 'wyndon', name: 'Wyndon / Champion Cup', keys: ['Wyndon', 'Champion Cup'], level: [42, 52] },
      { key: 'crown-tundra', name: 'Isle of Armor / Crown Tundra', keys: ['Isle of Armor', 'Crown Tundra', 'Dyna Tree'], level: [55, 68] },
    ],
  },
  {
    key: 'paldea', name: 'Paldea', gen: 9,
    areas: [
      { key: 'cabo-poco', name: 'Cabo Poco / Poco Path / Los Platos', keys: ['Cabo Poco', 'Poco Path', 'Los Platos', 'Inlet Grotto'], level: [2, 7] },
      { key: 'mesagoza', name: 'Mesagoza / South Province', keys: ['Mesagoza', 'South Province'], level: [5, 14] },
      { key: 'cortondo', name: 'Cortondo / Alfornada', keys: ['Cortondo', 'Alfornada'], level: [12, 20] },
      { key: 'levincia', name: 'Levincia / East Province', keys: ['Levincia', 'East Province', 'Artazon'], level: [16, 26] },
      { key: 'cascarrafa', name: 'Cascarrafa / Asado Desert', keys: ['Cascarrafa', 'Asado Desert', 'Porto Marinada'], level: [22, 32] },
      { key: 'medali', name: 'Medali / West Province', keys: ['Medali', 'West Province'], level: [28, 38] },
      { key: 'montenevera', name: 'Montenevera / Glaseado Mountain', keys: ['Montenevera', 'Glaseado'], level: [34, 46] },
      { key: 'north-province', name: 'North Province / Team Star hideouts', keys: ['North Province', 'Team Star'], level: [40, 52] },
      { key: 'great-crater', name: 'Great Crater of Paldea / Area Zero', keys: ['Great Crater', 'Area Zero', 'Zero Lab'], level: [55, 70] },
      { key: 'kitakami', name: 'Kitakami / Blueberry Academy (DLC)', keys: ['Kitakami', 'Blueberry'], level: [55, 68] },
    ],
  },
]

const REGION_BY_KEY = new Map(REGIONS.map((r) => [r.key, r]))

export function getRegion(regionKey) {
  return REGION_BY_KEY.get(regionKey) ?? null
}

export function getArea(regionKey, areaKey) {
  const region = getRegion(regionKey)
  return region?.areas.find((a) => a.key === areaKey) ?? null
}

/** 按区域生成野生等级，地点缺失或错误时回退到 8 至 15 级，避免阻断对战。 */
export function randomWildLevel(location, partyLevel = null) {
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  let [lo, hi] = area?.level ?? [8, 15]
  // 第 39 版起参考队伍等级。最高不超过队伍等级加 4 或区域上限，最低参考队伍等级减 3，不低于 2。
  if (partyLevel != null && partyLevel > 0) {
    const cap = partyLevel + 4
    const floor = Math.max(2, partyLevel - 3)
    hi = Math.min(hi, cap)
    lo = Math.max(2, Math.min(lo, hi))
    lo = Math.max(lo, Math.min(floor, hi))
  }
  if (hi < lo) hi = lo
  return lo + Math.floor(Math.random() * (hi - lo + 1))
}

/** 正文地点匹配优先采用较长的关键词，降低短地名误命中的概率。
 * @param {string} text
 * @param {{regionKey, areaKey}|null} currentLocation 当前位置，用来优先匹配同一地区
 * @returns {{regionKey, areaKey}|null} 找到时返回新位置，否则返回 null */
// 第 38 版解析预设 Metadata 元数据中的日期、时刻、地区、区域和天气，定位时优先参考地点字段。
export function detectLocationFromMetadata(text, currentLocation = null) {
  if (!text) return null
  const line = (text.match(/\[\s*metadata[^\]]*\]/i) || [])[0]
  if (!line) return null
  const lower = line.toLowerCase()
  // 先确认地区。
  let region = REGIONS.find((r) => lower.includes(r.name.toLowerCase()))
  const scanRegions = region ? [region] : REGIONS
  const cands = []
  for (const r of scanRegions) {
    for (const area of r.areas) {
      const names = [area.name, ...(area.keys ?? [])]
      for (const nm of names) {
        if (nm.length >= 3 && lower.includes(nm.toLowerCase())) {
          cands.push({ regionKey: r.key, areaKey: area.key, len: nm.length })
          break
        }
      }
    }
  }
  if (!cands.length) return null
  cands.sort((a, b) => b.len - a.len)
  const best = cands[0]
  if (currentLocation && best.regionKey === currentLocation.regionKey && best.areaKey === currentLocation.areaKey) return null
  return { regionKey: best.regionKey, areaKey: best.areaKey }
}

export function detectMentionedArea(text, currentLocation = null) {
  if (!text) return null
  const lower = text.toLowerCase()

  // 第 47 版统计提及频次，避免偶然提到的月见山盖过反复出现的华蓝市。
  function countOccurrences(hay, needle) {
    let n = 0
    let i = hay.indexOf(needle)
    while (i !== -1) { n++; i = hay.indexOf(needle, i + needle.length) }
    return n
  }

  const candidates = []
  for (const region of REGIONS) {
    for (const area of region.areas) {
      let mentions = 0
      let keyLength = 0
      for (const k of area.keys) {
        const c = countOccurrences(lower, k.toLowerCase())
        if (c > 0) {
          mentions += c
          keyLength = Math.max(keyLength, k.length)
        }
      }
      if (mentions > 0) candidates.push({ regionKey: region.key, areaKey: area.key, mentions, keyLength })
    }
  }
  if (!candidates.length) return null

  // 依次优先当前地区、较多提及次数和较长关键词。
  candidates.sort((a, b) => {
    const aSame = currentLocation && a.regionKey === currentLocation.regionKey ? 1 : 0
    const bSame = currentLocation && b.regionKey === currentLocation.regionKey ? 1 : 0
    if (aSame !== bSame) return bSame - aSame
    if (a.mentions !== b.mentions) return b.mentions - a.mentions
    return b.keyLength - a.keyLength
  })
  const best = candidates[0]

  // 当前位置提及次数不低于其他候选时，视为玩家仍在原处。
  // tag [[MOVE]]).
  if (currentLocation) {
    const cur = candidates.find(
      (c) => c.regionKey === currentLocation.regionKey && c.areaKey === currentLocation.areaKey,
    )
    if (cur && cur.mentions >= best.mentions) return null
  }

  // 仍在同一区域时保留原值。
  if (
    currentLocation &&
    best.regionKey === currentLocation.regionKey &&
    best.areaKey === currentLocation.areaKey
  ) {
    return null
  }
  return { regionKey: best.regionKey, areaKey: best.areaKey }
}


// 第 37 版。标记 safari 的区域启用狩猎玩法，可以投球、投饵或引诱，不进入普通对战。
export function isSafariArea(location) {
  if (!location) return false
  const area = getArea(location.regionKey, location.areaKey)
  return Boolean(area?.safari)
}
export function textMentionsSafari(text) {
  return /safari zone|great marsh|vùng safari|khu safari/i.test(text ?? '')
}
