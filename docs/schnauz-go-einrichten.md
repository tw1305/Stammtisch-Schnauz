# Schnauz Go online einrichten

Einmalig nötig, bevor der Online-Tisch läuft. Die beiden geheimen Werte trägst nur du ein: nicht in den Chat, nicht in Git, nie mit `NEXT_PUBLIC_` davor.

## 1. SQL ausführen

1. Den [SQL Editor des Schnauz-Projekts](https://supabase.com/dashboard/project/ztzoplidkicdribaxdfl/sql/new) öffnen. Achtung: Der Fitness-Tracker ist ein eigenes Projekt, in der Adresse muss `ztzoplidkicdribaxdfl` stehen.
2. Den ganzen Inhalt von `supabase/migrations/20261222_schnauz_go.sql` einfügen und **Run** drücken.
3. Es muss „Success“ erscheinen. Das Skript ergänzt nur und darf mehrfach laufen. Meldet Supabase vorab eine Warnung zu „destructive operations“: Die kommt von den Funktionen und Sperren, bestehende Daten werden nicht gelöscht.

## 2. Schlüssel holen und Code ausdenken

- `SUPABASE_SERVICE_ROLE_KEY`: im Projekt unter **Settings → API Keys** den geheimen Schlüssel kopieren (`service_role`, oder bei neuen Schlüsseln der „Secret key“ mit `sb_secret_`). Er darf alles in der Datenbank.
- `GO_ADMIN_CODE`: selbst ausdenken, mindestens 12 Zeichen. Damit lassen sich vergessene PINs löschen.

## 3. Lokal eintragen

In `stammtisch-schnauz/.env.local` zwei Zeilen ergänzen:

```
SUPABASE_SERVICE_ROLE_KEY=...
GO_ADMIN_CODE=...
```

## 4. Bei Vercel eintragen

Projekt öffnen, **Settings → Environment Variables**: beide Namen mit denselben Werten anlegen, Umgebung **Production**, möglichst als „Sensitive“. Danach unter **Deployments** beim obersten Eintrag **⋯ → Redeploy**, sonst kennt die App die Werte noch nicht.

## 5. Prüfen

```
npm run check:go
```

Das Skript liest nur und gibt keine Schlüssel aus. Es muss überall ✓ zeigen.

## Ohne Datenbank ausprobieren

`npm run dev:go` startet die App mit einem Online-Tisch, der nur im Arbeitsspeicher liegt. Jeder Browser-Tab kann ein anderer Spieler sein (Testmodus an, `/go`, „Online“). Nach einem Neustart ist alles weg.
