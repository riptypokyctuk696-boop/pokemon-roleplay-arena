const CATEGORY_LABELS = {
  zh: {
    food: '食品与饮料', pokefood: '宝可梦食品', daily: '日用品', clothes: '服装与配饰',
    outdoor: '户外用品', climbing: '登山用品', grocery: '食品与杂货', ball: '精灵球',
    heal: '宝可梦恢复', status: '异常状态治疗', human: '人用物品', misc: '便利道具',
    held: '宝可梦携带物', accessory: '宝可梦饰品', gimmick: '对战装置', special: '特殊物品', treasure: '贵重物品',
  },
  en: {
    food: 'Food & drinks', pokefood: 'Pokémon food', daily: 'Daily supplies', clothes: 'Clothing & accessories',
    outdoor: 'Outdoor gear', climbing: 'Climbing gear', grocery: 'Food & groceries', ball: 'Poké Balls',
    heal: 'Pokémon healing', status: 'Status cures', human: 'Human supplies', misc: 'Utility',
    held: 'Pokémon held items', accessory: 'Pokémon accessories', gimmick: 'Battle devices', special: 'Special', treasure: 'Valuables',
  },
}

// 以下原文仅用于识别旧存档的商品字段。
const ZH_BASE = {
  'Áo khoác gió': '防风外套', 'Áo thun trainer': '训练家T恤', 'Quần trekking': '徒步长裤', 'Áo mưa trùm': '雨披',
  'Mũ lưỡi trai': '鸭舌帽', 'Găng tay': '手套', 'Khăn choàng': '围巾', 'Giày đi bộ': '徒步鞋', 'Tất dày': '厚袜', 'Áo len': '毛衣',
  'Lều': '帐篷', 'Túi ngủ': '睡袋', 'Bếp dã ngoại': '露营炉', 'Đèn pin': '手电筒', 'Balo': '背包', 'Bình nước': '水壶',
  'Dao đa năng': '多功能刀', 'Tấm trải cách nhiệt': '隔热垫', 'Bộ nồi dã ngoại': '露营锅具', 'Võng du lịch': '旅行吊床',
  'Dây leo núi': '登山绳', 'Móc khoá carabiner': '登山扣', 'Đai bảo hộ': '安全带', 'Mũ bảo hộ': '安全头盔',
  'Giày bám đá': '攀岩鞋', 'Phấn bám tay': '防滑粉', 'Rìu băng': '冰镐', 'Đinh giày băng': '冰爪',
  'Gạo': '大米', 'Mì gói': '方便面', 'Đồ hộp': '罐头', 'Bánh mì': '面包', 'Trứng': '鸡蛋', 'Berry tươi': '新鲜树果',
  'Trà gói': '袋装茶', 'Sữa Miltank': '大奶罐鲜奶', 'Muối - gia vị': '盐与调味料', 'Thức ăn Pokémon': '宝可梦食品',
  'Snack Pokémon': '宝可梦零食', 'Xà phòng': '肥皂', 'Khăn tắm': '毛巾', 'Bàn chải - kem đánh răng': '牙刷牙膏旅行装',
  'Pin tiểu': '电池', 'Hộp diêm - bật lửa': '火柴与打火机', 'Kim chỉ': '针线包', 'Túi sơ cứu (người)': '人用急救包', 'Ô gấp': '折叠伞',
}

