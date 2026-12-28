# Auftrag: Schnauz Go (Online-Modus) für die Stammtisch-Schnauz-App

Baue in dieser App einen Online-Modus namens **Schnauz Go**. Bisher erfasst die App nur, was am echten Tisch passiert. Mit Schnauz Go spielen wir das Kartenspiel Schnauz direkt in der App, jeder am eigenen Handy. Ergebnisse zählen in dieselbe Season, denselben Euro-Saldo und dieselben Achievements wie am Tisch.

Der Prototyp ist nur im Testmodus erreichbar. Der bestehende Offline-Modus muss jederzeit unverändert funktionieren.

## 1. Arbeitsweise

- Lies zuerst `AGENTS.md`, die dort verlangten Next.js-Dokumente in `node_modules/next/dist/docs/` (vor allem Route Handlers, Environment Variables, Data Security) und die in Abschnitt 4 genannten Dateien.
- Arbeite in den Etappen aus Abschnitt 9. Setze nur die Etappen um, die ich dir nenne, und halte an den Stopps an.
- Die Regeln in Abschnitt 3 sind verbindlich. Ergänze keine Regeln aus dem Internet; Schnauz, Schwimmen und 31 haben viele Varianten. Findest du eine Lücke, die das Spielergebnis beeinflusst, frag mich.
- Etappe fertig heißt: `npm test`, `npx tsc --noEmit`, `npm run lint` (keine neuen Fehler) und `npm run build` laufen durch, und du hast den Ablauf im Browser im Testmodus durchgespielt.
- Danach committen und auf `main` pushen (Vercel veröffentlicht automatisch). Pflege `lib/patchnotes.ts` und die Version in `package.json`: 2.1.0 für den Prototyp im Testmodus, 3.0.0 bei der Freigabe.
- Schreibe nie Testdaten in die echten Tabellen. Der lokale Dev-Server hängt an der Live-Datenbank.
- Alle Texte in der App sind deutsch, im Ton der bestehenden App.

## 2. Begriffe

| Begriff | Bedeutung | In Code und Datenbank |
|---|---|---|
| Blatt | Einmal austeilen und ausspielen, danach verliert mindestens einer ein Leben | `hand` |
| Runde | Viele Blätter, bis nur noch ein Spieler übrig ist. Um eine Runde geht der Einsatz | `rounds` (wie bisher) |
| Session | Alle Runden eines Abends | `sessions` (wie bisher) |
| Umlauf | Jeder aktive Spieler war einmal am Zug | – |
| Schwimmen | Kein Leben mehr, aber noch im Spiel. Der nächste Verlust bedeutet raus | `lives = 0` |

Am Tisch sagen wir manchmal „Runde“, wenn wir ein Blatt meinen. Im Code gilt diese Tabelle.

## 3. Spielregeln

### 3.1 Karten und Werte

- 32 Karten, bayerisches Bild: Eichel, Laub, Herz, Schellen mit je 7, 8, 9, 10, Unter, Ober, König, Ass.
- Werte: Ass 11; Zehn, Unter, Ober und König je 10; Sieben, Acht und Neun nach Augen.
- Ein Blatt auf der Hand hat 3 Karten. Es zählt der höchste zutreffende Wert:

| Kombination | Wert |
|---|---|
| Feuer: drei Asse | höchstes Blatt, siehe 3.5 |
| Schnauz: Ass und zwei Zehnerkarten einer Farbe | 31 |
| Drei Gleiche (gleicher Rang, z. B. drei Unter) | 30,5 |
| Kleine Straße: 7-8-9 einer Farbe | 28,5 |
| Sonst | höchste Summe der Karten einer Farbe |

### 3.2 Leben

- Jeder startet eine Runde mit 3 Leben. Nach dem dritten Verlust schwimmt er, beim vierten ist er raus.
- Wer raus ist, ist raus: Online gibt es **kein Wiederbeleben**. Ausgeschiedene schauen zu, bis die Runde fertig ist, und sehen dabei keine verdeckten Karten.
- Gewonnen hat, wer als Letzter übrig bleibt.

