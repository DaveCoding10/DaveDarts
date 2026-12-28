import type { ID, MatchState, RosterPlayer, Tournament } from '../domain/types'

export interface AuthUser {
  email: string
}

export type Unsubscribe = () => void

export interface BoardChange {
  matchId: ID
  board: number | null
}

export interface Store {
  kind: 'local' | 'firebase'
  /** true = Bearbeiten nur nach Anmeldung (Firebase-Modus) */
  requiresLogin: boolean
  subscribeTournaments(cb: (list: Tournament[]) => void): Unsubscribe
  subscribeTournament(id: ID, cb: (t: Tournament | null) => void): Unsubscribe
  subscribeMatches(tid: ID, cb: (states: Record<ID, MatchState>) => void): Unsubscribe
  /** Alle Spiele aller Turniere, gruppiert nach Turnier-ID (für Allzeit-Statistiken). */
  subscribeAllMatches(cb: (byTournament: Record<ID, Record<ID, MatchState>>) => void): Unsubscribe
  saveTournament(t: Tournament): Promise<void>
  deleteTournament(id: ID): Promise<void>
  saveMatch(m: MatchState): Promise<void>
  /** Setzt nur die Boards von Spielen – alle auf einmal (legt fehlende Dokumente an). */
  setMatchBoards(tid: ID, changes: BoardChange[]): Promise<void>
  /** Feste Spielerliste mit Fotos. Bei einem Fehler (z. B. fehlende Firestore-Regel) kommt eine leere Liste und der Fehler. */
  subscribePlayers(cb: (list: RosterPlayer[], error?: string) => void): Unsubscribe
  savePlayer(p: RosterPlayer): Promise<void>
  deletePlayer(id: ID): Promise<void>
  subscribeAuth(cb: (user: AuthUser | null) => void): Unsubscribe
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
}