const ZH_DESC = {
  'Chắn gió đi đường dài.': '适合长途旅行，能够挡风。', 'Cotton thoáng, in hoạ tiết Pokémon.': '透气棉料，印有宝可梦图案。',
  'Vải bền, nhiều túi.': '耐磨面料，多口袋设计。', 'Trùm cả balo.': '可以连背包一起遮住。', 'Kiểu dáng trainer kinh điển.': '经典训练家款式。',
  'Ấm tay mùa lạnh.': '寒冷天气里保持双手温暖。', 'Vừa ấm vừa có dáng.': '保暖又好搭配。', 'Đế bám tốt, đi cả ngày không mỏi.': '抓地力好，适合全天步行。',
  'Bộ 2 đôi.': '两双装。', 'Đan tay, ấm thật sự.': '手工针织，保暖扎实。', 'Chống mưa, dựng nhanh.': '防雨，搭建迅速。',
  'Cuộn gọn sau balo.': '可卷起固定在背包后方。', 'Nấu bữa nóng giữa đường.': '旅途中也能做一顿热饭。', 'Pin bền, chống nước nhẹ.': '续航持久，具备基础防水。',
  'Khung trợ lực, đai hông.': '带支撑架与腰带。', 'Đi đường xa không thể thiếu.': '长途旅行必备用品。', 'Từ mở hộp tới cắt dây.': '开罐、割绳等多用途。',
  'Ngủ đất không thấm lưng.': '隔绝地面湿冷。', 'Lồng gọn vào nhau.': '可套叠收纳。', 'Mắc giữa hai thân cây.': '可系在两棵树之间。',
  'Chịu tải chuẩn kiểm định.': '承重达到检验标准。', 'Bán theo chiếc.': '按个出售。', 'Ôm hông, chia lực tốt.': '贴合腰部并均匀分散受力。',
  'Đá rơi không đùa được.': '为落石环境提供头部保护。', 'Mũi cứng, đế ma sát cao.': '鞋头坚固，鞋底摩擦力高。', 'Túi phấn kèm hộp.': '附粉袋与收纳盒。',
  'Cho vách băng và dốc tuyết.': '适用于冰壁与雪坡。', 'Gắn vào giày đi băng.': '安装在鞋底用于冰面行走。',
  'Một khẩu phần đã nấu từ gạo địa phương.': '当地大米，可煮成一份正餐。', 'Cứu đói kinh điển.': '经典应急充饥食品。', 'Để được lâu.': '便于长期保存。',
  'Ra lò buổi sáng.': '清晨新鲜出炉。', 'Một khẩu phần trứng trại địa phương.': '当地农场鸡蛋，可做成一份餐食。', 'Người ăn được, Pokémon càng thích.': '人可以吃，宝可梦更喜欢。',
  'Ấm bụng buổi tối.': '晚上喝一杯很暖胃。', 'Nguồn Johto chính hiệu.': '正宗城都来源。', 'Bếp dã ngoại cần đủ vị.': '露营做饭常用调味料。',
  'Khẩu phần cân bằng.': '营养均衡的宝可梦口粮。', 'Thưởng khi ngoan.': '适合作为乖巧表现的奖励。', 'Sạch bụi đường.': '洗去旅途灰尘。',
  'Khô nhanh.': '速干材质。', 'Bộ du lịch.': '旅行装。', 'Cho đèn và radio.': '可用于手电筒和收音机。', 'Lửa là sự sống.': '野外生火的基础用品。',
  'Vá đồ giữa đường.': '旅途中可用于缝补衣物。', 'Băng gạc, thuốc đỏ — giảm 18 thương tích một bộ phận.': '包含绷带与消毒用品，可降低一个部位18点伤势。',
  'Gọn trong balo.': '折叠后便于放进背包。',
}

