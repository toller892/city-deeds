(() => {
  'use strict';

  // Every tile carries `district` (0..7). Properties also carry `group`, equal to their district.
  // Docks (`dock: true`) are where ship orders are delivered: the start ferry and three mid-board wharves.
  function property(district, name, price, rent, good, description) {
    return { name, type: 'property', group: district, district, price, rent, good, description };
  }
  function special(district, type, name, description, extra) {
    return { name, type, district, ...extra, description };
  }

  const districtInfo = [
    { name: '骑楼咖啡街', malay: 'Lorong Kopitiam', region: '取材自怡保、乔治市老街', good: 'kopi',
      note: '一排连廊店屋挨着渡口，咖啡店清早焙豆，楼上住着铺主一家。' },
    { name: '峇迪染坊巷', malay: 'Lorong Batik', region: '取材自吉兰丹哥打峇鲁', good: 'batik',
      note: '巷子里晾满蜡染布，空气里有热蜡和染料的味道。' },
    { name: '宋吉锦织坊', malay: 'Kampung Tenun', region: '取材自登嘉楼', good: 'songket',
      note: '木织机咔嗒作响，金线纬纱在廊灯下反光。' },
    { name: '娘惹糕点街', malay: 'Jalan Nyonya', region: '取材自马六甲', good: 'kuih',
      note: '峇峇娘惹人家的糕点铺，九层糕和椰糖的甜香顺着河风飘出去。' },
    { name: '锡矿旧埠', malay: 'Pekan Timah', region: '取材自霹雳近打谷', good: 'tin',
      note: '旧时洗锡的琉琅棚改成了锡器工坊，炉火从午后烧到黄昏。' },
    { name: '胡椒货仓', malay: 'Gudang Lada', region: '取材自砂拉越古晋', good: 'pepper',
      note: '跨海运来的胡椒在高台仓里转栈，离地堆放防潮。' },
    { name: '甘榜高脚河岸', malay: 'Kampung Air', region: '取材自彭亨河岸村落', good: 'rattan',
      note: '高脚木屋架在潮水上，家家廊下编藤篮、修小艇。' },
    { name: '夜市食巷', malay: 'Pasar Malam', region: '取材自马来西亚各地夜市', good: 'food',
      note: '天一黑帆布棚下就亮灯，炭火、沙嗲和拉茶一直卖到最后一班渡船。' },
  ];

  const world = {
    title: '季风商路',
    subtitle: '海峡市集',
    intro: '雨季将尽，虚构的瓜拉湾修好了渡口和仓廊，今晚重新开市。环港八个商区、六十四处铺位与码头向各地商号开放，二至二十家商号带着周转金来争取落脚的机会。沿五脚基租铺，在夜市营建，顺路收齐船期货单上的货，赶在开船前送到任一码头。第十六轮结算时，净资产最高的商号赢得本季经营榜首。',
    timeline: [
      { year: '开埠元年', title: '第一处渡口', text: '南风船行把浮桥系在红树林边。来往小船在同一张木桌上称货、记账，瓜拉湾有了共同的交易地点。' },
      { year: '开埠第八年', title: '骑楼连成街', text: '商户为沿街铺面接出连廊。咖啡档、蜡染铺和香料栈能在同一条避雨走道营业，雨天也照常开市。' },
      { year: '开埠第二十年', title: '三座中途码头', text: '港湾越扩越大，埠务所在北岸织坊、锡埠和甘榜河岸各修一座码头，船期货单在四处码头都能交。' },
      { year: '去年雨季', title: '封埠修整', text: '几轮暴雨淹了低处的货仓。胡椒和布匹转存高台，埠务所按站点分摊修缮费。' },
      { year: '今天', title: '夜市复灯', text: '水位退到旧刻线以下，渡口和夜市一起恢复。空出的铺位向各地商号开放，第一轮从海峡渡口开始。' },
    ],
    districts: districtInfo.map(item => item.name),
    districtInfo,
    // The first six ids are kept from earlier versions so saved model settings still apply.
    participants: [
      { id: 'human', name: '南风船行', mark: '南', story: '祖业是接驳来往小船，如今在找靠近渡口的长期铺位。' },
      { id: 'dwarf', name: '五脚基商社', mark: '五', story: '几家老骑楼铺面合伙开张，懂修屋，也熟悉街坊每天走哪一段廊。' },
      { id: 'elf', name: '蓝蜡布坊', mark: '蓝', story: '带着雨季里积下的峇迪布匹来开档，想把染坊和零售铺连成一条生意。' },
      { id: 'seat4', name: '犀鸟货栈', mark: '犀', story: '从砂拉越方向调运胡椒和干货，擅长把零散订单拼成整船。' },
      { id: 'seat5', name: '晨市食铺', mark: '晨', story: '从清早的咖啡档做到夜市摊位，相信灯一亮就有客人。' },
      { id: 'seat6', name: '红树联运', mark: '红', story: '修好一批搁浅的小艇后重新接单，准备经营河道两岸的转运点。' },
      { id: 'seat7', name: '锡埠矿务', mark: '锡', story: '老矿家的后人，把洗锡的琉琅棚改成锡器工坊，想给锡锭找新买家。' },
      { id: 'seat8', name: '娘惹糕坊', mark: '娘', story: '三代峇峇娘惹人家，九层糕一层一层蒸，蒸笼从凌晨开到中午。' },
      { id: 'seat9', name: '金线织户', mark: '织', story: '登嘉楼来的织工姐妹，一匹宋吉锦要织上好几个星期。' },
      { id: 'seat10', name: '古晋胡椒行', mark: '晋', story: '在古晋河边收胡椒起家，熟悉每一班跨海货船的舱位。' },
      { id: 'seat11', name: '甘榜藤器社', mark: '藤', story: '河岸村子里的编藤合作社，藤篮和藤席都按订单赶工。' },
      { id: 'seat12', name: '槟城白咖啡', mark: '槟', story: '用棕榈油人造黄油慢焙咖啡豆，想在骑楼街开第二家店。' },
      { id: 'seat13', name: '哥打峇鲁蜡染社', mark: '吉', story: '手绘峇迪的匠人和铜印染坊联手，专做大批量布单。' },
      { id: 'seat14', name: '马六甲船坞', mark: '甲', story: '修船兼运货，船坞后面堆满等待上漆的舢板。' },
      { id: 'seat15', name: '亚庇海产', mark: '沙', story: '从沙巴运来江鱼仔和干虾，夜市摊主都是熟客。' },
      { id: 'seat16', name: '彭亨河运', mark: '彭', story: '在彭亨河上撑了半辈子船，如今拿下几条驳船的营运权。' },
      { id: 'seat17', name: '金马仑茶行', mark: '茶', story: '高原茶园运下来的红茶，配上炼乳就是一杯拉茶。' },
      { id: 'seat18', name: '柔佛菠萝园', mark: '柔', story: '菠萝罐头和菠萝挞两样生意，想在娘惹街找一间糕饼铺。' },
      { id: 'seat19', name: '吉打米仓', mark: '稻', story: '北方稻乡来的米商，椰浆饭档的米多半从这里出。' },
      { id: 'seat20', name: '关丹渔港', mark: '关', story: '东海岸渔家，炭烤鱼档和鱼干栈都想做。' },
    ],
    // Cargo marks are collected by actually stopping at a shop, including when paying its rent.
    goods: {
      kopi: { name: '咖啡豆', malay: 'kopi', district: 0, note: '骑楼街的咖啡店每天清早焙豆，船工顺手捎一袋上船。' },
      batik: { name: '峇迪布', malay: 'batik', district: 1, note: '先用蜡在布上描出纹样，再入染缸；蜡封住的地方不吃色，洗去蜡后留下花纹。' },
      songket: { name: '宋吉锦', malay: 'songket', district: 2, note: '在织机上把金银色纬线挑织进底布，纹样是织出来的，不靠染。' },
      kuih: { name: '娘惹糕', malay: 'kuih', district: 3, note: '九层糕、椰丝糕和椰糖做的点心，用香蕉叶包好就能上船。' },
      tin: { name: '锡锭', malay: 'timah', district: 4, note: '近打谷曾是重要锡产地，锡锭和锡器至今仍是当地名产。' },
      pepper: { name: '砂拉越胡椒', malay: 'lada', district: 5, note: '胡椒从砂拉越装船运来，在瓜拉湾转栈后再拼进别的货单。' },
      rattan: { name: '藤篮', malay: 'rotan', district: 6, note: '藤条编的篮子轻而耐潮，装布匹和干货都合用。' },
      food: { name: '食档货', malay: 'pasar malam', district: 7, note: '夜市摊主打包的沙嗲酱、糕点和椰糖，等船的客人最先买走。' },
    },
    tiles: [
      // 0 · 骑楼咖啡街
      special(0, 'start', '海峡渡口', '瓜拉湾的第一座码头。商号绕行一圈在这里结一笔周转金，也能在这里把船期货单交上船。', { dock: true }),
      property(0, '五脚基街', 120, 32, 'kopi', '连成一线的雨廊（kaki lima）让商家在季风雨里也能开门。'),
      property(0, '旧街咖啡店', 130, 34, 'kopi', '招牌上写着 Kopitiam，沿廊是早班船工惯坐的几张桌。'),
      special(0, 'event', '河埠告示', '渡船班次、修缮与货价变化都贴在这面板上。'),
      property(0, '白咖啡焙房', 140, 38, 'kopi', '咖啡豆拌棕榈油人造黄油慢焙，冲出来颜色浅，街坊叫它白咖啡。'),
      special(0, 'rest', '廊下歇脚处', '雨急时到廊下避一避，等脚下水沟退水。', { arcade: 'drum' }),
      property(0, '青瓦骑楼', 150, 40, 'kopi', '街坊给迎雨的一侧补了滴水瓦，楼下腾出两开间做店面。'),
      special(0, 'fee', '埠务署', '这里收取渡口维护费，账本上的项目包括浮桥和公仓。'),
      // 1 · 峇迪染坊巷
      property(1, '蜡笔描花坊', 160, 44, 'batik', '匠人用小铜壶蜡笔（canting）把热蜡描在白布上，一笔不能断。'),
      property(1, '铜印染台', 165, 46, 'batik', '铜制印模（cap）蘸蜡盖在布上，一天能印出几十匹相同的花样。'),
      special(1, 'event', '染巷布告', '染料到货、布价和各家接单情况都写在巷口的木牌上。'),
      property(1, '晾布长廊', 170, 48, 'batik', '染好的布挂满竹竿，风一吹整条巷子都是颜色。'),
      special(1, 'rest', '井边树荫', '染工歇手的地方，井水凉，正好冲掉手上的蓝。'),
      property(1, '峇迪布行', 180, 50, 'batik', '成匹的蜡染布按花样分格陈列，布商在这里定大单。'),
      property(1, '纱笼裁缝铺', 185, 52, 'batik', '买了布当场量身，裁成纱笼（sarung）带走。'),
      special(1, 'event', '海船来报', '晚到的货船会把新订单托给先靠岸的小艇。'),
      // 2 · 宋吉锦织坊
      special(2, 'rest', '北岸码头', '织坊外的中途码头（Jeti Utara）。路过或停靠时，货已齐就能交单。', { dock: true, arcade: 'boat' }),
      property(2, '金线织机', 190, 54, 'songket', '织工在经线间挑起几根，再穿过金银色纬线，花纹就织进了布里。'),
      property(2, '挑花织铺', 195, 56, 'songket', '布卷上织入发亮的线，店主把反光的一面朝着廊灯。'),
      special(2, 'event', '织坊告示', '婚宴季的订单和金线到货日期都贴在这里。'),
      property(2, '锦缎礼服店', 205, 58, 'songket', '婚礼和开斋节前最忙，新人来试整套宋吉锦礼服。'),
      special(2, 'fee', '北岸埠务分处', '中途码头的维护费在这里缴，浮桥木板每季都要换几块。'),
      property(2, '宋吉锦庄', 210, 60, 'songket', '老字号布庄，最贵的一匹挂在柜台后面，不轻易拿下来。'),
      special(2, 'rest', '织工茶寮', '织工换班时来喝一杯拉茶，聊谁家的花样最好看。', { arcade: 'tea' }),
      // 3 · 娘惹糕点街
      property(3, '九层糕坊', 215, 62, 'kuih', '一层一层蒸出来的千层糕（kuih lapis），切开能数清颜色。'),
      property(3, '椰糖铺', 220, 64, 'kuih', '马六甲椰糖（gula Melaka）一块块用香蕉叶包好，堆满柜台。'),
      special(3, 'event', '河口消息', '河口的船夫最早知道今天哪条船会进港。'),
      property(3, '娘惹茶室', 225, 66, 'kuih', '花砖地、雕花屏风，午后茶客点一碟糕配咖啡。'),
      special(3, 'rest', '古井歇脚', '街口的老井边有石凳，挑担的小贩在这里放下担子。'),
      property(3, '粿模铺', 230, 66, 'kuih', '木刻糕模挂满墙，做龟粿和椰丝糕都要用。'),
      property(3, '咖椰酱坊', 235, 68, 'kuih', '鸡蛋、椰浆和糖慢火熬成咖椰（kaya），抹在烤面包上。'),
      special(3, 'fee', '河口税亭', '经过河口的货船在这里登记，也顺便缴一笔维护费。'),
      // 4 · 锡矿旧埠
      special(4, 'rest', '锡埠码头', '锡矿旧埠的中途码头（Jeti Timah）。路过或停靠时，货已齐就能交单。', { dock: true }),
      property(4, '琉琅洗锡棚', 240, 70, 'tin', '以前妇女用木盘（dulang）在溪水里淘洗锡砂，如今改作展示棚。'),
      property(4, '锡锭熔炉', 245, 72, 'tin', '锡砂熔成锭，盖上印记，整齐码在木架上待运。'),
      special(4, 'event', '矿区广播', '锡价、矿湖水位和运货卡车班次都在这里播报。'),
      property(4, '锡器工坊', 250, 74, 'tin', '锡锭敲打、浇铸成杯盘，表面錾出细密的花纹。'),
      special(4, 'fee', '矿区路捐', '运锡卡车把路压坏，商号按铺位分摊修路钱。'),
      property(4, '锡锭货栈', 255, 76, 'tin', '锡锭沉，货栈地板特意加厚，叉车慢慢往船边推。'),
      property(4, '矿家大宅', 260, 78, 'tin', '老矿主的大宅改成了商行，前厅还挂着当年的矿区地图。'),
      // 5 · 胡椒货仓
      special(5, 'event', '仓区告示', '仓位、货船靠岸时间和防潮通知都贴在仓门上。'),
      property(5, '砂拉越胡椒栈', 260, 78, 'pepper', '远道运来的胡椒整袋堆上木托盘，离地防潮。'),
      property(5, '白胡椒晒场', 265, 80, 'pepper', '胡椒浸水去皮后摊在竹席上晒，晒白了就是白胡椒。'),
      special(5, 'rest', '仓廊屋檐', '搬运工午休的地方，长廊的屋檐伸得很远。', { arcade: 'drum' }),
      property(5, '胡椒分级行', 270, 82, 'pepper', '一粒粒过筛分级，颗粒大的卖得最好。'),
      special(5, 'fee', '雨沟维修站', '仓区共同出资清理雨沟，外廊还留着去年高水位的痕迹。落雨时清沟要多付工钱。', { drain: true }),
      property(5, '高台公仓', 275, 84, 'pepper', '去年雨季淹水后加高的公仓，胡椒和布匹都存在这里。'),
      property(5, '拼舱货栈', 280, 86, 'pepper', '零散的货单在这里拼成整船，掌柜对每条船的舱位都了如指掌。'),
      // 6 · 甘榜高脚河岸
      special(6, 'rest', '甘榜渡头', '高脚屋下的中途码头（Jeti Kampung）。路过或停靠时，货已齐就能交单。', { dock: true, arcade: 'boat' }),
      property(6, '高脚屋藤坊', 280, 86, 'rattan', '屋子架在木桩上，潮水涨时坐在廊下就能把藤篮递上船。'),
      property(6, '红树平码头', 285, 88, 'rattan', '潮位低时也能靠小船，码头边堆着待装船的藤篮。'),
      special(6, 'event', '村长告示', '甘榜的事都由村长在长屋前宣布，包括修桥和喜宴（kenduri）。'),
      property(6, '藤篮作坊', 290, 90, 'rattan', '补网剩下的地方总能再编一只篮，装布匹也装干货。'),
      special(6, 'rest', '甘榜雨亭', '村里的木亭有高屋檐，铺主在这里等下一阵雨过去。'),
      property(6, '藤席长屋', 295, 92, 'rattan', '一家几代人在长屋廊下编藤席，席面花纹各家不同。'),
      special(6, 'fee', '浮桥修缮捐', '连接高脚屋的木浮桥年年要修，过往商号都分摊一点。'),
      // 7 · 夜市食巷
      property(7, '夜市摊位', 300, 94, 'food', '帆布顶下排着临时档，招牌写着 Pasar Malam。'),
      property(7, '沙嗲档', 305, 96, 'food', '炭火点燃后，最先闻到香味的是等船的乘客。'),
      special(7, 'event', '夜市广播', '雨势、缺货和临时摊位都在开市前加播一次。'),
      property(7, '煎蕊冰摊', 310, 98, 'food', '忙完一轮卸货的人会来点一碗煎蕊（cendol），再继续做活。'),
      property(7, '椰浆饭档', 315, 100, 'food', '椰浆饭（nasi lemak）配参巴辣椒、江鱼仔和花生，用蕉叶包成三角。'),
      special(7, 'rest', '榕树下', '老榕树下摆着几张塑料凳，吃饱的客人在这里等船。'),
      property(7, '拉茶档', 320, 102, 'food', '师傅把奶茶在两个杯子间高高拉开，拉出一层泡沫（teh tarik）。'),
      property(7, '炭烤鱼档', 330, 106, 'food', '香蕉叶垫着鱼放上炭炉，抹参巴酱烤（ikan bakar），烟一直飘到渡口。'),
    ],
    // Ship orders: collect the listed marks, then pass or stop at any dock by the end of the due round.
    // `window` is how many rounds after the dealing round the ship waits (the due round itself still counts).
    orders: [
      { key: 'kopi-kuih', title: '早茶点心船', needs: { kopi: 1, kuih: 1 }, reward: 150, window: 7, story: '对岸的茶室要咖啡豆配娘惹糕，早班渡船一起带。' },
      { key: 'two-cloths', title: '双布样箱', needs: { batik: 1, songket: 1 }, reward: 160, window: 7, story: '布商要把蜡染和织锦各带一匹去比价。' },
      { key: 'songket-gift', title: '宋吉锦礼箱', needs: { songket: 1, kopi: 1 }, reward: 160, window: 7, story: '婚宴人家订了一匹宋吉锦，附一袋咖啡作回礼。' },
      { key: 'pewter-tea', title: '锡器茶礼', needs: { tin: 1, kuih: 1 }, reward: 160, window: 7, story: '锡茶罐装满糕点，是送给远方亲家的伴手礼。' },
      { key: 'tin-pepper', title: '南洋拼舱', needs: { tin: 1, pepper: 1 }, reward: 170, window: 7, story: '去北边的货船下层压锡锭，上层装胡椒。' },
      { key: 'pepper-basket', title: '藤篮装胡椒', needs: { rattan: 1, pepper: 1 }, reward: 170, window: 7, story: '散装胡椒怕潮，用藤篮衬叶子装船。' },
      { key: 'night-restock', title: '夜市补货单', needs: { food: 1, rattan: 1 }, reward: 160, window: 7, story: '客船上的小卖部要夜市点心，用藤篮提上船。' },
      { key: 'ferry-breakfast', title: '渡船早餐', needs: { food: 1, kopi: 1 }, reward: 150, window: 7, story: '早班渡船要椰浆饭配咖啡，一上船就卖光。' },
      { key: 'batik-basket', title: '峇迪布装篮', needs: { batik: 1, rattan: 1 }, reward: 190, window: 8, story: '布要卷好放进藤篮，才挡得住船上的水汽。' },
      { key: 'kenduri', title: '甘榜喜宴', needs: { songket: 1, kuih: 1, food: 1 }, reward: 280, window: 10, story: '河岸人家办喜宴（kenduri），新娘要宋吉锦，宾客要糕点和饭菜。' },
      { key: 'ferry-sundries', title: '渡船杂货', needs: { kopi: 1, pepper: 1, food: 1 }, reward: 280, window: 10, story: '渡船老板一次拼三样货，省得分三趟靠岸。' },
      { key: 'pepper-hold', title: '胡椒整舱', needs: { pepper: 2 }, reward: 210, window: 9, story: '去北边的货船还空着一格舱，只收砂拉越胡椒。' },
    ],
    // `kind` decides how the engine applies a notice; amounts are in 元.
    events: [
      { id: 'pool', title: '港口拼单结余', amount: 90 },
      { id: 'early-boat', title: '夜市客船提前到埠', amount: 130 },
      { id: 'damp', title: '公仓临时防潮加固', amount: -70 },
      { id: 'awning', title: '季风吹坏自家摊位雨棚', amount: -100 },
      { id: 'monsoon', title: '季风压港', kind: 'monsoon', repair: 30 },
      { id: 'pepper-boat', title: '胡椒船抢在落雨前进港', kind: 'cargo', good: 'pepper', amount: 60 },
      { id: 'tin-lorry', title: '运锡卡车顺路捎货', kind: 'cargo', good: 'tin', amount: 40 },
      { id: 'kenduri-gift', title: '甘榜喜宴回礼', kind: 'cargo', good: 'kuih', amount: 50 },
    ],
    weather: {
      rainRounds: 2,
      maxExtension: 1,
      stallRepair: 30,
      lanternBonus: 40,
      drainSurcharge: 30,
    },
    // Plain-language rule summary for the archive panel; numbers match engine.js.
    rules: [
      '64 格分 8 个商区，每区 8 格。每轮各家依座次掷两颗骰子前进，第 16 轮结束或只剩一家时收官。',
      '停在无主铺位可购置；停在自家铺位可升级（最多二级，每级租金加一倍底租）；停在别家铺位付租。',
      '停在商铺（含付租）取得该铺货物印记；买下或升级时随进货契约多得一份。每种货最多持有 2 份。',
      '海峡渡口（0）、北岸码头（16）、锡埠码头（32）、甘榜渡头（48）都能交单。经过或停靠码头时，货已齐就当场装船领奖并换新单，每次过码头最多交一单。货单只差一份货时，码头货摊会先收 70 元替你补齐。',
      '新货单优先派给顺路的货：所需货物的商区就在前方几区，开船期限按路程估算并留两轮余量。',
      '同一步里先过码头、后落地：落点新拿的货要等下一次过码头才算。经过或停在海峡渡口另结 110 元巡埠周转金。',
      '货单写明开船轮次，该轮也算在内：只要在那一轮结束前过码头就能交。过了那一轮仍未交货，轮到该商号时作废并改接新单，手上的货保留。',
      '季风压港：雨下到下一轮末（不超过第 16 轮），夜市食巷每处摊位付 30 元修雨棚，雨中摊位租金减半，雨沟维修站加收 30 元。雨停那一轮夜市开灯，摊主每处摊位按等级进账 40 元起，租金加五成。',
      '付不起费用时按棋盘顺序以账面价一半变卖铺位，仍不足即破产退市，货物与货单作废。终局按现金加铺位账面价值排名，未交货单不计价。',
    ],
    culture: [
      { title: '店屋与五脚基', text: '海峡港市的店屋多是窄面宽、进深长的两三层排屋：楼下开店，楼上住人。临街一层向内退出一条有顶的走廊，马来语叫 kaki lima（五脚基），一间接一间连成整条雨廊。棋子在立体港景里就从这条廊下穿行。', link: 'https://gtwhi.com.my/our-work/shophouses/', source: '乔治市世界遗产机构 · 店屋' },
      { title: '峇迪与宋吉锦', text: '两者都是布，做法却不同。峇迪（batik）靠蜡防染：蜡描过的线条不吃色，染完去蜡才见纹样。宋吉锦（songket）在织机上把金银色纬线挑织进去，花纹是织出来的。游戏里它们分属峇迪染坊巷和宋吉锦织坊，是两种不同的货物印记。', link: 'https://ich.unesco.org/en/RL/songket-01505', source: 'UNESCO 非遗 · 宋吉锦' },
      { title: '娘惹糕点', text: '峇峇娘惹是早年定居马六甲、槟城一带的华人与本地文化交融的社群，糕点（kuih）多用椰浆、椰糖和斑斓叶。马六甲椰糖（gula Melaka）就是以产地命名的。', link: 'https://whc.unesco.org/en/list/1223/', source: 'UNESCO 世界遗产 · 马六甲与乔治市' },
      { title: '近打谷的锡', text: '霹雳州近打谷曾是世界重要的锡产地，怡保等城镇因锡矿兴起。游戏里的锡矿旧埠借用了这段历史，锡锭只能在该区铺位或「运锡卡车顺路捎货」的消息里拿到。', link: 'https://www.malaysia.travel/', source: '马来西亚旅游局' },
      { title: '夜市', text: '夜市（pasar malam）傍晚搭棚，天黑点灯。季风雨来时摊主先拉下帆布护住炭火和货，雨停后再把灯一盏盏挂回去。', link: 'https://www.malaysia.travel/explore/how-to-experience-kota-bharu-like-a-local', source: '马来西亚旅游局 · 哥打峇鲁' },
      { title: '砂拉越胡椒', text: '胡椒（lada）多产于婆罗洲的砂拉越，要由商船跨海运到半岛港口。游戏里胡椒可在胡椒货仓区的铺位落脚取得；任何告示格抽到「胡椒船抢在落雨前进港」的消息，也会额外得到一份。', link: 'https://www.mpb.gov.my/mpb/index.php/en/page/32', source: '马来西亚胡椒局' },
      { title: '甘榜与藤器', text: '甘榜（kampung）是马来村落，河岸人家常把木屋架在桩上以避潮水。藤（rotan）是热带雨林的攀缘植物，劈条后可编篮、编席。', link: 'https://www.malaysia.travel/', source: '马来西亚旅游局' },
    ],
  };

  globalThis.CityWorld = world;
  if (typeof module !== 'undefined' && module.exports) module.exports = world;
})();