### 3.3 Austeilen und Wahl des Gebers

1. Der Server mischt und teilt automatisch aus. Jeder aktive Spieler bekommt 3 Karten, der Geber zwei verdeckte Kartenstapel zu je 3 Karten.
2. Der Geber wählt, welchen Kartenstapel er sich ansieht.
3. Er behält es, oder er legt es offen in die Mitte.
   - Behält er ihn, kommt der andere Kartenstapel offen in die Mitte.
   - Legt er ihn in die Mitte, ist der andere, ungesehene Kartenstapel seine Hand. Zurück kann er nicht.
4. Der Spieler links vom Geber (im Uhrzeigersinn der Nächste) beginnt.

Geber:
- Der erste Geber einer Runde wird wie bisher bestimmt: wer in der vorigen Runde als Erster ausgeschieden ist. Vor der allerersten Runde am Online-Tisch beginnt, wer den Tisch geöffnet hat.
- Innerhalb der Runde wandert der Geber nach jedem Blatt im Uhrzeigersinn zum nächsten aktiven Spieler.

### 3.4 Der Zug

Wer dran ist, macht genau eines davon:

- **Eine Karte tauschen:** eine Handkarte gegen eine Karte der Mitte.
- **Alle drei tauschen:** die ganze Hand gegen die ganze Mitte. Zwei Karten tauschen ist nicht erlaubt.
- **Schieben:** nichts tun. Jeder darf das nur einmal pro Blatt.
- **Klopfen:** statt eines Zugs, erst ab dem zweiten Umlauf, also wenn man in diesem Blatt schon einmal dran war.

Weitere Regeln:
- „Was liegt, des bappt“: Ein bestätigter Zug lässt sich nicht zurücknehmen. Die Oberfläche braucht deshalb eine klare Auswahl vor dem Bestätigen.
- Schieben alle aktiven Spieler direkt nacheinander, kommt die Mitte weg und drei neue Karten vom Stapel liegen offen da. Der Nächste ist normal dran. Das verbrauchte Schieben kommt dadurch nicht zurück. Alte Karten werden nicht neu eingemischt.
- Nach dem Klopfen hat jeder andere aktive Spieler genau einen letzten Zug: eine Karte tauschen, alle drei tauschen oder die Hand behalten. Behalten geht hier immer, auch wenn das Schieben verbraucht ist. Danach wird aufgedeckt.

### 3.5 Ende eines Blatts

| Ende | Wer verliert ein Leben? |
|---|---|
| Nach Klopfen und letzten Zügen wird aufgedeckt | Der mit den wenigsten Punkten; bei Gleichstand alle Letzten |
| Schnauz (31) | Blatt sofort zu Ende. Der mit den wenigsten Punkten; bei Gleichstand alle Letzten |
| Feuer (drei Asse) | Blatt sofort zu Ende. Alle anderen aktiven Spieler |

- Schnauz und Feuer werden automatisch erkannt und offen hingelegt. Das gilt nach jedem Tausch, auch in der letzten Zugrunde nach dem Klopfen.
- Hat jemand Schnauz oder Feuer schon nach dem Austeilen, endet das Blatt, sobald der Geber gewählt hat. Liegen Feuer und Schnauz gleichzeitig vor, gilt Feuer.
- Der Klopfer hat keinen Sonderstatus. Ist er Letzter, verliert er wie jeder andere ein Leben.
- Würden durch ein Blatt alle verbliebenen Spieler gleichzeitig ausscheiden, verliert niemand ein Leben. Dasselbe Blatt wird unter ihnen mit demselben Geber neu ausgeteilt.
- Am Ende eines Blatts sehen alle die Hände aller aktiven Spieler, die Punkte und wer ein Leben verliert.

### 3.6 Was online entfällt