const ZH_VARIANT = {
  Oran: '橙橙果', Sitrus: '文柚果', Pecha: '桃桃果', Cheri: '樱子果',
  'xanh rêu': '苔绿色', 'xám tro': '灰色', 'đỏ gạch': '砖红色', 'đen': '黑色', 'trắng': '白色', 'xanh biển': '海蓝色', 'vàng': '黄色',
  'be': '米色', 'xám': '灰色', 'xanh đen': '深蓝色', 'xanh': '蓝色', 'trong suốt': '透明', 'đỏ trắng': '红白色', 'xanh lam': '蓝色', 'kaki': '卡其色',
  'da': '皮革', 'len': '羊毛', 'chống nước': '防水', 'len đỏ': '红色羊毛', 'len xám': '灰色羊毛', 'lụa xanh': '蓝色丝绸', 'nâu': '棕色', 'xám xanh': '蓝灰色',
  'kẻ sọc': '条纹', 'kem': '奶油色', '2 người': '2人', '4 người': '4人', '3 mùa': '三季', 'mùa đông': '冬季', 'gas mini': '迷你燃气', 'củi gấp': '折叠柴炉',
  'cầm tay': '手持式', 'đội đầu': '头戴式', 'giữ nhiệt': '保温', 'gấp gọn': '折叠式', '8 món': '8件套', '12 món': '12件套', 'đơn': '单人', 'có màn': '带蚊帐',
  '30m': '30米', '50m': '50米', 'thường': '普通', 'khoá tự động': '自动锁', 'cam': '橙色', '10 mấu': '10齿', '12 mấu': '12齿',
  '1kg': '1公斤', '5kg': '5公斤', 'bò': '牛肉', 'gà': '鸡肉', 'chay': '素食', 'cá': '鱼肉', 'thịt hầm': '炖肉', 'đậu': '豆类', 'ổ thường': '普通', 'nguyên cám': '全麦',
  'vỉ 6': '6枚装', 'vỉ 10': '10枚装', 'hoa cúc': '菊花', 'tươi': '鲜奶', 'tiệt trùng': '灭菌', 'muối': '盐', 'tiêu': '胡椒', 'bột nêm': '调味粉',
  'túi thường': '普通袋', 'túi lớn': '大袋', 'cao cấp': '高级', 'giòn': '酥脆', 'mềm': '软质', 'bánh': '固体', 'nước': '液体', 'nhỏ': '小号', 'lớn': '大号',
  'AA vỉ 4': 'AA 4节装', 'AAA vỉ 4': 'AAA 4节装', 'diêm': '火柴', 'bật lửa': '打火机', 'chấm bi': '波点',
}

const ZH_BRAND = {
  'Silph Co.': '西尔佛公司',
  'Devon Corp.': '得文公司',
  'Macro Cosmos': '马洛科蒙集团',
  'Mossdeep Gear': '绿岭装备',
  'Snowbelle Textile': '映雪纺织',
  'Hulbury Marine': '水舟海事',
  'Cascarrafa Trading': '玻瓶商贸',
  'Jubilife Basics': '祝庆日用',
  'Old Cedar Workshop': '老杉木工坊',
  'Wela Works': '维拉工坊',
  'Azalea Craft': '桧皮手作',
  'Route 9 Surplus': '９号道路特卖',
}

const ZH_BRAND_BLURB = {
  'hàng hiệu Saffron, tiền nào của nấy': '金黄市名牌，品质与价格相称', 'đồ kỹ thuật Rustboro, bền nổi tiếng': '卡那兹技术产品，以耐用闻名',
  'tập đoàn Galar, mẫu mã bóng bẩy': '伽勒尔集团产品，外观精致', 'đồ biển đảo Hoenn': '丰缘海岛用品', 'vải ấm xứ tuyết Kalos': '卡洛斯雪乡保暖织物',
  'đồ đi biển Galar': '伽勒尔海滨用品', 'nhà buôn sa mạc Paldea': '帕底亚沙漠商行', 'bình dân, dùng được': '平价实用', 'xưởng gia đình, mộc mạc': '家庭工坊，朴实耐用',
  'đồ chịu nhiệt vùng núi lửa': '火山地区耐热用品', 'thủ công Johto': '城都手工制品', 'hàng thanh lý, hên xui': '清仓货，品质看运气',
}

