Trainer Arena 背景音乐
======================

请将有权使用的曲目放入源码的 public/music/ 目录。
文件名请按下表填写，保留小写字母、连字符和空格。每个候选曲目先试
.mp3，再试同名 .ogg。两种格式都没有时继续查找下一首，全部缺失时静音。
无需提供全部文件。更换音乐后请刷新页面，正式发布前请重新构建。

开场与主菜单
------------
intro.mp3                      片头短曲
title and adventure.mp3        首选标题曲
title.mp3                      备用标题曲
exploration.mp3                通用探索曲，也是最后的备用标题曲

片头短曲只播放一次，主菜单逐渐出现。标题曲按上面的优先级选用。
浏览器限制自动播放时，先点击页面并检查游戏内的静音与音量设置。

地点与事件
----------
pokecenter.mp3
pokemon center.mp3
shop.mp3
rest.mp3
night.mp3
low hp.mp3
victory.mp3
defeat.mp3

打开宝可梦中心时依次查找 pokecenter、pokemon center、rest、area-town。
找不到 low hp 时沿用对战曲。

对战
----
battle.mp3
battle-wild.mp3
battle-trainer.mp3
battle-trainer-hard.mp3
battle-gym.mp3
battle-boss.mp3
battle-legendary.mp3
battle-legendary-high.mp3
battle-champion.mp3
battle-champion-cynthia.mp3

探索
----
先按场景类型查找，再尝试所在地区的曲目，最后使用 exploration。

area-town.mp3
area-city.mp3
area-forest.mp3
area-sea.mp3
area-cave.mp3
area-ice.mp3
area-volcano.mp3
area-tower.mp3
area-victory-road.mp3
area-endgame.mp3

region-kanto.mp3
region-johto.mp3
region-hoenn.mp3
region-sinnoh.mp3
region-unova.mp3
region-kalos.mp3
region-alola.mp3
region-galar.mp3
region-paldea.mp3

快速配置
--------
可先准备 exploration.mp3、battle.mp3、title.mp3 和 pokecenter.mp3。
如需片头曲，请确保构建前已放入 public/music/intro.mp3。
选曲规则见 src/data/musicTracks.js，加载与切换见 src/utils/musicManager.js。
