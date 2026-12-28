import { useState } from 'react'
import {
  setThemePreference,
  type ThemePreference,
} from '../../lib/theme'
import { useThemePreference } from '../../lib/hooks'
import styles from './Settings.module.css'

const OPTIONS: Array<{
  value: ThemePreference
  label: string
  description: string
}> = [
  {
    value: 'system',
    label: 'System',
    description: 'Match your device appearance setting',
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Bright surfaces for daytime',
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Dim surfaces for low light',
  },
]

function Swatch({ variant }: { variant: ThemePreference }) {
  const swatchClass =
    variant === 'light'
      ? styles.swatchLight
      : variant === 'dark'
        ? styles.swatchDark
        : styles.swatchSystem
  return (
    <span className={`${styles.swatch} ${swatchClass}`} aria-hidden="true">
      <span className={styles.swatchRail} />
      <span className={styles.swatchBubbleIn} />
      <span className={styles.swatchBubble} />
    </span>
  )
}

export function AppearanceSettings() {
  const preference = useThemePreference()
  const [notice, setNotice] = useState<string | null>(null)

  function choose(value: ThemePreference) {
    setThemePreference(value)
    const option = OPTIONS.find((item) => item.value === value)
    setNotice(`Saved. Appearance is set to ${option?.label ?? value}.`)
  }

  return (
    <div>
      <h3 className={styles.sectionTitle}>Appearance</h3>
      <p className={styles.sectionLead}>
        Choose how HCI Messenger looks on this device. Changes apply
        immediately.
      </p>
      <fieldset className={styles.themeGroup}>
        <legend className="sr-only">Appearance theme</legend>
        {OPTIONS.map((option) => {
          const checked = preference === option.value
          return (
            <label
              key={option.value}
              className={`${styles.themeRow} ${
                checked ? styles.themeRowChecked : ''
              }`}
            >
              <input
                type="radio"
                name="appearance-theme"
                value={option.value}
                className={styles.radio}
                checked={checked}
                onChange={() => choose(option.value)}
                aria-describedby={`appearance-${option.value}-desc`}
              />
              <span className={styles.themeText}>
                <span className={styles.themeName}>{option.label}</span>
                <span
                  id={`appearance-${option.value}-desc`}
                  className={styles.themeDesc}
                >
                  {option.description}
                </span>
              </span>
              <Swatch variant={option.value} />
            </label>
          )
        })}
      </fieldset>
      <p
        className={`${styles.savedNote} ${notice ? '' : styles.noteMuted}`}
        role="status"
      >
        {notice ?? 'Changes are saved on this device only.'}
      </p>
    </div>
  )
}
