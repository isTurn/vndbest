import { getReleaseList, getUserList, getVnList } from '@/api/vndb'
import { createFollowing } from '@/utils/following'

let following

// Login/logout reloads the app. All views in this session share the same feed.
export function useFollowing() {
  return following ??= createFollowing({ getReleaseList, getUserList, getVnList })
}
