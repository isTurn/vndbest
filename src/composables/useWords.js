import { useI18n } from 'vue-i18n'

export function useWords() {
  const { locale } = useI18n()
  return (zh, en, ja) => ({ zh, en, ja }[locale.value] || en)
}