Strafen für Vergeben, unvorsichtiges Austeilen, Hinweise, heruntergefallene oder beschädigte Karten und „in die Hand nehmen“ gibt es online nicht. Das Regelwerk unter „Regeln“ bleibt unverändert. Es ist frei bearbeitbarer Text und steuert Schnauz Go nicht.

### 3.7 Annahmen

Diese Punkte sind Festlegungen für Lücken im Regelwerk. Halte sie zentral in `lib/go/rules.ts`, damit sie leicht änderbar sind:

- Scheiden in einem Blatt mehrere gleichzeitig als Erste aus, gilt als „Erster raus“, wer vom Geber aus im Uhrzeigersinn zuerst sitzt. Die App erlaubt nur einen pro Runde.
- Alle drei Karten der Mitte darf man auch nehmen, wenn sie Schnauz oder Feuer ergeben. Das Blatt endet dann sofort.
## 4. Bestehende App

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Supabase, Vercel. Kein Login, alle bisherigen Tabellen sind für `anon` offen.

| Datei | Warum wichtig |
|---|---|
| `hooks/useSession.ts` | Offline-Ablauf. `endRound` zeigt, welche Felder ein Rundenergebnis braucht |
| `lib/game-logic.ts` | `calculateBalances` für den Saldo |
| `lib/stats.ts`, `lib/milestones.ts`, `lib/effects.ts` | Statistik, Meilensteine, Effekte; alles aus den Runden abgeleitet |
| `app/(app)/spiel/page.tsx` | Aufbau der Spielseite, Einsatzstufen `STAKE_OPTIONS`, bildschirmhohes Layout |
| `components/ui/GameTable.tsx` | Waldtisch (`ACTIVE_BG` in `lib/table-scene.ts`, zurzeit `/table-season4-winter.webp`), vermessene Sitze `ACTIVE_SEATS`, `layoutActive()` |
| `components/ui/RoundResultModal.tsx`, `GameEffects.tsx`, `RoundEffects.tsx`, `lib/feedback.ts` | Siegerbildschirm, Animationen, Sounds |
| `lib/supabase/client.ts`, `lib/supabase/testdb.ts` | Testmodus: lokale Datenbank im Browser, Realtime abgeschaltet |

Bekannte Fallen:
- **Profilbilder sind Base64 (ca. 50 KB).** Nie in Spielstand, API-Antworten oder Joins aufnehmen. Immer `loadPlayers` / `loadPlayerMap` nutzen.
- **`useSession` öffnet jede Session mit `status = 'active'`.** Eine Online-Session darf dort nie auftauchen, auch nicht bei einem Handy mit veraltetem App-Stand.
- **1000-Zeilen-Grenze.** `computeHeadToHead` und `computeBalanceTimeline` in `lib/stats.ts` laden ohne Blättern. `round_players` hat schon über 800 Zeilen. Stelle beide vor der Freigabe auf `fetchAll` / `fetchByIds` um.
- **Code geht vor der Migration live.** Ich führe SQL von Hand aus. Jede Änderung an bestehenden Seiten muss auch ohne die neue Spalte funktionieren.

## 5. Architektur

### 5.1 Spiellogik (`lib/go/`)

Reines TypeScript ohne React, Supabase, DOM oder Systemuhr. Dasselbe Modul läuft im Browser (Teststufe 1), auf dem Server und in den Tests.

- `cards.ts`: Karten, Werte, Bewertung.
- `rules.ts`: Konstanten und Annahmen.
- `engine.ts`: `createRound(...)`, `legalActions(state, playerId)`, `applyAction(state, action, ctx)` → neuer Zustand und Ereignisliste. Unerlaubte Aktionen ergeben einen typisierten Fehler. Zufall und Uhrzeit kommen von außen über `ctx`.
- `view.ts`: `viewFor(state, playerId | null)` liefert nur, was dieser Spieler sehen darf. Fremde Hände, Stapel und verdeckte Geberpäckchen fehlen ganz, gemeldet wird höchstens die Anzahl. Auch Ereignisse laufen durch diesen Filter.
- `bots.ts`: Bots entscheiden nur anhand von `viewFor`, nie mit dem vollen Zustand.
- `record.ts`: macht aus einer fertigen Runde die Zeilen für `rounds`, `round_players` und `round_fires`.

