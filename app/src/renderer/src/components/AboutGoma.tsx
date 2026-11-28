import { useEffect, useState } from 'react'
import { Logo } from './Logo'
import { settingsLabels } from '../settingsLabels'

/** Open-source pieces named in the About card. Their full license texts ship in the app's `licenses` folder. */
export const openSourceCredits = [
  ['Electron', 'MIT'], ['React', 'MIT'], ['Base UI', 'MIT'], ['whisper.cpp', 'MIT'], ['Silero VAD', 'MIT'],
  ['Opus', 'BSD-3-Clause'], ['ical.js', 'MPL-2.0'], ['Google Sans Flex', 'OFL'], ['Noto Serif', 'OFL'], ['Material Symbols', 'Apache-2.0'],
] as const

/** Settings → About: the name, the version, the open-source licenses and the credit the Yogurt (MIT) license asks for. No outside links. */
export function AboutGoma() {
  const l = settingsLabels()
  const [version, setVersion] = useState<string>()
  useEffect(() => {
    let active = true
    void window.yogurt.updates?.status().then(s => { if (active) setVersion(s.version) }, () => {})
    return () => { active = false }
  }, [])
  return <section aria-labelledby="about-goma" data-testid="about-goma">
    <h2 id="about-goma" className="settings-section-heading">{l.sections.about}</h2>
    <div className="settings-group gs-about">
      <div className="gs-about-head">
        <Logo size={40} />
        <div>
          <p className="gs-about-name">{l.aboutName}</p>
          {version && <p className="settings-description" data-testid="about-version">{l.aboutVersion.replace('{version}', version)}</p>}
        </div>
      </div>
      <details className="gs-about-licenses">
        <summary>{l.aboutLicenses}</summary>
        <p className="settings-description">{l.aboutLicensesHint}</p>
        <ul>{openSourceCredits.map(([name, license]) => <li key={name}><span>{name}</span><span className="text-muted">{license}</span></li>)}</ul>
      </details>
      <p className="settings-description gs-about-credit" data-testid="about-credit">{l.aboutBased}</p>
    </div>
  </section>
}
