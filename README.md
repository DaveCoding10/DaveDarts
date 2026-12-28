# DaveDarts

Web-App für Dart-Turniere unter Freunden: Losrad, Eingabe am Board, Live-Übersicht für den Fernseher, Turnierbaum, Spielerfotos und Statistiken über alle Turniere.

**Die App:** https://davecoding10.github.io/DaveDarts/

Alle Geräte, die die Adresse öffnen, sehen dieselben Turniere – live über Firebase. Zuschauen geht ohne Anmeldung, eintragen nur angemeldet. Auf dem iPad über „Teilen → Zum Home-Bildschirm“ als App ablegen; sie startet dann auch ohne Internet, Würfe werden nachgereicht.

## Einrichten (einmalig)

1. **GitHub Pages:** Settings → Pages → Source: „GitHub Actions“. Danach geht jeder Push auf `main` automatisch online (Workflow `Deploy`).
2. **Firestore-Regeln:** Firebase-Konsole → Firestore → Regeln: den Inhalt von [`firestore.rules`](firestore.rules) übernehmen und in `isOrganizer()` die E-Mail-Adressen der Veranstalter eintragen.
3. **Anmeldung:** Firebase-Konsole → Authentication → Nutzer mit E-Mail und Passwort für die Veranstalter anlegen.

Die Firebase-Konfiguration steht in [`src/firebase-config.ts`](src/firebase-config.ts) (sie ist nicht geheim, geschützt wird über die Regeln).

## Entwickeln

```bash
npm install
npm test
npm run dev
```

`VITE_LOCAL_ONLY=1 npm run dev` speichert alles nur im Browser – zum Ausprobieren ohne Firebase.

Die Spiel- und Turnierlogik (`src/domain/`) und der Speicher (`src/store/`) stammen aus der ersten Version (Repository DartTournament, Zweig `app-v1`) und arbeiten mit denselben Turnierdaten.