Mischen: Fisher-Yates mit `crypto.getRandomValues` ohne Modulo-Verzerrung, in Tests mit festem Startwert.

### 5.2 Server als Schiedsrichter

- Route Handler unter `app/api/go/`. Der Client schickt nur Absichten („tausche Handkarte 2 gegen Mittelkarte 1“). Der Server prüft, rechnet und speichert.
- `lib/supabase/admin.ts` mit `import 'server-only'` nutzt `SUPABASE_SERVICE_ROLE_KEY`. Der Schlüssel darf nie im Client-Bundle landen und nie ein `NEXT_PUBLIC_` bekommen. Fehlt er, zeigt Schnauz Go eine verständliche Meldung, der Rest der App läuft normal weiter.
- Jeder Tisch hat eine Versionsnummer. Gespeichert wird nur, wenn die gelesene Version noch aktuell ist, sonst neu laden und neu prüfen. Jede Aktion trägt eine ID, damit doppeltes Tippen oder ein wiederholter Request nur einmal zählt.
- Nach jeder Änderung schickt der Server per Supabase Realtime Broadcast nur Tisch-ID und Version. Die Clients holen sich daraufhin ihre eigene Sicht über die API. Karten gehen nie über den Realtime-Kanal.
- Rückfallebene: ohne Realtime-Verbindung alle 3 Sekunden abfragen. Beim Zurückkehren in die App (`visibilitychange`, `online`) sofort neu laden.

### 5.3 Zugzeit ohne Dauerprozess

Vercel-Funktionen laufen nicht dauerhaft. Deshalb:

- Die Frist steht als Zeitpunkt im Spielstand: 30 Sekunden pro Zug und ebenso für die Wahl des Gebers. Nach einem Blatt gibt es eine kurze Pause zum Anschauen der Karten.
- Ist die Frist vorbei, meldet sich irgendein Client am Tisch. Der Server prüft mit seiner eigenen Uhr und führt den automatischen Zug aus. Der Countdown richtet sich nach der Serverzeit, nicht nach der Handyuhr.
- Automatischer Zug: schieben, wenn noch erlaubt, sonst klopfen, nach einem Klopfen die Hand behalten. Hat der Geber noch keinen Kartenstapel gewählt, nimmt der Server den ersten. Er behält den angesehenen.
- Wer dreimal in Folge die Zeit überschreitet, gilt als abwesend. Seine Züge laufen dann nach 5 Sekunden automatisch, bis er zurück ist. Zurückkommen geht jederzeit.
- Ist 30 Minuten niemand mehr da, wird die laufende Runde ohne Wertung abgebrochen.

### 5.4 Datenbank

Eine Migration in `supabase/migrations/`, additiv und mehrfach ausführbar wie die bestehenden, mit deutschem Kopfkommentar:

- `go_tables`: Zustand (JSON), Version, `is_test`, Status, Einsatz, Session, Zeitstempel.
- `go_seats`: Tisch, Spieler, Sitz, Bot ja/nein, zuletzt gesehen.
- `go_player_pins`: Spieler, `is_test`, PIN-Hash, Fehlversuche, Sperre bis, Hash des Tokens. Das Token hängt am Profil statt am Sitz, damit ein Gerät auch am nächsten Tisch nicht erneut nach der PIN fragt.
- `go_messages`: Chat und Emojis je Tisch.
- `sessions.mode`: Text, Standard `'offline'`, erlaubt `'offline'` und `'online'`.
- `rounds.go_round_id`: eindeutig, damit eine Online-Runde nie doppelt gezählt wird.
- Funktion `go_record_round(...)`, die ein Ergebnis in einer Transaktion schreibt.

