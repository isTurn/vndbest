const detailParents = {
  VnDetail: '/browse/vn',
  ReleaseDetail: '/browse/releases',
  CharacterDetail: '/browse/characters',
  ProducerDetail: '/browse/producers',
  StaffDetail: '/browse/staff',
  TagDetail: '/browse/tags',
  TraitDetail: '/browse/traits'
}

// A shared URL can be the first app route even when the browser has other history.
export function navigateBack(router) {
  if (window.history.state?.back) return router.back()
  const { name, path } = router.currentRoute.value
  if (path.startsWith('/settings/')) return router.replace('/settings')
  const parent = path.startsWith('/browse/') ? '/library' : detailParents[name]
  return router.replace(parent || '/')
}
