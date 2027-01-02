export type ID = string
export type Side = 0 | 1
export type InMode = 'straight' | 'double'
export type OutMode = 'double' | 'master' | 'straight'
export type Format = 'ko' | 'groups' | 'league'
export type StartRule = 'bull' | 'random' | 'first'
export type InputMode = 'visit' | 'darts'
export type TournamentMode = 'single' | 'team'

export interface Player {
  id: ID
  name: string
  /** Lostopf bei der Auslosung der Zweier-Teams (1 = stärker, 2 = schwächer) */
  pot?: number
}

/**
 * Ein Spieler in der festen Spielerliste (Seite „Spieler“), unabhängig von Turnieren.
 * Die ID ist dieselbe wie in den Turnieren, in denen er mitspielt.
 */
export interface RosterPlayer {
  id: ID
  name: string
  /** Vorschlag für die Auslosung: 1 = stärker, 2 = schwächer, 0 = ohne */
  pot?: number
  /** Foto als JPEG (data:-URL), zugeschnitten auf 4 : 5 */
  photo?: string
  /** aus der Liste genommen – alte Turniere bleiben, wie sie sind */
  hidden?: boolean
  createdAt: number
  updatedAt: number
}

/** Ein Teilnehmer im Turnier: ein Spieler (Einzel) oder ein Zweier-Team. */
export interface Participant {
  id: ID
  name: string
  playerIds: ID[]
}

export interface MatchSettings {
  startScore: number
  inMode: InMode
  outMode: OutMode
  /** Best of X Legs (pro Satz, falls mit Sätzen gespielt wird). Immer ungerade. */
  bestOfLegs: number
  /** Best of X Sätze. 1 = ohne Sätze. */
  bestOfSets: number
  /**
   * Höchstens so viele Darts pro Seite und Leg (immer ein Vielfaches von 3, also ganze Aufnahmen).
   * Danach wird ausgebullt: wer mit einem Dart näher am Bull ist, gewinnt das Leg (egal, wie viel Rest).
   * Fehlt oder 0 = ohne Limit.
   */
  maxDarts?: number
}

export interface TournamentSettings {
  format: Format
  match: MatchSettings
  thirdPlace: boolean
  groupCount: number
  /** Weiter pro Gruppe – nur bei alten Turnieren ohne koSize */
  qualifiersPerGroup: number
  /**
   * Plätze in der K.-o.-Runde nach der Gruppenphase: 4 = ab Halbfinale, 8 = ab Viertelfinale,
   * 16 = ab Achtelfinale. Wer weiterkommt, ergibt sich daraus (siehe koQualify).
   */
  koSize?: number
  /**
   * Eigene Spiellänge einzelner K.-o.-Runden: Best of X Legs – oder Sätze, wenn mit Sätzen gespielt wird.
   * Schlüssel siehe koRoundKey: 'k1' = Finale, 'k2' = Halbfinale, 'k4' = Viertelfinale, 'k8' = Achtelfinale …,
   * 'p3' = Spiel um Platz 3. Fehlt eine Runde, gilt die normale Länge aus match.
   */
  koBestOf?: Record<string, number>
  startRule: StartRule
  inputMode: InputMode
  /** Anzahl Dartscheiben (Boards), auf denen gleichzeitig gespielt wird. Fehlt bei alten Turnieren = 1. */
  boards?: number
}

/** Woher ein Platz in einem Spiel kommt. participantId null = Freilos. */
export type Source =
  | { kind: 'entry'; participantId: ID | null }
  | { kind: 'winner'; matchId: ID }
  | { kind: 'loser'; matchId: ID }
  | { kind: 'group'; groupId: ID; rank: number }
  /** der nth-beste aller Gruppen auf Platz rank (z. B. der zweitbeste Gruppendritte) */
  | { kind: 'best'; rank: number; nth: number }

export type Stage = 'group' | 'league' | 'ko' | 'third'

export interface MatchPlan {
  id: ID
  stage: Stage
  /** Runde (K.O.) bzw. Spieltag (Gruppe/Liga), ab 0. */
  round: number
  index: number
  groupId?: ID
  label: string
  a: Source
  b: Source
}

export interface Group {
  id: ID
  name: string
  participantIds: ID[]
}

export interface Tournament {
  id: ID
  name: string
  /** ISO-Datum yyyy-mm-dd */
  date: string
  mode: TournamentMode
  players: Player[]
  participants: Participant[]
  settings: TournamentSettings
  groups: Group[]
  plan: MatchPlan[]
  /** Testturnier: zählt nicht für die Statistiken über alle Turniere */
  noStats?: boolean
  createdAt: number
  updatedAt: number
}

/** Eine Aufnahme (bis zu 3 Darts). */
export interface Visit {
  /** Seite im Spiel: 0 = erster Teilnehmer, 1 = zweiter */
  s: Side
  /** Spieler, der geworfen hat */
  p: ID
  /** gezählte Punkte (0 bei Bust) */
  pts: number
  /** eingegebene / geworfene Punkte */
  th: number
  /** Anzahl geworfener Darts */
  d: number
  /** Darts auf ein Doppel (für die Doppelquote) */
  dd: number
  /** überworfen */
  b?: boolean
  /** Leg beendet (Checkout) */
  c?: boolean
  /**
   * Bull-Wurf nach dem Darts-Limit: Seite s hat das Leg gewonnen.
   * Keine echte Aufnahme (0 Darts, 0 Punkte).
   */
  bull?: boolean
  /** Einzeldarts, z. B. ["T20", "S5", "D16"] */
  ds?: string[]
}

export interface MatchState {
  id: ID
  tid: ID
  /** Wer das erste Leg beginnt; null = noch nicht festgelegt */
  startSide: Side | null
  visits: Visit[]
  /** Board, auf dem das Spiel läuft bzw. als Nächstes gespielt wird */
  board?: number | null
  /**
   * Wurfreihenfolge innerhalb der Teams für dieses Spiel, pro Seite (fehlt = Reihenfolge im Team).
   * Ein Objekt statt einer Liste von Listen, weil Firestore keine verschachtelten Listen speichert.
   */
  order?: Partial<Record<Side, ID[]>>
  updatedAt: number
}