Alle `go_`-Tabellen: RLS an, keine Policy, zusätzlich `REVOKE ALL` für `anon` und `authenticated`, nicht in der Realtime-Publikation. `go_record_round` darf nur `service_role` ausführen.

### 5.5 Profil und PIN

- Zum Hinsetzen wählt man sein bestehendes Spielerprofil und gibt eine vierstellige PIN ein. Beim ersten Mal legt man sie fest.
- Die PIN liegt nur als gesalzener Hash (`scrypt`) in `go_player_pins`, nie in der offenen Tabelle `players`. Nach 5 Fehlversuchen 15 Minuten Sperre, vom Server erzwungen.
- Danach bekommt das Gerät ein zufälliges Token und fragt nicht mehr nach. Im normalen Betrieb liegt es in `localStorage`, im Testmodus in `sessionStorage`, damit mehrere Tabs verschiedene Spieler sein können. Es wird im Header geschickt, nie in der URL.
- Ein Profil kann nur einmal am Tisch sitzen. Meldet es sich auf einem zweiten Gerät an, übernimmt dieses.
- PIN zurücksetzen: in den Einstellungen mit einem Admin-Code aus der Servervariable `GO_ADMIN_CODE`.

## 6. Bedienung und Aussehen

- **Einstieg:** Button „Schnauz Go“ auf der Seite „Spiel“, führt zu `/go`. Sichtbar nur im Testmodus.
- **Lobby:** Tisch öffnen oder dazusetzen, Profil wählen, PIN, freien Platz antippen. 2 bis 8 Spieler, zunächst ein offener Tisch. Wer den Tisch öffnet, wählt den Einsatz aus denselben Stufen wie offline und startet die Runde. Geht er, übernimmt der Nächste im Uhrzeigersinn. Ein- und Aussteigen geht zwischen den Runden.
- **Tisch:** Waldtisch der aktuellen Season mit den vermessenen Baumstümpfen aus `GameTable.tsx`. Hole gemeinsame Konstanten und Layout-Funktionen in ein eigenes Modul, statt sie zu kopieren. Offline darf sich dadurch optisch nichts ändern.
  - Jeder sieht sich selbst vorne unten, die anderen im Uhrzeigersinn um den Tisch.
  - Die Mitte liegt auf der vorderen Hälfte der Holzplatte, die Bierflaschen stehen hinten. Der Gewinn-Zähler braucht dafür einen anderen Platz.
  - Pro Spieler sichtbar: Profilbild, Name, Leben, „schwimmt“, Geber, wer dran ist (mit Countdown), geklopft, geschoben, abwesend, ausgeschieden.
