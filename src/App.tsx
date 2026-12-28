import { HashRouter, Route, Routes } from 'react-router-dom'
import { ComingSoon } from './screens/ComingSoon'
import { LivePage } from './screens/live/LivePage'
import { MatchPage } from './screens/match/MatchPage'
import { NewTournamentPage } from './screens/new/NewTournamentPage'
import { LoginPage } from './screens/LoginPage'
import { TournamentsPage } from './screens/TournamentsPage'
import { TournamentPage } from './screens/tournament/TournamentPage'
import { StoreProvider } from './store/StoreContext'
import { AppShell } from './ui/AppShell'
import { UpdateBanner } from './ui/UpdateBanner'

export default function App() {
  return (
    <StoreProvider>
      <UpdateBanner />
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<TournamentsPage />} />
            <Route path="/anmelden" element={<LoginPage />} />
            <Route
              path="/neu"
              element={<NewTournamentPage />}
            />
            <Route path="/turnier/:id/*" element={<TournamentPage />} />
            <Route
              path="/statistiken"
              element={<ComingSoon title="Statistiken" text="Hier kommen die Statistiken über alle Turniere: Averages, Höchstwerte, Checkouts und Bestenlisten." />}
            />
            <Route
              path="/spieler"
              element={<ComingSoon title="Spieler" text="Hier kommt die Spielerverwaltung: alle Spieler mit Foto, damit sie im Turnier und in der Live-Übersicht mit Bild erscheinen." />}
            />
            <Route path="*" element={<ComingSoon title="Nicht gefunden" text="Diese Seite gibt es nicht." />} />
          </Route>
          {/* Der Spielbildschirm hat eine eigene Kopfzeile – ohne Hauptmenü, damit am Board alles Platz hat */}
          <Route path="/turnier/:id/spiel/:mid" element={<MatchPage />} />
          {/* Die Live-Übersicht füllt den ganzen Bildschirm – für den Fernseher */}
          <Route path="/turnier/:id/live" element={<LivePage />} />
        </Routes>
      </HashRouter>
    </StoreProvider>
  )
}
