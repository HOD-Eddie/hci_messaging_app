import { useEffect, useMemo, useRef, useState } from 'react'
import styles from './EmojiPicker.module.css'

interface EmojiEntry {
  char: string
  name: string
}

const EMOJI: EmojiEntry[] = [
  { char: '😀', name: 'grinning face smile happy' },
  { char: '😄', name: 'grinning face with smiling eyes happy' },
  { char: '😂', name: 'face with tears of joy laugh lol' },
  { char: '🙂', name: 'slightly smiling face' },
  { char: '😉', name: 'winking face wink' },
  { char: '😊', name: 'smiling face with smiling eyes blush' },
  { char: '😍', name: 'smiling face with heart eyes love' },
  { char: '🥰', name: 'smiling face with hearts love' },
  { char: '😎', name: 'smiling face with sunglasses cool' },
  { char: '🤔', name: 'thinking face hmm' },
  { char: '🙃', name: 'upside down face' },
  { char: '😅', name: 'grinning face with sweat' },
  { char: '😢', name: 'crying face sad' },
  { char: '😭', name: 'loudly crying face sob' },
  { char: '😤', name: 'face with steam from nose' },
  { char: '😴', name: 'sleeping face tired' },
  { char: '😮', name: 'face with open mouth surprised' },
  { char: '😱', name: 'face screaming in fear shock' },
  { char: '😬', name: 'grimacing face' },
  { char: '🤗', name: 'hugging face hug' },
  { char: '🤝', name: 'handshake deal' },
  { char: '👍', name: 'thumbs up yes ok' },
  { char: '👎', name: 'thumbs down no' },
  { char: '👏', name: 'clapping hands applause' },
  { char: '🙌', name: 'raising hands celebrate' },
  { char: '🙏', name: 'folded hands please thanks' },
  { char: '👋', name: 'waving hand hello hi bye' },
  { char: '💪', name: 'flexed biceps strong' },
  { char: '👀', name: 'eyes look' },
  { char: '❤️', name: 'red heart love' },
  { char: '🧡', name: 'orange heart' },
  { char: '💛', name: 'yellow heart' },
  { char: '💚', name: 'green heart' },
  { char: '💙', name: 'blue heart' },
  { char: '💜', name: 'purple heart' },
  { char: '🖤', name: 'black heart' },
  { char: '💔', name: 'broken heart' },
  { char: '✨', name: 'sparkles magic' },
  { char: '🎉', name: 'party popper celebrate' },
  { char: '🔥', name: 'fire hot' },
  { char: '🌟', name: 'glowing star' },
  { char: '✅', name: 'check mark done yes' },
  { char: '❌', name: 'cross mark no wrong' },
  { char: '⚠️', name: 'warning' },
  { char: '❓', name: 'question mark' },
  { char: '❗', name: 'exclamation mark' },
  { char: '💯', name: 'hundred points' },
  { char: '☕', name: 'hot beverage coffee tea' },
  { char: '🍕', name: 'pizza food' },
  { char: '🍔', name: 'hamburger food' },
  { char: '🍎', name: 'red apple fruit' },
  { char: '🎂', name: 'birthday cake' },
  { char: '🍻', name: 'clinking beer mugs cheers' },
  { char: '⚽', name: 'soccer ball sport' },
  { char: '🏀', name: 'basketball sport' },
  { char: '🎮', name: 'video game controller' },
  { char: '🎵', name: 'musical note music' },
  { char: '📷', name: 'camera photo' },
  { char: '💻', name: 'laptop computer' },
  { char: '📱', name: 'mobile phone' },
  { char: '💡', name: 'light bulb idea' },
  { char: '📌', name: 'pushpin pin' },
  { char: '📎', name: 'paperclip' },
  { char: '✈️', name: 'airplane travel' },
  { char: '🚗', name: 'automobile car' },
  { char: '🏠', name: 'house home' },
  { char: '🌳', name: 'deciduous tree' },
  { char: '🌞', name: 'sun with face' },
  { char: '🌙', name: 'crescent moon night' },
  { char: '⛅', name: 'sun behind cloud' },
  { char: '🌧️', name: 'cloud with rain' },
  { char: '❄️', name: 'snowflake cold' },
  { char: '🌈', name: 'rainbow' },
  { char: '🐶', name: 'dog face puppy' },
  { char: '🐱', name: 'cat face kitten' },
  { char: '🌸', name: 'cherry blossom flower' },
  { char: '🎁', name: 'wrapped gift present' },
  { char: '🏆', name: 'trophy win' },
  { char: '🎯', name: 'direct hit target' },
  { char: '🚀', name: 'rocket launch' },
  { char: '👌', name: 'ok hand' },
  { char: '🤞', name: 'crossed fingers luck' },
  { char: '💬', name: 'speech balloon message' },
  { char: '⏰', name: 'alarm clock time' },
  { char: '📅', name: 'calendar date' },
  { char: '📍', name: 'round pushpin location' },
  { char: '🔒', name: 'locked lock secure' },
  { char: '🔑', name: 'key' },
  { char: '💤', name: 'zzz sleep' },
  { char: '🤷', name: 'person shrugging' },
  { char: '🤦', name: 'person facepalming' },
  { char: '🙋', name: 'person raising hand' },
  { char: '🫶', name: 'heart hands' },
  { char: '😋', name: 'face savoring food yum' },
  { char: '🤩', name: 'star struck excited' },
  { char: '🥳', name: 'partying face' },
  { char: '😇', name: 'smiling face with halo' },
  { char: '🫡', name: 'saluting face' },
]