- **Eigene Hand:** als Fächer vor mir am unteren Rand, mit aktuellem Punktwert. Tauschen: Handkarte und Mittelkarte antippen, in beliebiger Reihenfolge; der zweite Tipp spielt sofort. „Alle tauschen“, „Schieben“ und „Klopfen“ spielen ebenfalls sofort, einen Bestätigungsknopf gibt es nicht. Unerlaubtes ist grau und erklärt sich beim Antippen.
- **Karten:** Bilder unseres eigenen bayerischen Schafkopfblatts samt Rückseite, vom User gescannt, zugeschnitten mit `scripts/cut-cards.mjs` nach `public/cards/`. Sie werden ohne Zusatzschild gezeigt, auch in der Übersicht nach einem Blatt. Leben sind kleine Herzen. Aktive Mitspieler halten einen kleinen Fächer aus drei Kartenrückseiten hinter dem Profilbild; Ausgeschiedene sind grau mit rotem Stempel „RAUS“, das Gesicht bleibt erkennbar.
- **Tischaufbau:** Holztisch über fast den ganzen Bildschirm (`components/go/GoScene.tsx`, Holz aus `scripts/draw-table.mjs`), aus der Sicht vom eigenen Platz. Die Mitspieler sitzen im Bogen um die hintere Tischkante, die drei Karten der Mitte liegen groß davor (`lib/go/table-layout.ts`). Das Waldbild gibt es nur noch am Offline-Tisch.
- **Aktionen im Fokus:** Eine farbige Leiste direkt unter dem Tisch nennt den letzten Zug (wer und was) und bleibt bis zum nächsten stehen. Bin ich dran, steht dort „Du bist dran!“ mit Uhr, der letzte Zug darunter als farbiges Schild. Über dem Tisch steht nichts. Welche Karten getauscht wurden, wird weder angesagt noch markiert: Man sieht sie nur wandern und muss selbst aufpassen. Jede Zugart hat eine feste Farbe, gleich auf Knopf, Leiste und Schild am Platz (`components/go/moves.tsx`).
- **Schnauz und Feuer** werden nicht auf die Hand genommen: Der Spieler wirft seine Karten offen in die Mitte, für alle sofort sichtbar. Hat eine Karte aus der Mitte gefehlt, liegen die zwei Handkarten links („auf der Hand“), die fehlende kommt golden dazu („aus der Mitte“).
- **Wortwahl:** „Kartenstapel“, nicht „Päckchen“.
- **Animationen:** austeilen, tauschen, schieben, klopfen (Holzklopfen), aufdecken, Leben verlieren. Vorhandene Effekte weiterverwenden: Feuer, Grabstein beim Ausscheiden, Finale-Duell, Siegerbildschirm mit Song und Münzregen. Die Schalter für Animationen, Sound und Vibration gelten auch hier.
- **Siegerbildschirm:** `RoundResultModal` ohne „Runde wieder öffnen“.
- **Chat:** Emoji-Leiste mit 8 Emojis, die kurz über dem Spieler erscheinen, und Textchat (höchstens 200 Zeichen, als reiner Text dargestellt, mit Ungelesen-Punkt). Beides läuft über den Server mit Token und einfacher Mengenbegrenzung. Beim Schließen des Tisches wird der Chat gelöscht.
- **Platz:** Alles passt ohne Scrollen auf 360 × 640 und auch mit 8 Spielern. Ein Neuladen führt genau zum aktuellen Stand zurück.

## 7. Statistik

- Eine Online-Runde wird erst nach ihrem Ende gespeichert, einmal und vollständig, mit denselben Feldern wie `endRound`:
  - Saldo über `calculateBalances`, Sieger, `player_count`, `stake`, Start und Ende.
  - `was_first_eliminated` bei genau einem Spieler. `reached_final` wie offline: beim Sieger und bei beiden, sobald durch ein Ausscheiden nur noch zwei übrig sind. Startet die Runde schon zu zweit, bekommt es nur der Sieger.
  - Je Feuer eine Zeile in `round_fires`. `was_revived = false`, `revives_given = 0`.
- Pro geöffnetem Tisch gibt es eine Session mit `mode = 'online'` in der aktiven Season. Sie entsteht mit der ersten fertigen Runde und wird sofort mit `status = 'completed'` angelegt; `ended_at` wandert mit jeder Runde mit. So kann sie den Offline-Tisch nie übernehmen.
- Ohne aktive Season lässt sich keine echte Runde starten.
- Die Suche nach dem ersten Geber in `useSession.startSession` berücksichtigt nur Offline-Runden.
- Die Statistik bekommt einen Filter „Alle / Am Tisch / Online“, Standard „Alle“. Der Filter muss in die `memo`-Schlüssel von `lib/stats.ts`. Der Saldovortrag (`round_number = 0`) zählt zu „Am Tisch“.
- In der Session-Übersicht sind Online-Sessions gekennzeichnet.
- Siegesserien, Noob-Schild, Regenwolke, First Blood und Meilensteine funktionieren online wie offline.

## 8. Testmodus und Tests

### 8.1 Absicherung

