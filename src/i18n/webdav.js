import { uiMessages } from './chineseUi.js'
const text = {
  title: ['WebDAV 手动备份', 'Manual WebDAV backup', 'WebDAV 手動バックアップ'],
  open: ['启用', 'Enable', '有効にする'],
  close: ['关闭并清空', 'Close and clear', '閉じて入力を消去'],
  privacy: [
    '仅手动传输，凭据只在面板打开期间使用。备份文件未加密，请仅使用可信服务器和专用密码。下载后先预览，不会自动恢复。',
    'Transfers are manual. Credentials are used only while this panel is open. Files are not encrypted. Use a trusted server and an app password. Downloads open a preview, never an automatic restore.',
    '転送は手動のみです。認証情報はこのパネルを開いている間だけ使います。ファイルは暗号化されません。信頼できるサーバーとアプリ用パスワードを使ってください。ダウンロード後はプレビューのみで、自動復元はしません。'
  ],
  directory: ['WebDAV 目录（HTTPS）', 'WebDAV directory (HTTPS)', 'WebDAV ディレクトリ（HTTPS）'],
  username: ['用户名', 'Username', 'ユーザー名'],
  password: ['应用专用密码', 'App password', 'アプリ用パスワード'],
  test: ['测试连接', 'Test connection', '接続テスト'],
  upload: ['上传备份', 'Upload backup', 'アップロード'],
  download: ['下载并预览', 'Download and preview', 'ダウンロードして確認'],
  cors: [
    '浏览器要求服务器允许跨域请求（CORS），包括预检、PROPFIND、PUT、GET 和 Authorization、Depth、Content-Type、If-None-Match 请求头。',
    'Browsers require CORS support for preflight, PROPFIND, PUT, GET and the Authorization, Depth, Content-Type and If-None-Match headers.',
    'ブラウザーではサーバー側の CORS 設定でプリフライト、PROPFIND、PUT、GET と Authorization、Depth、Content-Type、If-None-Match ヘッダーを許可してください。'
  ],
  confirm: ['将当前范围的未加密备份上传至 {host}？\n{file}', 'Upload the unencrypted backup for the current scope to {host}?\n{file}', '現在の範囲のバックアップを暗号化せずに {host} にアップロードしますか？\n{file}'],
  overwrite: ['{host} 上已有同名备份。确定覆盖远程文件？\n{file}', 'A backup already exists on {host}. Overwrite the remote file?\n{file}', '{host} に同名のバックアップがあります。リモートファイルを上書きしますか？\n{file}'],
  working: ['正在处理…', 'Working…', '処理中…'],
  connected: ['已连接到 WebDAV 目录。', 'Connected to the WebDAV directory.', 'WebDAV ディレクトリに接続しました。'],
  uploaded: ['备份已上传。', 'Backup uploaded.', 'アップロードしました。'],
  scope: ['账号或环境已变更，或账号未验证。请确认后重新启用。', 'Account or environment changed, or account not verified. Check and enable again.', 'アカウントか環境が変わったか、アカウントが未確認です。確認して再度有効にしてください。'],
  directoryError: ['请填写 HTTPS 目录地址，不含凭据、查询参数或片段。', 'Enter an HTTPS directory URL without credentials, query or fragment.', '認証情報、クエリ、フラグメントを含まない HTTPS ディレクトリ URL を入力してください。'],
  credentials: ['请检查用户名和密码，用户名不能含冒号。', 'Check the username and password. Usernames cannot contain colons.', 'ユーザー名とパスワードを確認してください。ユーザー名にコロンは使えません。'],
  auth: ['认证失败或没有访问权限。', 'Authentication failed or access denied.', '認証失敗またはアクセス権限がありません。'],
  missing: ['目录或备份文件不存在。', 'Directory or backup file not found.', 'ディレクトリまたはバックアップが見つかりません。'],
  large: ['备份超过大小限制（最多 5 MiB）。', 'Backup exceeds the size limit (up to 5 MiB).', 'バックアップがサイズ上限（最大 5 MiB）を超えています。'],
  invalid: ['无法生成或读取有效备份。', 'Could not create or read a valid backup.', '有効なバックアップを作成または読み取れません。'],
  redirect: ['已拒绝重定向，请填写最终目录地址。', 'Redirect refused. Enter the final directory URL.', 'リダイレクトを拒否しました。最終のディレクトリ URL を入力してください。'],
  server: ['WebDAV 服务器返回了意外状态。', 'Unexpected WebDAV server status.', 'WebDAV サーバーの応答が想定外です。'],
  network: ['连接失败，请检查网络、证书、重定向和 CORS 设置。', 'Connection failed. Check the network, certificate, redirects and CORS.', '接続できません。ネットワーク、証明書、リダイレクト、CORS 設定を確認してください。'],
  timeout: ['请求超时，请检查远程文件后再试。', 'Request timed out. Check the remote file before retrying.', 'タイムアウトしました。リモートファイルを確認してから再試行してください。'],
  cancelled: ['操作已取消。', 'Canceled.', 'キャンセルしました。'],
  debugging: ['已启用网络调试，WebDAV 已停用。', 'WebDAV is disabled while network debugging is on.', 'ネットワークデバッグ中は WebDAV を利用できません。']
}

export const messages = uiMessages(Object.fromEntries(['zh', 'en', 'ja'].map((locale, i) => [
  locale, Object.fromEntries(Object.entries(text).map(([key, row]) => [key, row[i]]))
])))
