import { useState } from 'react'
import { Icon } from './Icon'

const KEY = 'davedarts:app-tipp'

/** Nur in Safari auf iPad/iPhone, solange die Seite nicht als App vom Home-Bildschirm läuft */
function wanted(): boolean {
  try {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone
    return standalone === false && localStorage.getItem(KEY) !== 'weg'
  } catch {
    return false
  }
}

/** Tipp: DaveDarts als App auf den Home-Bildschirm legen (Vollbild, startet auch ohne Internet) */
export function InstallHint() {
  const [show, setShow] = useState(wanted)
  if (!show) return null
  const close = () => {
    try {
      localStorage.setItem(KEY, 'weg')
    } catch {
      // privates Surfen: dann eben nur bis zum Neuladen weg
    }
    setShow(false)
  }
  return (
    <aside className="install-hint" aria-label="Tipp: als App installieren">
      <Icon name="info" size={20} />
      <p>
        <strong>DaveDarts als App auf den Home-Bildschirm legen:</strong> In Safari auf <span className="install-share">Teilen</span> tippen, dann „Zum Home-Bildschirm“. Dann startet es im Vollbild und auch
        ohne Internet. In der App einmal neu anmelden – sie merkt sich das getrennt von Safari.
      </p>
      <button type="button" className="install-close" onClick={close} aria-label="Tipp ausblenden">
        <Icon name="close" size={16} strokeWidth={2.5} />
      </button>
    </aside>
  )
}
