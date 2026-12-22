/** Schnauz Go: German wording for errors and results. */
import type { ServerError } from './api.ts'
import type { GoError, HandResult } from './engine.ts'

export const ERROR_TEXT: Record<GoError, string> = {
  unknownPlayer: 'Du spielst in dieser Runde nicht mit.',
  notYourTurn: 'Du bist noch nicht dran.',
  wrongPhase: 'Das geht gerade nicht.',
  alreadyLooked: 'Du hast schon einen Kartenstapel angesehen.',
  lookFirst: 'Sieh dir zuerst einen Kartenstapel an.',
  badCard: 'Diese Karte gibt es nicht.',
  shoveUsed: 'Man darf nur einmal pro Blatt schieben.',
  shoveAfterKnock: 'Es wurde geklopft: Tausche oder behalte deine Karten.',
  knockTooEarly: 'Klopfen geht erst ab dem zweiten Umlauf.',
  alreadyKnocked: 'Es wurde schon geklopft.',
  stayOnlyAfterKnock: 'Behalten geht erst, wenn jemand geklopft hat.',
  tooEarly: 'Die Zeit ist noch nicht abgelaufen.',
}

/** Answers of the server that aren't about the rules. */
const SERVER_TEXT: Record<Exclude<ServerError, GoError>, string> = {
  offline: 'Keine Verbindung zum Server.',
  notConfigured: 'Der Online-Modus ist noch nicht eingerichtet: Auf dem Server fehlen der Schlüssel oder die Tabellen.',
  notLive: 'Schnauz Go läuft online bisher nur im Testmodus.',
  badRequest: 'Das hat der Server nicht verstanden. Lade die App neu.',
  busy: 'Am Tisch ist gerade viel los. Versuch es nochmal.',
  failed: 'Der Server hat ein Problem. Versuch es gleich nochmal.',
  login: 'Du bist auf diesem Gerät nicht mehr angemeldet.',
  unknownProfile: 'Dieses Profil gibt es nicht mehr.',
  noPin: 'Für dieses Profil gibt es noch keine PIN.',
  pinExists: 'Für dieses Profil gibt es schon eine PIN.',
  badPin: 'Die PIN hat genau vier Ziffern.',
  wrongPin: 'Falsche PIN.',
  pinLocked: 'Zu viele falsche Versuche.',
  badAdminCode: 'Der Admin-Code stimmt nicht.',
  noAdminCode: 'Auf dem Server ist kein Admin-Code mit mindestens 12 Zeichen eingetragen.',
  noTable: 'Den Tisch gibt es nicht mehr.',
  tableOpen: 'Es gibt schon einen offenen Tisch.',
  notSeated: 'Du sitzt nicht am Tisch.',
  seatTaken: 'Der Platz ist schon besetzt.',
  notHost: 'Das darf nur, wer den Tisch führt.',
  roundRunning: 'Das geht erst, wenn die Runde zu Ende ist.',
  noRound: 'Es läuft gerade keine Runde.',
  tooFew: 'Es müssen mindestens zwei Spieler da sein.',
  tableFull: 'Der Tisch ist voll.',
  paused: 'Das Spiel ist gerade angehalten.',
  outdated: 'Da war schon jemand schneller. Schau nochmal auf den Tisch.',
  noSeason: 'Keine aktive Season. Lege zuerst unter „Seasons“ eine an.',
  badMessage: 'Diese Nachricht geht nicht. Höchstens 200 Zeichen.',
  tooFast: 'Langsam! Warte ein paar Sekunden.',
  notSaved: 'Die letzte Runde wird noch gespeichert. Versuch es gleich nochmal.',
}

export const serverText = (e: ServerError): string => ({ ...ERROR_TEXT, ...SERVER_TEXT })[e]

/** "A", "A und B", "A, B und C" */
export function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
}

/** Headline of a finished hand. `me` is addressed as "du". */
export function resultTitle(r: HandResult, me: string | null, name: (id: string) => string): string {
  const who = listNames(r.by.map(id => (id === me ? 'dir' : name(id))))
  if (r.reason === 'feuer') return `🔥 Feuer von ${who}!`
  if (r.reason === 'schnauz') return `⭐ Schnauz von ${who}!`
  return r.by[0] === me ? '✊ Du hast geklopft' : `✊ ${who} hat geklopft`
}

/** Who loses what, or null if there is nothing to add to the list below. */
export function resultText(r: HandResult, me: string | null, name: (id: string) => string): string | null {
  if (r.replay) return 'Alle wären raus: Das Blatt wird wiederholt, niemand verliert ein Leben.'
  if (r.out.length > 0) {
    const mine = !!me && r.out.includes(me)
    const names = listNames([...(mine ? ['Du'] : []), ...r.out.filter(id => id !== me).map(name)])
    return `${names} ${mine ? (r.out.length > 1 ? 'seid' : 'bist') : r.out.length > 1 ? 'sind' : 'ist'} raus.`
  }
  if (r.losers.length > 1) return `${r.losers.length} Spieler verlieren ein Leben.`
  return r.losers[0] === me ? 'Du verlierst ein Leben.' : `${name(r.losers[0])} verliert ein Leben.`
}
