Trainer Arena 地区地图
======================

将地图放到源码中的 public/maps/。文件名使用地区的英文标识，全部小写。

关都    kanto.png        城都    johto.png       丰缘    hoenn.png
神奥    sinnoh.png       合众    unova.png       卡洛斯  kalos.png
阿罗拉  alola.png        伽勒尔  galar.png       帕底亚  paldea.png

同一地区按 .png、.jpg、.webp 的顺序查找。例如没有 kanto.png 时，
程序会继续尝试 kanto.jpg 和 kanto.webp。可只提供部分地区的地图。
若图片不可用，仍可查看地点列表。

打开地区地图后可以缩放和重置视图。当前位置有坐标时，图上会显示
定位标记。换图时请留意长宽比与参照物位置，必要时对照
src/data/mapPins.js 校准坐标。早期版本只能查看路线，现已支持定位。

开发时更换图片后刷新页面。部署静态站点时请重新构建并发布 dist/。
公开发布前请确认有权使用这些素材，建议采用自绘或已获授权的地图。
