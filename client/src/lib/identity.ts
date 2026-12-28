import { cleanName, isPresenceColor } from '@shared/presence'

/**
 * Who you are to other people on a board: a display name, and the colour
 * the server last gave you. No accounts: a friendly random name means a
 * shared link gets someone drawing within a second.
 *
 * - A random name is per tab (sessionStorage), so two test tabs look like two people.
 * - A name you CHOSE is remembered in this browser (localStorage) and used by new tabs too.
 * - The colour is per tab: the server hands it out, and we ask for it back after a refresh.
 */

const NAME_KEY = 'inkroom:name'
const CHOSEN_NAME_KEY = 'inkroom:chosen-name'
const COLOR_KEY = 'inkroom:color'

const ADJECTIVES = [
  'Swift', 'Brave', 'Calm', 'Clever', 'Bright', 'Gentle', 'Lucky', 'Bold',
  'Quiet', 'Sunny', 'Witty', 'Nimble', 'Merry', 'Keen', 'Cosy', 'Jolly',
  'Mellow', 'Plucky', 'Snappy', 'Zesty', 'Breezy', 'Dapper', 'Spry', 'Chirpy',
]
const ANIMALS = [
  'Otter', 'Fox', 'Panda', 'Heron', 'Lynx', 'Koala', 'Falcon', 'Badger',
  'Dolphin', 'Owl', 'Hedgehog', 'Penguin', 'Rabbit', 'Tiger', 'Gecko', 'Puffin',
  'Beaver', 'Moose', 'Robin', 'Seal', 'Lemur', 'Wombat', 'Raven', 'Bison',
]

/** "Swift Otter". `random` is injectable so tests can pin it. */
export function randomName(random: () => number = Math.random): string {
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length) % list.length]
  return `${pick(ADJECTIVES)} ${pick(ANIMALS)}`
}

// Storage can throw (private browsing, storage disabled): identity then just isn't remembered.
function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key)
  } catch {
    return null
  }
}
function write(storage: () => Storage, key: string, value: string): void {
  try {
    storage().setItem(key, value)
  } catch {
    // not remembered, still works for this page
  }
}
const session = () => sessionStorage
const local = () => localStorage

/** This tab's display name: as before in this tab, else the one you chose, else a new random one. */
export function getName(): string {
  const name = cleanName(read(session, NAME_KEY)) ?? cleanName(read(local, CHOSEN_NAME_KEY)) ?? randomName()
  write(session, NAME_KEY, name)
  return name
}

/** Saves a name you chose. Returns the tidied name, or null if it isn't usable. */
export function setName(input: string): string | null {
  const name = cleanName(input)
  if (!name) return null
  write(session, NAME_KEY, name)
  write(local, CHOSEN_NAME_KEY, name)
  return name
}

/** The colour the server gave this tab last time, to ask for it back. */
export function getPreferredColor(): string | undefined {
  const color = read(session, COLOR_KEY)
  return isPresenceColor(color) ? color : undefined
}

export function setPreferredColor(color: string): void {
  if (isPresenceColor(color)) write(session, COLOR_KEY, color)
}
