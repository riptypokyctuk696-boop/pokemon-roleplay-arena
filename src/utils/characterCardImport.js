// 读取 SillyTavern 或 TavernAI V1/V2 的 JSON 和 PNG 角色卡。支持 V1 的平铺属性和 V2 的 spec、data 封装结构。PNG 卡从关键字为 chara 的 tEXt 块读取 Base64 编码的 JSON，无需外部库。目前只支持未压缩的 tEXt，遇到压缩格式会给出明确提示。

function normalizeLorebook(raw) {
  const data = raw?.data && typeof raw.data === 'object' ? raw.data : raw
  const book = data.character_book ?? data.world_info ?? null
  const rawEntries = book?.entries
  if (!rawEntries) return []

  // 不同导出版本的 character_book.entries 可能是数组或以 ID 为键的对象。
  const list = Array.isArray(rawEntries) ? rawEntries : Object.values(rawEntries)

  return list
    .map((e) => ({
      name: e.name ?? e.comment ?? '',
      keys: e.keys ?? e.key ?? [],
      content: e.content ?? e.value ?? '',
      enabled: e.enabled !== false && e.disable !== true,
    }))
    .filter((e) => e.enabled && e.content)
    .map(({ name, keys, content }) => ({
      name: String(name).trim(),
      keys: (Array.isArray(keys) ? keys : String(keys).split(',')).map((k) => String(k).trim()).filter(Boolean),
      content: String(content).trim(),
    }))
}

function normalizeCardData(raw) {
  const data = raw?.data && typeof raw.data === 'object' ? raw.data : raw
  return {
    name: data.name ?? '',
    description: data.description ?? '',
    personality: data.personality ?? '',
    scenario: data.scenario ?? '',
    first_mes: data.first_mes ?? data.first_message ?? '',
    mes_example: data.mes_example ?? '',
    lorebook: normalizeLorebook(raw),
  }
}

async function parseJsonFile(file) {
  const text = await file.text()
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('JSON 文件无效，解析失败。')
  }
  return normalizeCardData(raw)
}

// 读取 PNG 各数据块并返回由 {type, data} 组成的数组，data 为 Uint8Array。
function readPngChunks(buffer) {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== signature[i]) {
      throw new Error('文件不是有效的 PNG 图片。')
    }
  }
  const chunks = []
  let offset = 8
  while (offset < bytes.length) {
    const length = view.getUint32(offset)
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8))
    const dataStart = offset + 8
    const data = bytes.slice(dataStart, dataStart + length)
    chunks.push({ type, data })
    offset = dataStart + length + 4 // 加 4 跳过 CRC
    if (type === 'IEND') break
  }
  return chunks
}

// tEXt 数据块使用 Latin-1，格式为“关键字、空字节、文本”。V2 卡的关键字是 chara，值为 Base64 编码的 JSON。大型设定集可能超过 String.fromCharCode(...bytes) 的参数上限，故用 TextDecoder 按单字节解码。
const latin1 = new TextDecoder('latin1')
function decodeTextChunk(data) {
  let nullIndex = data.indexOf(0)
  if (nullIndex === -1) nullIndex = data.length
  const keyword = latin1.decode(data.slice(0, nullIndex))
  const value = latin1.decode(data.slice(nullIndex + 1))
  return { keyword, value }
}

async function parsePngFile(file) {
  const buffer = await file.arrayBuffer()
  const chunks = readPngChunks(buffer)

  const textChunk = chunks.find((c) => {
    if (c.type !== 'tEXt') return false
    const { keyword } = decodeTextChunk(c.data)
    return keyword.toLowerCase() === 'chara'
  })

  if (!textChunk) {
    const hasCompressed = chunks.some((c) => c.type === 'zTXt' || c.type === 'iTXt')
    if (hasCompressed) {
      throw new Error(
        '图片内嵌了压缩数据（zTXt 或 iTXt），当前版本暂不支持解压。请尝试将角色卡导出为 .json 文件。',
      )
    }
    throw new Error('这张 PNG 图片中没有找到角色卡数据（chara）。')
  }

  const { value } = decodeTextChunk(textChunk.data)
  // atob() 返回每个字符代表一个字节的二进制字符串。角色卡采用 UTF-8 编码，必须先转回字节数组再解码，否则中文、日文、带音标的字母和表情都会乱码。
  let json
  try {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    json = new TextDecoder('utf-8').decode(bytes)
  } catch {
    throw new Error('无法解码 chara 数据块中的 Base64 内容。')
  }
  let raw
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('解码后的数据不是有效的 JSON。')
  }
  return normalizeCardData(raw)
}

/** 读取文件输入控件中的角色卡，返回标准对象 { name, description, personality, scenario, first_mes, mes_example }。 */
export async function importCharacterCard(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'json') return parseJsonFile(file)
  if (ext === 'png') return parsePngFile(file)
  throw new Error('仅支持 .json 或 .png 文件。')
}
