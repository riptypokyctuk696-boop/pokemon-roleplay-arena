// 判断对战归属（第 119 次更新）。[[BATTLE]] 只触发玩家本人的对战。即便模型在末尾加了标记，也不能把玩家旁观 NPC 或同伴挑战道馆的情节变成玩家队伍的对战。

const PLAYER_BATTLE_RE = /(?:\b(?:tôi|mình|ta|main|người\s*chơi|nhân\s*vật\s*chính|(?<!của\s)cậu)\b.{0,28}(?:thách\s*đấu|khiêu\s*chiến|giao\s*đấu|tham\s*gia\s*(?:trận|đấu)|bước\s*(?:ra|vào)\s*sân|vào\s*trận|đấu\s+với|đánh\s+với|sẽ\s+đấu|muốn\s+đấu)|(?:đối\s*thủ|trận\s*đấu)\s+của\s+(?:tôi|mình|cậu)|(?:你|玩家|主角).{0,28}(?:接受挑战|迎战|应战|进入战斗|开始战斗|参加对战|发起挑战|进行对战)|(?:向你|向玩家|向主角).{0,18}(?:发起挑战|挑战|发动攻击))/iu

const PLAYER_SENDS_MON_RE = /(?:\b(?:tôi|mình|ta|main|người\s*chơi|nhân\s*vật\s*chính|(?<!của\s)cậu)\b.{0,65}(?:tung\s+ra|gọi\s+ra|cử\s+ra|chọn\s+.+?\s+ra\s+sân|ra\s+lệnh\s+cho)|(?:你|玩家|主角).{0,65}(?:派出|放出|让.{0,18}出战|命令.{0,18}攻击))/iu

const THIRD_PARTY_ACTOR = '(?:bạn(?:\\s+của\\s+(?:tôi|mình|cậu))?|người\\s*bạn|bạn\\s*đồng\\s*hành|đồng\\s*hành|nhỏ\\s*đó|cô\\s*ấy|cậu\\s*ấy|anh\\s*ấy|chị\\s*ấy|hắn|nó|friend|companion)'
const THIRD_PARTY_GYM_RE = new RegExp(`${THIRD_PARTY_ACTOR}.{0,70}(?:thử\\s*thách|thách\\s*đấu|khiêu\\s*chiến|challenge|đấu\\s+với).{0,55}(?:gym|chủ\\s*gym|gym\\s*leader|nhà\\s*thi\\s*đấu)`, 'iu')
const GYM_THIRD_PARTY_RE = new RegExp(`(?:gym|chủ\\s*gym|gym\\s*leader|nhà\\s*thi\\s*đấu).{0,75}${THIRD_PARTY_ACTOR}.{0,55}(?:thử\\s*thách|thách\\s*đấu|khiêu\\s*chiến|challenge|đấu)`, 'iu')
const SPECTATOR_RE = /(?:đứng\s*xem|ngồi\s*xem|xem\s+(?:bạn|nhỏ\s*đó|cô\s*ấy|cậu\s*ấy|anh\s*ấy|chị\s*ấy|trận)|quan\s*sát|theo\s*dõi\s*trận|cổ\s*vũ|ở\s*khán\s*đài|watch(?:ing)?|spectat(?:e|ing)|旁观|观战|看着.{0,20}(?:对战|战斗)|站在一旁|在观众席)/iu

const PLAYER_SPECTATES_THIRD_PARTY_RE = /(?:\b(?:tôi|mình|ta|main|người\s*chơi|nhân\s*vật\s*chính|cậu)\b.{0,40}(?:xem|quan\s*sát|theo\s*dõi|cổ\s*vũ).{0,45}(?:bạn|người\s*bạn|nhỏ\s*đó|cô\s*ấy|cậu\s*ấy|anh\s*ấy|chị\s*ấy).{0,45}(?:thử\s*thách|thách\s*đấu|khiêu\s*chiến|đấu|challenge)|(?:你|玩家|主角).{0,35}(?:旁观|观战|看着|观察).{0,55}(?:朋友|同伴|他|她|他们|她们|训练家).{0,45}(?:挑战|对战|战斗))/iu

function ownMonIsActive(text, ownNames = []) {
  const lower = String(text ?? '').toLowerCase()
  if (!lower || !ownNames?.length) return false
  const activeCue = /(xuất\s*trận|ra\s*sân|tung\s+ra|gọi\s+ra|cử\s+ra|vào\s*sân|sent\s+out|entered\s+the\s+field|ra\s*lệnh|出战|派出|放出|进入战场|命令.{0,16}攻击)/iu
  for (const rawName of ownNames) {
    const name = String(rawName ?? '').trim().toLowerCase()
    if (!name) continue
    let at = lower.indexOf(name)
    while (at >= 0) {
      const window = lower.slice(Math.max(0, at - 70), Math.min(lower.length, at + name.length + 90))
      if (activeCue.test(window)) return true
      at = lower.indexOf(name, at + name.length)
    }
  }
  return false
}

/** 只有明确是 NPC 或同伴的对战且没有玩家参战证据时才返回 false。含糊时保留 true 以兼容旧遭遇，交给其他检查确认对手和开战信号。 */
export function battleBelongsToPlayer({ storyText = '', userText = '', ownNames = [] } = {}) {
  const combined = `${String(userText ?? '')}\n${String(storyText ?? '')}`
  if (/(?:我|你|玩家|主角).{0,12}(?:旁观|观战|围观|看着同伴|看着朋友)|(?:朋友|同伴|两名训练家).{0,20}(?:互相对战|彼此对战)|(?:I|you) (?:watch|spectate).{0,30}(?:battle|fight)/iu.test(combined)) return false
  const ownActive = ownMonIsActive(combined, ownNames)
  if (ownActive) return true
  // 中文叙述中即使没写对手名字或道馆，旁观朋友对战也不算玩家参战。
  if (/(?:你|玩家|主角).{0,18}(?:站在一旁|站在旁边|站在一边|旁观|观战|看着|围观).{0,38}(?:朋友|同伴|别人的|朋友进行|别人进行).{0,24}(?:对战|战斗|打架|交战)/u.test(combined)) return false
  // “我去道馆看朋友挑战”虽同时出现“我”和“挑战”，仍要避免误判玩家参战。
  if (PLAYER_SPECTATES_THIRD_PARTY_RE.test(combined)) return false
  if (PLAYER_BATTLE_RE.test(combined) || PLAYER_SENDS_MON_RE.test(combined)) return true

  const thirdPartyGym = THIRD_PARTY_GYM_RE.test(combined) || GYM_THIRD_PARTY_RE.test(combined)
  const chineseThirdPartyBattle = /(?:朋友|同伴|他|她|他们|她们|那名训练家|另一名训练家).{0,55}(?:挑战|对战|战斗|迎战).{0,55}(?:道馆|馆主|训练家|对手)/u.test(combined)
  const spectator = SPECTATOR_RE.test(combined)
  if (thirdPartyGym || chineseThirdPartyBattle) return false
  if (spectator && /(?:gym|trận\s*đấu|battle|thách\s*đấu|khiêu\s*chiến|对战|战斗|挑战|道馆)/iu.test(combined)) return false
  return true
}
