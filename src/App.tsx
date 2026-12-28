import { HashRouter, Route, Routes } from 'react-router-dom'
import { ComingSoon } from './screens/ComingSoon'
import { LivePage } from './screens/live/LivePage'
import { MatchPage } from './screens/match/MatchPage'
import { NewTournamentPage } from './screens/new/NewTournamentPage'
import { PhotoStudio } from './screens/players/PhotoStudio'
import { PlayersPage } from './screens/players/PlayersPage'
import { ProfilePage } from './screens/players/ProfilePage'
import { StatsPage } from './screens/stats/StatsPage'
import { LoginPage } from './screens/LoginPage'
import { TournamentsPage } from './screens/TournamentsPage'
import { TournamentPage } from './screens/tournament/TournamentPage'
import { StoreProvider } from './store/StoreContext'
import { AppShell } from './ui/AppShell'
import { PhotoProvider } from './ui/photos'
import { UpdateBanner } from './ui/UpdateBanner'

export default function App() {
  return (
    <StoreProvider>
      <UpdateBanner />
      <PhotoProvider>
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
            <Route path="/statistiken" element={<StatsPage />} />
            <Route path="/spieler" element={<PlayersPage />} />
            <Route path="/spieler/:id" element={<ProfilePage />} />
            <Route path="*" element={<ComingSoon title="Nicht gefunden" text="Diese Seite gibt es nicht." />} />
          </Route>
          {/* Der Spielbildschirm hat eine eigene Kopfzeile – ohne Hauptmenü, damit am Board alles Platz hat */}
          <Route path="/turnier/:id/spiel/:mid" element={<MatchPage />} />
          {/* Die Live-Übersicht füllt den ganzen Bildschirm – für den Fernseher */}
          <Route path="/turnier/:id/live" element={<LivePage />} />
          {/* Fotos am Turniertag: reihum mit der Kamera des iPads */}
          <Route path="/spieler/fotos" element={<PhotoStudio />} />
        </Routes>
      </HashRouter>
      </PhotoProvider>
    </StoreProvider>
  )
}