const RECENTS_KEY = 'hci-emoji-recents'

function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((v): v is string => typeof v === 'string').slice(0, 16)
  } catch {
    return []
  }
}

function saveRecents(list: string[]): void {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, 16)))
  } catch {
    // storage unavailable
  }
}

interface EmojiPickerProps {
  onSelect: (emoji: string) => void
  onClose: () => void
}

export default function EmojiPicker({ onSelect, onClose }: EmojiPickerProps) {
  const [query, setQuery] = useState('')
  const [recents, setRecents] = useState<string[]>(() => loadRecents())
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true })
  }, [])

  const normalizedQuery = query.trim().toLowerCase()
  const results = useMemo(() => {
    if (!normalizedQuery) return EMOJI
    return EMOJI.filter((entry) =>
      entry.name.toLowerCase().includes(normalizedQuery)
    )
  }, [normalizedQuery])

  function choose(emoji: string) {
    const next = [emoji, ...recents.filter((item) => item !== emoji)].slice(0, 16)
    setRecents(next)
    saveRecents(next)
    onSelect(emoji)
  }

  return (
    <div
      className={styles.popover}
      role="dialog"
      aria-label="Emoji picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className={styles.searchWrap}>
        <label htmlFor="emoji-search" className="sr-only">
          Search emoji
        </label>
        <input
          ref={searchRef}
          id="emoji-search"
          type="search"
          className={styles.search}
          placeholder="Search emoji"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className={styles.body}>
        {!normalizedQuery && recents.length > 0 && (
          <section aria-label="Recent emoji">
            <h3 className={styles.sectionTitle}>Recent</h3>
            <div className={styles.grid}>
              {recents.map((emoji) => {
                const entry = EMOJI.find((item) => item.char === emoji)
                return (
                  <button
                    key={`recent-${emoji}`}
                    type="button"
                    className={styles.emojiButton}
                    aria-label={entry ? `${entry.name}` : emoji}
                    onClick={() => choose(emoji)}
                  >
                    <span aria-hidden="true">{emoji}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {results.length > 0 ? (
          <section aria-label={normalizedQuery ? 'Search results' : 'All emoji'}>
            {!normalizedQuery && (
              <h3 className={styles.sectionTitle}>Smileys & people</h3>
            )}
            <div className={styles.grid}>
              {results.map((entry) => (
                <button
                  key={`${entry.char}-${entry.name}`}
                  type="button"
                  className={styles.emojiButton}
                  aria-label={entry.name}
                  title={entry.name}
                  onClick={() => choose(entry.char)}
                >
                  <span aria-hidden="true">{entry.char}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <p className={styles.empty}>
            No emoji match “{query.trim()}”. Try a word like “smile” or “heart”.
          </p>
        )}
      </div>
    </div>
  )
}
