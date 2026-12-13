/** Pricing — Deutsch. */
import { prices } from '@/data/prices';

const P = prices('de');

export default {
  C: {
    ldName: 'Tarife der Ummah Academy',
    allPlans: 'Alle Tarife',
    meta: {
      title: `Preise für Koranunterricht – Tarife ab ${P.from} im Monat | Ummah Academy`,
      desc: `Transparente Monatstarife von ${P.from} bis ${P.to} für Koran, Arabisch und Islamische Studien live im Einzelunterricht. Jeder Tarif beginnt mit einer kostenlosen Stunde.`,
    },
    eyebrow: 'Preise',
    title: 'Einfache, <span class="accent">transparente</span> Preise',
    lede: 'Jeder Tarif beginnt mit einer kostenlosen Stunde. Preise in US-Dollar, keine Kreditkarte, kein Vertrag – jederzeit pausieren oder kündigen.',
    chips: ['1 Stunde gratis', 'Keine Kreditkarte', 'Jederzeit kündbar'],
    finderTitle: 'Ihr Tarif in Sekunden',
    q1: 'Wie lang soll eine Einheit sein?',
    len: [
      ['30', '30 Minuten', 'Kinder & gezieltes Üben'],
      ['60', '60 Minuten', 'Erwachsene, Tajweed & Hifz'],
    ],
    q2: 'Wie viele Einheiten pro Woche?',
    perWeek: (n: number) => `${n} × pro Woche`,
    result: 'Ihr Tarif',
    perSession: 'pro Einheit',
    start: 'Mit einer kostenlosen Stunde starten',
    compare: 'oder alle Tarife unten vergleichen',
    g30: '30-Minuten-Einheiten',
    g30s: 'Ideal für Kinder (Ummah Cubs) und gezielte Wiederholung.',
    g60: '60-Minuten-Einheiten',
    g60s: 'Mehr Tiefe für Erwachsene, Tajweed, Hifz und Ijaza.',
    choose: 'Diesen Tarif wählen',
    incl: 'In jedem Tarif enthalten',
    pay: 'Zahlungsmethoden',
    payNote: 'Familien in über 50 Ländern zahlen bei uns sicher und flexibel.',
    faqTitle: 'Fragen zu den Preisen',
    faq: [
      { q: 'Kann ich später den Tarif wechseln?', a: 'Ja. Sie wechseln ab dem nächsten Abrechnungsmonat – eine kurze Nachricht per WhatsApp genügt.' },
      { q: 'Kann ich pausieren?', a: 'Ja. Mit einer Pause frieren Sie Ihren Tarif ein, ohne bereits bezahlte Einheiten zu verlieren.' },
      { q: 'Wie funktioniert die Kündigung?', a: 'Sie können jederzeit kündigen; die Kündigung wirkt zum Ende des laufenden Abrechnungsmonats. Angebrochene Monate werden nicht erstattet, sofern das Gesetz nichts anderes vorschreibt.' },
      { q: 'Was ist, wenn ich eine Einheit verpasse?', a: 'Mit mindestens 24 Stunden Vorlauf verlegen Sie Einheiten kostenlos.' },
      {
        q: 'Ich habe mehr als ein Kind.',
        a: 'Jedes Kind hat einen eigenen Tarif und eine eigene Lehrkraft, und Sie verwalten alle über ein Konto im Familienportal. Fragen Sie uns per WhatsApp nach direkt aufeinanderfolgenden Terminen für Geschwister.',
      },
      { q: 'Welche Zahlungsmethoden akzeptieren Sie?', a: 'Visa, Mastercard, PayPal, Banküberweisung, Western Union und MoneyGram.' },
    ],
    ctaTitle: 'Erst testen, <span class="accent">dann wählen.</span>',
    ctaLede: 'Buchen Sie zuerst eine kostenlose Stunde – Ihre Lehrkraft empfiehlt Ihnen den Tarif, der zu Ihrem Ziel passt.',
  },
};
