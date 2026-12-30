import { uiMessages } from './chineseUi.js'
// Page-scoped messages shared by the list and quick editor.
export default uiMessages({
  zh: {
    local: '本地收藏', cloud: 'VNDB 列表', hint: '长按作品可快速编辑',
    localHint: '在作品详情页点击收藏即可加入本地，数据仅保存在此设备。',
    folders: '文件夹', create: '新建文件夹', rename: '重命名', folderName: '文件夹名称',
    deleteFolder: '删除这个文件夹？其中的作品会保留在本地收藏中。',
    invalidFolder: '请输入未使用的文件夹名称。', storageError: '保存失败，请检查本地存储空间。',
    select: '批量管理', selectAll: '全选已显示', clear: '清空选择', selected: '已选 {n} 项',
    add: '添加标签', unset: '移除标签', status: '更改状态', export: '导出 JSON',
    remove: '移出列表', confirmRemove: '确定从{source}移出所选的 {n} 项及其笔记和评分？',
    failed: '有 {n} 项未完成，已保留选择，可重试。', exportFailed: '导出已取消或失败。',
    checkDates: '结束日期应晚于或等于开始日期。', labelsError: '标签加载失败', more: '加载更多',
    noFolders: '可在文件夹管理中新建文件夹。', noLabels: '暂无自定义标签。'
  },
  en: {
    local: 'Local favorites', cloud: 'VNDB list', hint: 'Long press a title to edit it',
    localHint: 'Use the favorite button on a title’s page to save it on this device.',
    folders: 'Folders', create: 'New folder', rename: 'Rename', folderName: 'Folder name',
    deleteFolder: 'Delete this folder? Its titles will remain in local favorites.',
    invalidFolder: 'Enter a unique folder name.', storageError: 'Save failed. Check available storage.',
    select: 'Select', selectAll: 'Select displayed', clear: 'Clear selection', selected: '{n} selected',
    add: 'Add label', unset: 'Remove label', status: 'Set status', export: 'Export JSON',
    remove: 'Remove from list', confirmRemove: 'Remove {n} selected titles, their notes and ratings from {source}?',
    failed: '{n} failed. They are still selected for retry.', exportFailed: 'Export canceled or failed.',
    checkDates: 'The end date must be on or after the start date.', labelsError: 'Could not load labels', more: 'Load more',
    noFolders: 'Create a folder under Folders.', noLabels: 'No custom labels yet.'
  },
  ja: {
    local: '端末のお気に入り', cloud: 'VNDBリスト', hint: '作品を長押しして編集',
    localHint: '作品詳細でお気に入りに追加すると、この端末だけに保存されます。',
    folders: 'フォルダー', create: '新規フォルダー', rename: '名前を変更', folderName: 'フォルダー名',
    deleteFolder: 'このフォルダーを削除しますか？作品は端末のお気に入りに残ります。',
    invalidFolder: '未使用のフォルダー名を入力してください。', storageError: '保存に失敗しました。空き容量を確認してください。',
    select: '一括操作', selectAll: '表示分を全選択', clear: '選択解除', selected: '{n} 件選択中',
    add: 'ラベルを追加', unset: 'ラベルを外す', status: '状態を変更', export: 'JSON出力',
    remove: 'リストから削除', confirmRemove: '{source}から選択した {n} 件をメモや評価とともに削除しますか？',
    failed: '{n} 件が失敗しました。選択したまま再試行できます。', exportFailed: '出力をキャンセルしたか、出力に失敗しました。',
    checkDates: '終了日には開始日以降の日付を指定してください。', labelsError: 'ラベルの取得に失敗しました', more: 'さらに読み込む',
    noFolders: 'フォルダー管理でフォルダーを作成できます。', noLabels: 'カスタムラベルはありません。'
  }
})