// 商品目录、战利品和旧存档共用中文名称与说明。
const STATIC_ZH = {
  'pokeball': ['精灵球', '基础捕捉用精灵球。'],
  'greatball': ['超级球', '比精灵球拥有更高的捕获率。'],
  'ultraball': ['高级球', '捕获率较高，适合较强的宝可梦。'],
  'masterball': ['大师球', '必定能捕获野生宝可梦。极为珍贵，普通商店没有出售。'],
  'unknown-pokemon-ball': ['未鉴定的精灵球', '球内情况尚未查明，无法用来捕获宝可梦。请在剧情中检查或打开它。'],
  'potion': ['伤药', '为宝可梦回复 20 HP。'],
  'superpotion': ['好伤药', '为宝可梦回复 60 HP。'],
  'hyperpotion': ['厉害伤药', '为宝可梦回复 120 HP。'],
  'fullrestore': ['全复药', '完全回复 HP 并治愈主要异常状态。'],
  'revive': ['活力碎片', '让濒死宝可梦恢复一半 HP。'],
  'ether': ['PP单项小补剂', '为一个招式回复 10 点 PP。'],
  'maxether': ['PP单项全补剂', '为一个招式回复全部 PP。'],
  'elixir': ['PP多项小补剂', '为每个招式回复 10 点 PP。'],
  'maxelixir': ['PP多项全补剂', '为所有招式回复全部 PP。'],
  'hpup': ['HP增强剂', '提高宝可梦的 HP 基础点数。'],
  'protein': ['攻击增强剂', '提高宝可梦的攻击基础点数。'],
  'iron': ['防御增强剂', '提高宝可梦的防御基础点数。'],
  'calcium': ['特攻增强剂', '提高宝可梦的特攻基础点数。'],
  'zinc': ['特防增强剂', '提高宝可梦的特防基础点数。'],
  'carbos': ['速度增强剂', '提高宝可梦的速度基础点数。'],
  'ppup': ['PP提升剂', '提高一个招式的 PP 上限。'],
  'ppmax': ['PP极限提升剂', '将一个招式的 PP 上限提升到最高。'],
  'antidote': ['解毒药', '治愈中毒。'],
  'paralyzeheal': ['解麻药', '治愈麻痹。'],
  'awakening': ['解眠药', '唤醒睡眠中的宝可梦。'],
  'burnheal': ['灼伤药', '治愈灼伤。'],
  'iceheal': ['解冻药', '治愈冰冻。'],
  'fullheal': ['万灵药', '治愈主要异常状态。'],
  'bandage': ['绷带', '处理轻伤，使角色一个部位的伤势减少 10 点。'],
  'medkit': ['急救包', '处理中度创伤，使角色一个部位的伤势减少 30 点。'],
  'painkillers': ['止痛药', '受重伤时帮助忍耐疼痛。'],
  'escaperope': ['离洞绳', '快速离开洞窟。'],
  'repel': ['除虫喷雾', '一段时间内驱赶较弱的野生宝可梦。'],
  'freshwater': ['美味之水', '能为宝可梦回复 30 HP，也可供人饮用。'],
  'fire-stone': ['火之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'water-stone': ['水之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'thunder-stone': ['雷之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'leaf-stone': ['叶之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'moon-stone': ['月之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'sun-stone': ['日之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'shiny-stone': ['光之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'dusk-stone': ['暗之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'dawn-stone': ['觉醒之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'ice-stone': ['冰之石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'sweet-apple': ['甜甜苹果', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'tart-apple': ['酸酸苹果', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'cracked-pot': ['破裂的茶壶', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'chipped-pot': ['缺损的茶壶', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'auspicious-armor': ['庆祝之铠', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'malicious-armor': ['咒术之铠', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'galarica-cuff': ['伽勒豆蔻手环', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'galarica-wreath': ['伽勒豆蔻花圈', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'black-augurite': ['黑奇石', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'peat-block': ['泥炭块', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'linking-cord': ['联系绳', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'syrupy-apple': ['蜜汁苹果', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'unremarkable-teacup': ['凡作茶碗', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'masterpiece-teacup': ['杰作茶碗', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'metal-alloy': ['复合金属', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'scroll-of-darkness': ['恶之挂轴', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'scroll-of-waters': ['水之挂轴', '稀有的进化道具，只有剧情交代了合理来源时才能获得。'],
  'light-stone': ['光明石', '重要的剧情道具，普通商店没有出售。'],
  'white-stone': ['白石', '重要的剧情道具，普通商店没有出售。'],
  'dark-stone': ['黑暗石', '重要的剧情道具，普通商店没有出售。'],
  'azure-flute': ['天界之笛', '重要的剧情道具，普通商店没有出售。'],
  'reveal-glass': ['现形镜', '重要的剧情道具，普通商店没有出售。'],
  'rarecandy': ['神奇糖果', '让一只宝可梦立刻提升 1 级。所有商店均不出售。'],
  'ricemeal': ['热饭套餐', '供人食用的一顿正餐。角色饱食度 +35。'],
  'sandwich': ['三明治', '适合旅途中快速食用。角色饱食度 +20。'],
  'lemonade': ['柠檬水', '清爽解渴。角色饱食度 +8。'],
  'instantnoodle': ['方便面', '便宜轻便的应急食品。角色饱食度 +15。'],
  'driedration': ['野外口粮', '适合长途旅行，易于保存。角色饱食度 +30。'],
  'pokefood': ['宝可梦食品（袋装）', '宝可梦标准口粮。宝可梦饱食度 +30。'],
  'pokefood-premium': ['高级宝可梦食品', '营养更完整的宝可梦口粮。宝可梦饱食度 +45。'],
  'pokepuff': ['宝可梦泡芙', '给宝可梦的甜点。宝可梦饱食度 +10，亲密度 +1。'],
  'raincoat': ['雨衣', '应对旅途中的突然降雨。'],
  'flashlight': ['手电筒', '适合洞窟和夜路。'],
  'sleepingbag': ['睡袋', '户外露营时使用。'],
  'phonecard': ['电话卡', '可用于从宝可梦中心联系家里。'],
  'firstaidkit': ['人用急救包', '内有绷带和消毒用品，供人处理轻伤。不能用于宝可梦。'],
  'mapbook': ['地区地图（纸质）', '当地人用的折叠地图，手写标出了几条近路。'],
  'repelspray': ['驱虫喷雾', '露营时驱赶普通昆虫；对宝可梦无效。'],
  'loot-rough-ruby': ['红宝石原石', '尚未打磨的宝石，可以送去鉴定或转卖。'],
  'loot-sapphire': ['蓝宝石', '价值不菲的蓝色宝石，尚无鉴定证书。'],
  'loot-pearl': ['珍珠', '可用来制作首饰的天然珍珠。'],
  'loot-big-pearl': ['大珍珠', '个头罕见的大珍珠，价值很高。'],
  'loot-stardust': ['星星沙子', '闪闪发亮的红色细沙，深受收藏家喜爱。'],
  'loot-star-piece': ['星星碎片', '珍稀的红色结晶碎片，颇有收藏价值。'],
  'loot-nugget': ['金珠', '纯金制成，可以卖个好价钱。'],
  'loot-data-drive': ['加密存储器', '存储设备。需要在剧情中解密才能读取内容。'],
  'loot-circuit-board': ['西尔佛电路板', '仍能正常使用的电子元件。'],
  'loot-lab-notes': ['实验室笔记', '重要的研究资料，具体内容以剧情为准。'],
  'loot-travel-coat': ['旅行外套', '结实耐穿，适合长途旅行。'],
  'loot-leather-gloves': ['皮手套', '劳作时保护双手。'],
}

const SHOP_UI = {
  zh: {
    hide: '✕ 隐藏（暂不决定）', hideTitle: '暂时收起价目表，不做决定；剧情不会继续，可再次打开商店。', wallet: '你的钱包', items: '件商品', size: '规模', bargained: '已砍价',
    you: '你', shopkeeper: '店主', askPlaceholder: '询问商品 / 砍价 / 和店主聊天…', ask: '询问', gift: '🎁 店主赠送：',
    introducedPrefix: '✨ 店主刚刚介绍了', introducedSuffix: '件商品。', showAll: '正在筛选 — 显示全部', onlyRecommended: '只显示推荐商品',
    subtotal: '小计', total: '合计', insufficient: '（余额不足！）', buyContinue: '购买并继续故事', noBuyContinue: '不购买并继续',
    noBuyTitle: '确认不购买任何东西，并让故事继续描写你离开商店。', footer: '“隐藏”只收起商店，剧情暂停且可重新打开；“不购买并继续”会确认离店并继续剧情。',
    aiError: '调用 AI 失败', shop: '商店',
  },
  en: {
    hide: '✕ Hide (undecided)', hideTitle: 'Hide the price list without deciding; the story stays paused and the shop can be reopened.', wallet: 'Wallet', items: 'items', size: 'size', bargained: 'bargained',
    you: 'You', shopkeeper: 'Shopkeeper', askPlaceholder: 'Ask about stock / bargain / chat with the shopkeeper…', ask: 'Ask', gift: '🎁 Shopkeeper gift:',
    introducedPrefix: '✨ The shopkeeper just recommended', introducedSuffix: 'items.', showAll: 'Filtered — show all', onlyRecommended: 'Show recommended only',
    subtotal: 'Subtotal', total: 'Total', insufficient: '(not enough money!)', buyContinue: 'Buy & continue story', noBuyContinue: 'Leave without buying',
    noBuyTitle: 'Confirm buying nothing and continue the story as you leave the shop.', footer: '“Hide” only closes the shop temporarily; “Leave without buying” confirms the decision and continues the story.',
    aiError: 'AI call failed', shop: 'Shop',
  },
}

export const SHOP_CATEGORY_LABELS = CATEGORY_LABELS.zh

export function shopNumberLocale(language) {
  if (language === 'en') return 'en-US'
  return 'zh-CN'
}

export function shopUi(key, language, fallback = '') {
  return SHOP_UI[language]?.[key] ?? SHOP_UI.zh[key] ?? fallback
}

export function shopCategoryLabel(category, language, fallback = category) {
  return CATEGORY_LABELS[language]?.[category] ?? CATEGORY_LABELS.zh[category] ?? fallback ?? category
}

export function shopSizeLabel(value, language) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  if (language !== 'en') {
    if (/^(?:nhỏ|small|bé|小型|小)$/i.test(raw)) return '小型'
    if (/^(?:lớn|to|big|large|大型|大)$/i.test(raw)) return '大型'
    if (/^(?:vừa|medium|中型|中)$/i.test(raw)) return '中型'
  }
  if (language === 'en') {
    if (/^(?:nhỏ|small|bé|小型|小)$/i.test(raw)) return 'small'
    if (/^(?:lớn|to|big|large|大型|大)$/i.test(raw)) return 'large'
    if (/^(?:vừa|medium|中型|中)$/i.test(raw)) return 'medium'
  }
  return raw
}

export function localizeShopItem(item, language) {
  if (!item || item.custom || language === 'en') return { name: item?.name ?? '', desc: item?.desc ?? '' }
  if (item.generatedShopItem && item.shopBase) {
    const base = ZH_BASE[item.shopBase] ?? item.shopBase
    const tea = base === '袋装茶' && ({ xanh: '绿茶', 'đen': '红茶', '蓝色': '绿茶', '黑色': '红茶' })[item.shopVariant]
    const variant = tea || (item.shopVariant ? (ZH_VARIANT[item.shopVariant] ?? item.shopVariant) : '')
    const size = item.shopSize ?? ''
    const suffix = [variant, size].filter(Boolean).join('，')
    const name = `${ZH_BRAND[item.shopBrand] ?? item.shopBrand ?? ''} ${base}${suffix ? `（${suffix}）` : ''}`.trim()
    const desc = ZH_DESC[item.shopSourceDesc] ?? item.shopSourceDesc ?? item.desc ?? ''
    const brand = ZH_BRAND_BLURB[item.shopBrandBlurb] ?? item.shopBrandBlurb ?? ''
    return { name, desc: brand ? desc + brand + '。' : desc }
  }
  const hit = Object.hasOwn(STATIC_ZH, item.id) && STATIC_ZH[item.id]
  if (hit) return { name: hit[0], desc: hit[1] }
  return { name: item.name ?? '', desc: item.desc ?? '' }
}
