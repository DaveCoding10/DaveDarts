import { createContext, useContext } from 'react'

export type PhotoOf = (name: string) => string | undefined

export const PhotoCtx = createContext<PhotoOf>(() => undefined)

/** Foto zu einem Spielernamen (aus der Spielerliste), sonst undefined */
export const usePhotoOf = () => useContext(PhotoCtx)
