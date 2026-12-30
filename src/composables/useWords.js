import { useI18n } from 'vue-i18n'
import { chineseUi } from '../i18n/chineseUi.js'

export function useWords() {
  const { locale } = useI18n()
  return (zh, en, ja) => locale.value === 'zh' ? chineseUi(zh || en) : locale.value === 'ja' ? ja || en : en
}

export function scopeLabel(scope, w) {
  const environment = scope.environment === 'sandbox'
    ? w('沙盒环境', 'Sandbox', 'サンドボックス')
    : w('正式环境', 'Production', '本番環境')
  let account = scope.account
  if (account === 'device') account = w('本机游客', 'Guest', 'ゲスト')
  if (account === 'unverified') account = w('未验证账号', 'Unverified account', '未確認のアカウント')
  return environment + ' · ' + account
}
