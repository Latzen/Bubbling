# Bubbling (Web)

Neubau des Android-Spiels Bubbling als Web-App in TypeScript mit PixiJS.
Die alte Android-Version liegt unverändert im Hauptordner des Repositorys.

## Starten

```sh
npm install
npm run dev     # Entwicklungsserver
npm test        # Tests der Spiellogik
npm run build   # baut dist/index.html (eine einzige Datei)
```

`dist/index.html` läuft auf jedem Webserver. Alle Grafiken und Klänge werden im
Browser erzeugt, es gibt keine Bild- oder Audiodateien.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `src/game` | Regeln, Levelkurve, Welten und Spiellogik, ohne Grafik und DOM |
| `src/render` | Spielfeld, Formen und Animationen (PixiJS) |
| `src/audio` | Klänge (Web Audio) |
| `src/main.ts` | Menüs, Anzeige und Eingabe |

## Modi

- **Abenteuer:** die Levelkurve des Originals, dazu fünf Welten. Ab Welt 2 kommt
  je Welt eine besondere Blase dazu: Zeit, Eis, Bombe, Joker.
- **Merk-Modus:** Die Folge wird verdeckt, die Uhr steht beim Einprägen.
- **Tagesherausforderung:** 20 Folgen, aus dem Datum erzeugt und damit für alle gleich.
- **Klassisch:** ohne besondere Blasen.

## Abweichungen vom Original

- Der Serienbonus (ohne Obergrenze) ist jetzt die Combo: +0,25 je perfekter Folge,
  höchstens ×3. "Gut" hält die Combo, langsam oder ein Fehler beendet sie.
- Behoben: Die Uhr läuft nicht mehr im Hintergrund weiter, getroffen wird die
  nächstliegende Form, und Gelb kommt nicht mehr doppelt vor.
- Noch nicht übernommen: Online-Bestenliste und Erfolge (bräuchten einen Dienst).

Bestwerte und Statistik werden nur im Browser gespeichert.
