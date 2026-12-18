import test from 'node:test'
import assert from 'node:assert/strict'
import { patchMoveList, verifiedMoveEvidence } from '../src/utils/pokemonMoveChanges.js'
import { previewFreePokemonEdit, applyFreePokemonEdit } from '../src/utils/pokemonFreeEdit.js'
import { buildMonSmart, POKEMON_SPECIES, repairOwnedMonMoves, maxLevelForPokemon } from '../src/data/pokemonSpecies.js'
import { parseSemanticStateResponse, semanticEventsToParsed, semanticLedger } from '../src/services/semanticStateEngine.js'
import { auditTargets, narrativeDomains } from '../src/services/gameplayEngine.js'

const tackle = { id:'tackle', name:'Tackle', power:40, category:'Physical', type:'normal', pp:35, currentPp:7 }
const entry = id => POKEMON_SPECIES.find(mon => mon.species === id)
const mon = { ...buildMonSmart(entry('charmander'), 5), uid:'charmander-1', moves:[tackle] }
const learn = { operation:'learn', move:'喷射火焰', evidence:'小火龙偶然间掌握了喷射火焰。' }

test('剧情明确掌握的招式可以在低等级写入正式招式表，并进入专项审核账本', () => {
  assert.equal(verifiedMoveEvidence(learn, learn.evidence, ['小火龙']), true)
  assert.ok(narrativeDomains(learn.evidence).includes('pokemon'))
  assert.deepEqual(auditTargets({storyText:learn.evidence,result:{parsed:{pokemons:[{}]}},covered:true}).map(group=>group.id), ['pokemon'])
  const parsed = parseSemanticStateResponse(JSON.stringify([{ kind:'pokemon_move_change', target:mon.uid, ...learn, details:{ move:learn.move } }]))
  const manifest = semanticEventsToParsed(parsed.events).parsed
  assert.equal(semanticLedger(manifest,{id:'pokemon'}).pokemonMoves.length,1)
  const next = patchMoveList(mon,manifest.pokemonMoves[0])
  assert.equal(next.moves[1].id,'flamethrower')
  assert.equal(next.moves[1].currentPp,15)
  assert.equal(next.moves[0].currentPp,7)
  assert.equal(patchMoveList(next,learn),null)
})

test('计划、旁观和未经正文授权的招式操作被拒绝', () => {
  for (const text of ['如果小火龙学会喷射火焰，就出发。','小火龙还没学会喷射火焰。','小火龙看见喷火龙学会了喷射火焰。','小火龙打出喷射火焰。']) {
    assert.equal(verifiedMoveEvidence({...learn,evidence:text}, text, ['小火龙']), false)
  }
  assert.equal(verifiedMoveEvidence(learn, '它什么也没学会。', ['小火龙']),false)
})

test('替换、遗忘和存档修复保留明确选定的招式与 PP', () => {
  const changed = patchMoveList(mon,{...learn,operation:'replace',forgetMove:'Tackle'})
  assert.deepEqual(changed.moves.map(move=>move.id),['flamethrower'])
  assert.deepEqual(changed.declinedMoves,['tackle'])
  const blank = patchMoveList(changed,{operation:'forget',forgetMove:'喷射火焰'})
  const loaded = JSON.parse(JSON.stringify(blank))
  assert.deepEqual(repairOwnedMonMoves(loaded,{allMoves:{tackle}}).moves,[])
})

test('自创招式以战斗可读的数据保存，官方招式采用目录数值', () => {
  const move = {custom:true,name:'星火鸣',type:'fire',category:'Special',power:80,pp:9,effect:{status:'brn',chance:35}}
  const next=patchMoveList(mon,{operation:'learn',move})
  assert.deepEqual(next.moves[1].secondary,{chance:35,status:'brn'})
  assert.equal(next.moves[1].currentPp,9)
  assert.throws(()=>patchMoveList(mon,{operation:'learn',move:{...move,category:'Status',effect:{}}}),/效果/)
  assert.equal(patchMoveList(mon,{operation:'learn',move:{...move,name:'喷射火焰'}}).moves[1].power,90)
})

test('自由编辑可降级、换物种及调整 IV/EV，并按 UID 安全撤销', () => {
  for (const [field,value] of [['species','bulbasaur'],['level',2],['level',130],['ability','自定义特性'],
    ['ivs',{stat:'atk',number:0}],['evs',{stat:'spe',number:252}],['moves',learn]]) {
    const patch = previewFreePokemonEdit(mon,{field,value},{findSpecies:entry})
    const next = applyFreePokemonEdit(mon,patch)
    assert.equal(next.uid,mon.uid)
    assert.deepEqual(applyFreePokemonEdit(next,patch,true),mon)
    assert.equal(applyFreePokemonEdit({...mon,uid:'other'},patch).uid,'other')
    if (field === 'level') {
      assert.equal(next.level,value)
      assert.ok(maxLevelForPokemon(next)>=value)
      assert.throws(()=>applyFreePokemonEdit({...next,level:3},patch,true),/已变更/)
    }
  }
})