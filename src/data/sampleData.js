// 示例角色卡沿用 SillyTavern 字段。
// (name / description / personality / scenario / first_mes / mes_example).
export const SAMPLE_CHARACTER = {
  name: 'Elira',
  description:
    '来自北方山区的年轻宝可梦训练家。她随身带着一本笔记，专门记录遇到的奇特生物。',
  personality: '好奇、直率，偶尔有点冲动，对伙伴十分忠诚。',
  scenario:
    '在通往宝可梦联盟的路上，玩家在一处休息站遇见了 Elira。她正想找一位新的旅伴。',
  first_mes:
    'Elira 从笔记本上抬起头，看见你时眼睛一亮。“咦，没见过你呀！你也要去联盟吗？要不……先来对战一场？” [[BATTLE]]',
  mes_example: '',
  // 示例世界书条目。近期文本出现 League 或 Pokémon League 时，将说明加入系统提示。
  lorebook: [
    {
      name: 'Pokémon League',
      keys: ['League', 'Pokémon League'],
      content:
        '本地区的宝可梦联盟大会每四年在奥蕾莉亚市举办一次，集齐八枚徽章的训练家才能报名。',
    },
  ],
}

export const STARTERS = [
  {
    name: 'Charmander',
    species: 'charmander',
    types: ['fire'],
    moves: [
      { name: 'Ember', type: 'fire', power: 12 },
      { name: 'Scratch', type: 'normal', power: 8 },
      { name: 'Growl', type: 'normal', power: 0 },
      { name: 'Smokescreen', type: 'poison', power: 0 },
    ],
  },
  {
    name: 'Bulbasaur',
    species: 'bulbasaur',
    types: ['grass', 'poison'],
    moves: [
      { name: 'Vine Whip', type: 'grass', power: 12 },
      { name: 'Tackle', type: 'normal', power: 8 },
      { name: 'Growl', type: 'normal', power: 0 },
      { name: 'Poison Powder', type: 'poison', power: 0 },
    ],
  },
  {
    name: 'Squirtle',
    species: 'squirtle',
    types: ['water'],
    moves: [
      { name: 'Water Gun', type: 'water', power: 12 },
      { name: 'Tackle', type: 'normal', power: 8 },
      { name: 'Tail Whip', type: 'normal', power: 0 },
      { name: 'Withdraw', type: 'water', power: 0 },
    ],
  },
  {
    name: 'Pikachu',
    species: 'pikachu',
    types: ['electric'],
    moves: [
      { name: 'Thunder Shock', type: 'electric', power: 12 },
      { name: 'Quick Attack', type: 'normal', power: 8 },
      { name: 'Growl', type: 'normal', power: 0 },
      { name: 'Tail Whip', type: 'normal', power: 0 },
    ],
  },
]

function starterToMon(starter) {
  const maxHp = 40
  return { ...starter, level: 5, maxHp, hp: maxHp }
}
export { starterToMon }
export const SAMPLE_PLAYER_MON = {
  name: 'Charmander',
  species: 'charmander',
  level: 12,
  types: ['fire'],
  maxHp: 42,
  hp: 42,
  moves: [
    { name: 'Ember', type: 'fire', power: 12 },
    { name: 'Scratch', type: 'normal', power: 8 },
    { name: 'Growl', type: 'normal', power: 0 },
    { name: 'Smokescreen', type: 'poison', power: 0 },
  ],
}

export const SAMPLE_ENEMY_MON = {
  name: 'Bulbasaur',
  species: 'bulbasaur',
  level: 11,
  types: ['grass', 'poison'],
  maxHp: 44,
  hp: 44,
  moves: [
    { name: 'Vine Whip', type: 'grass', power: 10 },
    { name: 'Tackle', type: 'normal', power: 8 },
  ],
}
