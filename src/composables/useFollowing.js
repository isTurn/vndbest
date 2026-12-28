import { getReleaseList, getUserList, getVnList } from '@/api/vndb'
import { createFollowing } from '@/utils/collection/following'

let following

// Login/logout reloads the app. All views in this session share the same feed.
export function useFollowing() {
  return following ??= createFollowing({
    getReleaseList: (filter, params, opts) => getReleaseList(filter, params, { ...opts, background: true }),
    getUserList,
    getVnList: (filter, params, opts) => getVnList(filter, params, { ...opts, background: true })
  })
}
