import { useCallback, useMemo, type ReactNode } from 'react'
import { nameKey } from '../domain/tournament'
import { photoIndex } from '../lib/players'
import { usePlayers, useTournaments } from '../store/StoreContext'
import { PhotoCtx, type PhotoOf } from './photoContext'

/** Stellt die Spielerfotos überall bereit – gefunden werden sie über den Namen im Turnier. */
export function PhotoProvider({ children }: { children: ReactNode }) {
  const { players } = usePlayers()
  const tournaments = useTournaments()
  const index = useMemo(() => photoIndex(players ?? [], tournaments ?? []), [players, tournaments])
  const photoOf = useCallback<PhotoOf>((name) => (name ? index.get(nameKey(name)) : undefined), [index])
  return <PhotoCtx.Provider value={photoOf}>{children}</PhotoCtx.Provider>
}

/** Das Foto selbst: füllt seinen Rahmen, Kopf bleibt im Bild. */
export function PhotoImg({ src, className = 'photo-img' }: { src: string; className?: string }) {
  return <img className={className} src={src} alt="" draggable={false} decoding="async" />
}
