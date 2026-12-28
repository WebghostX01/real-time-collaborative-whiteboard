import type { PresenceUser } from '@shared/presence'

/** Most avatars shown before the rest fold into a "+N" bubble. */
export const MAX_AVATARS = 4

/**
 * What the avatar row shows: you first, then everyone else in the order they
 * joined. If there are more than `max`, the last slot becomes "+N" so the row
 * never grows wider than `max` circles.
 */
export function avatarLayout(users: PresenceUser[], self: PresenceUser, max = MAX_AVATARS) {
  const others = users.filter((u) => u.id !== self.id)
  const everyone = [self, ...others]
  if (everyone.length <= max) return { shown: everyone, hidden: [] as PresenceUser[] }
  return { shown: everyone.slice(0, max - 1), hidden: everyone.slice(max - 1) }
}

/** "Ada, Grace and 3 others", short enough for a tooltip. */
export function nameList(users: PresenceUser[], max = 3): string {
  const names = users.map((u) => u.name)
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '')
  const rest = names.length - max
  return `${names.slice(0, max).join(', ')} and ${rest} other${rest === 1 ? '' : 's'}`
}
