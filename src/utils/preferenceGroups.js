import { isWindowsClient } from './windowsClient.js'

export const preferenceAvailable = key => !isWindowsClient || !['haptic', 'timerNotice', 'wifiImages', 'hdWifi'].includes(key)

export function preferenceGroups(w) {
  function columnChoices(max) {
    const values = { 0: w('自动','Auto','自動') }
    for (let n = 2; n <= max; n++) values[n] = String(n)
    return values
  }
  return [
    ['lucide:book-open', w('阅读与显示','Display','表示'), [
      ['size',w('字号','Font size','文字サイズ'),13,23,1],['weight',w('字重','Weight','太さ'),300,700,100],['spacing',w('行距','Spacing','行間'),1,2.5,0.1],
      ['radius',w('卡片圆角','Corner radius','角丸'),0,28,1],
      ['dynamicColor',w('系统强调色','System accent','システムカラー')], ['traditional',w('繁體中文介面（中文模式）','Traditional Chinese in Chinese mode','中国語表示を繁体字にする')],
      ['accent',w('强调色','Accent','色')], ['opacity',w('卡片不透明度','Card opacity','カードの不透明度'),20,100,5],
      ['blur',w('卡片背景模糊','Card backdrop blur','カードの背景ぼかし'),0,24,1], ['shade',w('背景遮罩','Overlay','背景の暗さ'),0,90,5],
      ['density', w('界面密度','Density','表示密度'), { compact:w('紧凑','Compact','コンパクト'), standard:w('标准','Standard','標準'), comfortable:w('舒适','Comfortable','ゆったり') }],
      ['coverTint',w('详情页封面取色','Cover tint on details','作品の背景色を表紙に合わせる')],
      ['black',w('OLED 纯黑背景','OLED black background','OLED 黒背景')],['reduce',w('减少动画','Reduce motion','視差効果を減らす')],['haptic',w('触感反馈','Haptics','振動')]
    ]],
    ['lucide:layout-grid', w('卡片字段','List details','表示項目'),[
      ['coverSize',w('封面大小','Cover size','表紙サイズ'),75,125,5],
      ['columns',isWindowsClient ? w('窄窗口网格列数','Narrow window columns','狭いウィンドウの列数') : w('手机网格列数','Phone columns','スマホの列数'), columnChoices(6)],
      ['tabletColumns',isWindowsClient ? w('宽窗口网格列数','Wide window columns','広いウィンドウの列数') : w('平板网格列数','Tablet columns','タブレットの列数'), columnChoices(10)],
      ['subtitles',w('作品副标题','Alternate titles','サブタイトル')],
      ['personalRating',w('个人评分','My rating','自分の評価')],
      ['rating',w('评分','Rating','評価')],['date',w('发售日','Date','発売日')],['length',w('时长','Length','時間')],['badges',w('收藏状态','Status','状態')]]],
    ['lucide:compass', w('导航与首页','Navigation','ナビ'),[
      ['splitView',w('宽屏列表与详情双栏','Split details on wide screens','ワイド画面の分割表示')],
      ['tab',w('第三个标签','Third tab','第3タブ'),{'/list':w('列表','List','リスト'),'/translations':w('汉化','Chinese','中国語'),'/records':w('记录','Records','記録'),'/discover':w('发现','Discover','発見')}],
      ['dashboard',w('首页预设','Home preset','プリセット'),{tracking:w('追踪','Tracking','追跡'),discover:w('发现','Discover','発見'),browse:w('浏览','Browse','閲覧'),collect:w('收藏','Collection','コレクション'),play:w('记录','Play','プレイ'),minimal:w('极简','Minimal','簡易')}]
    ]],
    ['lucide:shield', w('隐私与提醒','Privacy and alerts','プライバシーと通知'),[
      ['journalPrivate',w('分账号使用独立日志（切回可看共享日志）','Use separate journals per account','個別のプレイ記録')],
      ['timerNotice',w('通知栏计时控制','Timer controls','タイマー通知')],['alerts',isWindowsClient ? w('应用内检查汉化更新','Check Chinese releases while open','起動中に中国語版の更新を確認') : w('收藏与追踪作品的汉化提醒','Chinese release alerts','中国語版の通知')]
    ]],
    ['lucide:download', w('网络与离线','Network & offline','通信と保存'),[
      ['saver',w('省流量模式','Data saver','節約モード')], ['wifiImages',w('仅 Wi-Fi 联网加载列表图片','Fetch list images on Wi-Fi only','一覧の画像通信はWi-Fiのみ')],
      ['concurrency',w('API 并发上限','Concurrent requests','同時リクエスト'),2,6,1],
      ['cache',w('图片缓存上限','Image cache limit','画像キャッシュ上限'),0,1024,4],['hdWifi',w('仅 Wi-Fi 缓存高清图','Cache HD on Wi-Fi only','高画質はWi-Fiのみ')],
      ['offlineAuto',isWindowsClient ? w('自动更新过期资料','Refresh stale copies automatically','古い資料を自動更新') : w('Wi-Fi 更新过期资料','Refresh stale copies on Wi-Fi','Wi-Fi 自動更新')],['characters',w('下载角色','Characters','キャラ')],['releases',w('下载发行版本','Releases','発売情報')],['covers',w('下载封面','Covers','表紙')]
    ]]
  ].map(([icon, title, rows]) => [icon, title, rows.filter(([key]) => preferenceAvailable(key))])
}
