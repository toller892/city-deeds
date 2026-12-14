const atlasBase = typeof module !== 'undefined' && module.exports ? require('../world.js') : globalThis.CityWorld;
const places = [
  {
    name: '槟城',
    title: '乔治市骑楼',
    latin: 'GEORGE TOWN',
    light: 0,
    mark: '电车穿过五脚基，骑楼里飘来白咖啡的香气。',
    hue: '#b5482b',
  },
  {
    name: '兰卡威',
    title: '鹰湾染坊',
    latin: 'LANGKAWI',
    light: 0.06,
    mark: '缆车越过鹰湾，码头晾着刚染好的峇迪披巾。',
    hue: '#087776',
  },
  {
    name: '吉隆坡',
    title: '双塔锦街',
    latin: 'KUALA LUMPUR',
    light: 0.57,
    mark: '双塔亮起，穿梭的高架列车把客人送进织坊。',
    hue: '#315b92',
  },
  {
    name: '马六甲',
    title: '马六甲河畔',
    latin: 'MELAKA',
    light: 0.05,
    mark: '沿河过桥到红屋，在骑楼里收集娘惹糕。',
    hue: '#ad3925',
  },
  {
    name: '怡保',
    title: '石山锡埠',
    latin: 'IPOH',
    light: 0,
    mark: '矿架的绞盘转动，锡锭装上车站的绿皮列车。',
    hue: '#815532',
  },
  {
    name: '金马仑',
    title: '高原茶岭',
    latin: 'CAMERON HIGHLANDS',
    light: 0.11,
    mark: '花圃沿着茶垄铺开，风车下有人在磨胡椒。',
    hue: '#467336',
  },
  {
    name: '沙巴',
    title: '水上甘榜',
    latin: 'SABAH',
    light: 0.22,
    mark: '彩帆停靠高脚屋，船家来取新编的藤篮和渔篓。',
    hue: '#187487',
  },
  {
    name: '吉兰丹',
    title: '月鸢夜市',
    latin: 'KELANTAN',
    light: 0.84,
    mark: '摩天轮亮起，月形风筝下的沙嗲摊开张了。',
    hue: '#933352',
  },
];
// The local atlas has its own board. Keep the classic game and 22-stop demo independent.
// Each pair names the final slot, sign, purchase cost, base rent and a line of local colour.
const additions = [
  [
    [7, '槟榔茶座', 155, 42, '五脚基下烤面包，配一杯浓咖啡。'],
    [9, '豆蔻饼家', 158, 43, '装好豆蔻饼和咖啡豆，赶早班船。'],
  ],
  [
    [5, '海风蜡染馆', 168, 47, '把海浪和鹰羽的花纹印上长布。'],
    [8, '群岛披巾行', 188, 53, '码头的风吹起一排靛蓝披巾。'],
  ],
  [
    [4, '双塔织金社', 200, 57, '细金线穿过靛蓝绸面，织出星芒。'],
    [8, '锦绣礼盒行', 212, 61, '给节庆礼盒系上宋吉锦带。'],
  ],
  [
    [2, '斑斓糕铺', 222, 65, '石臼捣出斑斓汁，蒸笼里的米糕染上新绿。'],
    [7, '鸡蛋糕屋', 232, 67, '炭火夹炉里烘出一篮贝壳形蛋糕。'],
  ],
  [
    [3, '锡雕艺坊', 248, 73, '老车站旁，师傅在锡盘上敲出山影。'],
    [8, '南洋锡壶庄', 258, 77, '锡壶装箱，搭下一班火车出埠。'],
  ],
  [
    [2, '茶岭香铺', 262, 79, '在高地热茶中加入刚碾开的胡椒。'],
    [7, '山谷研磨坊', 273, 83, '小磨坊把干胡椒装入随身香料罐。'],
  ],
  [
    [4, '彩帆藤市', 288, 89, '彩帆下，新编的藤箱还带着海风。'],
    [8, '浮村渔篓行', 298, 93, '船家在桩桥边交换渔篓和藤编用具。'],
  ],
  [
    [3, '竹筒饭摊', 308, 97, '炭火慢烤的竹筒饭，带着椰香。'],
    [8, '蓝花饭铺', 325, 104, '蝶豆花染蓝米饭，拌上香草和椰丝。'],
  ],
];
const stopsPerDistrict = 10;
const districtOf = (i) => Math.floor(i / stopsPerDistrict);
const styleSlots = [
  [-14.22, -10.16, -6.1, 6.1, 10.16, 14.22],
  [-15.16, -11.78, -8.4, -5.02, 6.04, 10.22, 14.4],
  [-14.5, -10.39, -6.28, 6.28, 10.39, 14.5],
  [],
  [-14.45, -10.37, -6.29, 5.1, 8.48, 11.86, 15.24],
  [-15, -11.49, -7.98, -4.47, 2.3, 6.49, 10.68],
  [-14.48, -10.27, -6.06, 6.06, 10.27, 14.48],
  [-15.02, -11.44, -7.86, -4.28, 4.28, 7.86, 11.44, 15.02],
];
const riverFacades = ['east3', 'east2', 'east1', 'east0', 'west0', 'west1', 'west2'];
const addresses = new Map();
const atlasTiles = places.flatMap((place, district) => {
  const route = atlasBase.tiles.filter((t) => t.district === district).map((t) => ({ ...t }));
  const good = atlasBase.districtInfo[district].good;
  for (const [index, name, price, rent, description] of additions[district]) {
    route.splice(index, 0, { type: 'property', name, price, rent, group: district, district, description, good });
  }
  let position = 0;
  route.forEach((t, j) => {
    if (t.type !== 'property') return;
    const index = district * stopsPerDistrict + j;
    const facade = district === 3 ? riverFacades[position] : 'site' + index;
    t.facade = facade;
    addresses.set(index, { district, facade, position: position++ });
  });
  return route;
});
const atlasWorld = {
  ...atlasBase,
  tiles: atlasTiles,
  market: typeof module !== 'undefined' && module.exports ? require('./trading.js') : globalThis.AtlasTrading,
  subtitle: '南洋八景',
  intro: '从海峡渡口出发，沿八处街区买铺、收租、交货。第十六轮比净资产。',
  districts: places.map((p) => p.title),
  districtInfo: atlasBase.districtInfo.map((info, d) => ({
    ...info,
    name: places[d].title,
    region: places[d].name,
    note: places[d].mark,
  })),
  rules: [
    ...atlasBase.rules.map((line, i) =>
      i === 0
        ? line.replace('64 格', '80 格').replace('每区 8 格', '每区 10 格')
        : i === 3
          ? line.replace('（16）', '（20）').replace('（32）', '（40）').replace('（48）', '（60）')
          : line,
    ),
    '普通回合结算后，每手可选择留钱、买铺、扩建或出售一间自有店铺。主动出售按总投入的八折向下取整，可同手买新铺或扩建另一间。卖掉的店恢复原价和初始租金。',
  ],
};
if (typeof module !== 'undefined' && module.exports) {
  const game = require('../engine.js').forWorld(atlasWorld);
  module.exports = {
    world: atlasWorld,
    game,
    places,
    addresses,
    styleSlots,
    makeRoute,
    stopsPerDistrict,
    districtOf,
    additions,
  };
} else {
  globalThis.CityWorld = atlasWorld;
  globalThis.CityGame = globalThis.CityGame.forWorld(atlasWorld);
}
function makeRoute(river) {
  const riverIndexes = [1, 3, 5, 7, 10, 13, 15, 17, 19, 21];
  return atlasTiles.map(({ district: d }, i) => {
    const j = i % stopsPerDistrict;
    if (d === 3) return river[riverIndexes[j]];
    const x = (j - 4.5) * 2.94;
    const z =
      [5.34, 5.12, 5.34, 0, 5.42, 5.34, 5.47, 5.32][d] + Math.cos(j * 0.74 + d * 0.59) * (d === 6 ? 0.25 : 0.49);
    return [x, z];
  });
}
