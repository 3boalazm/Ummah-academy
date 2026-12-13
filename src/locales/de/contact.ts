/** Contact — Deutsch. */
import { prices } from '@/data/prices';

const P = prices('de');

export default {
  C: {
    allFaq: 'Alle häufigen Fragen',
    meta: {
      title: 'Kostenlose Probestunde buchen | Kontakt – Ummah Academy',
      desc: 'Buchen Sie in weniger als einer Minute eine kostenlose Live-Probestunde im Einzelunterricht mit einer Al-Azhar-Lehrkraft. Lehrkraft und Termin bestätigen wir per WhatsApp.',
    },
    eyebrow: 'Kostenlose Probestunde',
    title: 'Buchen Sie Ihre <span class="accent">kostenlose Stunde</span>',
    lede: 'Drei kurze Schritte – danach bestätigen wir Lehrkraft und Termin mit Ihnen per WhatsApp.',
    gets: [
      ['video-camera', 'Eine Live-Stunde im Einzelunterricht', 'Keine Aufzeichnung, keine Gruppe – Ihre Lehrkraft ist nur für Sie da.'],
      ['user-circle-check', 'Eine passende Lehrkraft', 'Ausgewählt nach Ziel, Alter und Zeitplan – auf Wunsch eine Lehrerin.'],
      ['hand-coins', 'Keine Zahlung, keine Verpflichtung', 'Keine Kreditkarte, kein Vertrag. Sie machen nur weiter, wenn es Ihnen gefällt.'],
    ],
    direct: 'Lieber direkt Kontakt aufnehmen?',
    next: 'Wie geht es weiter?',
    steps: [
      ['Wir schreiben Ihnen per WhatsApp', 'Meist innerhalb von Minuten, spätestens nach 2 Stunden – um Lehrkraft und Termin zu bestätigen.'],
      ['Sie erhalten Ihren Unterrichtslink', 'Zoom oder Google Meet, dazu eine Erinnerung 15 Minuten vorher.'],
      ['Sie nehmen an einer kostenlosen Stunde teil', 'Ihre Lehrkraft ermittelt Ihr Niveau und schlägt einen Plan vor – dann entscheiden Sie, ganz ohne Druck.'],
    ],
    faqTitle: 'Fragen zur Probestunde',
    faq: [
      { q: 'Ist die kostenlose Stunde wirklich kostenlos?', a: 'Ja, vollständig. Keine Kreditkarte, keine Verpflichtung – nur Ihr Name und Ihre WhatsApp-Nummer.' },
      { q: 'Kann ich mir eine bestimmte Lehrkraft wünschen?', a: 'Ja – schreiben Sie den Namen in die Notizen oder nutzen Sie „Bei … buchen“ auf der Seite Lehrkräfte. Wir tun unser Bestes.' },
      { q: 'Auf welcher Plattform findet der Unterricht statt?', a: 'Über Zoom oder Google Meet, mit einem interaktiven Whiteboard für Anmerkungen zur Rezitation und zum Schreiben.' },
      { q: 'Mein Kind ist 5 – ist das zu jung?', a: 'Überhaupt nicht. Ummah Cubs nimmt Kinder ab 5 Jahren auf – mit spielerischen 30-Minuten-Einheiten.' },
      { q: 'Was passiert nach der kostenlosen Stunde?', a: `Wenn Sie weitermachen möchten, wählen Sie einen Monatstarif (ab ${P.from}). Sie können jederzeit pausieren oder kündigen.` },
    ],
  },
};