`GO_LIVE_ENABLED = false` in `lib/go/config.ts`. Solange das so ist, nimmt der Server nur Tische mit `is_test = true` an. Test-Tische rufen `go_record_round` nie auf. Den Button nur zu verstecken reicht nicht.

### 8.2 Teststufe 1: allein gegen Bots

- Läuft komplett im Browser, ohne Server und ohne Migration.
- Ich wähle mein Profil und 1 bis 7 Bots. Die Bots spielen unter den übrigen echten Profilen und sind mit „Bot“ gekennzeichnet. Lege dafür keine neuen Spieler an.
- Zwei Stärken: einfach (zufällige erlaubte Züge) und normal (verbessert das eigene Blatt, klopft bei gutem Wert).
- Tempo normal oder Turbo, dazu „Runde automatisch zu Ende spielen“.
- Das Ergebnis geht über `record.ts` in die lokale Test-Datenbank, sodass ich Statistik und Saldo im Testmodus prüfen kann.
- Testpanel mit Situationen auf Knopfdruck:
  - Feuer und Schnauz beim Austeilen und durch Tausch
  - Gleichstand auf dem letzten Platz
  - alle Verbliebenen würden ausscheiden
  - zwei scheiden gleichzeitig als Erste aus
  - alle schieben
  - ich bin Geber
  - Finale zu zweit
  - Tisch mit 8 Spielern
  - Zeit läuft ab

### 8.3 Teststufe 2: mehrere Geräte

- Läuft über den echten Server mit `is_test = true`. Ich öffne mehrere Tabs oder Handys als verschiedene Spieler, leere Plätze füllen Bots auf dem Server.
- Der Testmodus-Client schaltet Realtime ab. Lege für Schnauz Go einen eigenen Realtime-Client an, statt `createTestClient` umzubauen.
- Knöpfe zum Trennen der Verbindung und zum Löschen des Test-Tisches.
- Kleiner Pause-Knopf neben der Sekundenzahl (auch gegen Bots), bewusst ohne große Anzeige, damit der Bildschirm sichtbar bleibt: Uhr und Bots stehen still, danach geht es mit der Restzeit weiter. Jeder am Tisch darf anhalten und weiterspielen. An echten Tischen lehnt der Server das ab.

### 8.4 Automatische Tests

Im bestehenden Stil unter `tests/`, ohne neue Pakete:

- Jede Regel aus Abschnitt 3 hat mindestens einen Test, jede Zeile der Tabellen in 3.1 und 3.5 einen eigenen.
- Simulation: für 2 bis 8 Spieler je 1.000 komplette Runden mit Bots. Nach jeder Aktion gilt:
  - genau 32 verschiedene Karten im Spiel; nach der Wahl des Gebers haben jede Hand und die Mitte 3 Karten
  - der Spieler am Zug hat immer mindestens eine erlaubte Aktion
  - jede Runde endet mit genau einem Sieger, die Salden ergeben zusammen 0
- Geheimhaltung: Keine Sicht enthält eine Karte, die dieser Spieler nicht kennen darf. Geprüft über das serialisierte JSON jeder Sicht, auch der Ereignisse.
- `record.ts` erzeugt dieselben Felder wie der Offline-Modus.
- Ab Etappe 3: doppelte Aktion, veraltete Version, fremdes Token, Zug außer der Reihe, zu früher Fristablauf, PIN-Sperre. Die Kernlogik dafür so schneiden, dass sie ohne echte Datenbank testbar ist.

## 9. Etappen

**Etappe 1: Spiellogik.** `lib/go/` mit Bots und allen Tests aus 8.4, noch ohne Oberfläche.
Fertig, wenn alle Regeln getestet sind und die Simulation fehlerfrei läuft.

**Etappe 2: Spielbar gegen Bots.** Oberfläche nach Abschnitt 6 und Teststufe 1, noch ohne PIN, Chat und Server.
Fertig, wenn ich im Testmodus auf dem Handy eine komplette Runde gegen Bots spielen kann und jede Situation im Testpanel funktioniert.
**Stopp:** Ich spiele Probe und prüfe Regeln und Bedienung.

