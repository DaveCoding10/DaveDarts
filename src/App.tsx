import { HashRouter, Route, Routes } from 'react-router-dom'
import { ComingSoon, MatchSoon, TournamentSoon } from './screens/ComingSoon'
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
              element={<ComingSoon title="Neues Turnier" text="Turnier anlegen mit Spielerauswahl, Losrad für die Zweier-Teams und den Einstellungen bauen wir in einem der nächsten Schritte." />}
            />
            <Route path="/turnier/:id/*" element={<TournamentPage />} />
            <Route path="/turnier/:id/live" element={<TournamentSoon />} />
            <Route path="/turnier/:id/spiel/:mid" element={<MatchSoon />} />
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
        </Routes>
      </HashRouter>
    </StoreProvider>
  )
}