**Etappe 3: Server und Datenbank.** Migration, Route Handler, PIN, Zugzeit, `go_record_round`.
**Stopp vor dem ersten Servertest:** Gib mir eine Schritt-für-Schritt-Anleitung, um das SQL auszuführen und `SUPABASE_SERVICE_ROLE_KEY` und `GO_ADMIN_CODE` in `.env.local` und Vercel einzutragen. Ich trage die Werte selbst ein. Bitte nie darum, sie im Chat zu nennen, und gib sie nicht aus.
Prüfe danach mit dem öffentlichen `anon`-Schlüssel nur lesend, dass alle `go_`-Tabellen gesperrt sind.

**Stand Etappe 3 (22.12.2026):** Fertig, SQL ausgeführt, eine komplette Test-Runde gegen die echte Datenbank gespielt. Aufbau in `lib/go/server/`: `table.ts` (reine Tischlogik), `service.ts` (Schiedsrichter mit Versionsprüfung), `store.ts` (Speicher-Schnittstelle) mit `supabase-store.ts` und `memory-store.ts`. Einrichtung: `docs/schnauz-go-einrichten.md`. Festlegungen: Wer 90 Sekunden nichts von sich hören lässt, gilt als offline, spielt in der nächsten Runde nicht mit und gibt die Tischführung ab. Nach einem Blatt geht es sofort weiter, wenn alle Mitspielenden getippt haben. Ein Zug zählt noch bis eine Sekunde nach Ablauf der Zeit.

**Etappe 4: Mehrere Geräte.** Realtime, Wiedereinstieg, Abwesenheit, Emojis, Textchat, Teststufe 2.
Fertig, wenn mehrere Tabs eine Runde zu Ende spielen, während einer davon getrennt wird und zurückkommt.
**Stopp:** Ich teste mit Freunden auf echten Handys.

**Stand Etappe 4 (22.12.2026):** Fertig bis auf den Test auf echten Handys. Signal über den öffentlichen Kanal `schnauz-go-test` (nur Tisch und Nummer), Nachsehen während einer Runde alle 3 Sekunden, solange andere dran sind (vorher 20: Nach einem verpassten Signal blieben die Knöpfe grau, obwohl man schon dran war). Chat und Emojis: `app/api/go/chat`, höchstens 6 in 10 Sekunden je Spieler, schreiben darf nur, wer am Tisch sitzt. Nach einer Pause wird nur der letzte Zug animiert.

**Etappe 5: Statistik und Freigabe vorbereiten.** Abschnitt 7 vollständig, inklusive Filter und der beiden Abfragen mit 1000-Zeilen-Grenze. Prüfe, dass Offline-Modus und bestehende Statistiken dieselben Zahlen zeigen wie vorher.
**Stopp:** `GO_LIVE_ENABLED` stellst du erst auf mein ausdrückliches Wort um. Dann ist Schnauz Go auch ohne Testmodus sichtbar, Bots und Testpanel bleiben im Testmodus.

**Stand Etappe 5 (22.12.2026):** Vorbereitet, `GO_LIVE_ENABLED` ist `false`. Filter auf der Statistikseite (Profil und Rückblick zählen immer alles), Kennzeichnung der Sessions, erster Geber nur aus Runden am Tisch, Abfragen über 1000 Zeilen. Alle Kennzahlen vorher und nachher verglichen: identisch. Zur Freigabe: `GO_LIVE_ENABLED = true`, Version 3.0.0 mit Patch Note, danach die erste echte Runde gemeinsam prüfen (der echte Modus ist nur durch automatische Tests abgedeckt).

Nach jeder Etappe: Sag mir kurz, was jetzt geht, wie ich es ausprobiere, was offen ist und welche Annahmen du getroffen hast.
