/** Home — Deutsch. */
import { prices } from '@/data/prices';

const P = prices('de');

export default {
  C: {
    meta: {
      title: 'Koran & Arabisch online lernen mit Al-Azhar-Lehrkräften | 1 Stunde gratis | Ummah Academy',
      desc: 'Koran, Tajweed, Arabisch und Islamische Studien live im Einzelunterricht – mit Al-Azhar-Lehrkräften – jede Koranlehrkraft hat eine verifizierte Ijaza. Für Kinder und Erwachsene, in jeder Zeitzone. Die erste Stunde ist kostenlos.',
    },
    eyebrow: 'Live im Einzelunterricht · Al-Azhar-Gelehrte',
    title: 'Der Koran, gelehrt <span class="accent">so, wie er überliefert wurde.</span>',
    lede: 'Live-Einzelunterricht in Koran, Tajweed, Arabisch und Islamischen Studien – mit Al-Azhar-Lehrkräften, die eine verifizierte Ijaza besitzen. Für Kinder und Erwachsene, in Ihrer Zeitzone.',
    test: '3-Minuten-Test',
    reassure: ['Keine Kreditkarte nötig', 'Lehrerinnen verfügbar', 'Jederzeit pausieren oder kündigen'],
    card1: ['Tadschwīd lernen', 'Einzelunterricht mit einer Lehrkraft'],
    card2: ['Live-Unterricht', 'Eine Lehrkraft, die zuhört', 'Ein Plan für dein Ziel'],
    verified: 'Ijaza verifiziert',
    stats: [
      ['50+', 'Länder'],
      ['1.000+', 'Lernende'],
      ['12+', 'verliehene Ijazas'],
      ['95 %', 'bleiben nach dem ersten Monat'],
    ],
    router: {
      title: 'Wer möchte lernen?',
      lede: 'Sagen Sie es uns – wir zeigen Ihnen mit einem Klick den passenden Weg.',
      childKicker: 'Für mein Kind',
      childTitle: 'Ummah Cubs · 5 bis 14 Jahre',
      childText: 'Spielerische 30-Minuten-Einheiten mit geduldigen, kindererfahrenen Lehrkräften – Lehrerinnen verfügbar, und Fortschritte, die Sie jeden Monat sehen.',
      childChips: ['30-Minuten-Einheiten', 'Spiele & Geschichten', 'Monatliche Abzeichen'],
      childCta: 'Ummah Cubs entdecken',
      selfKicker: 'Für mich',
      selfTitle: 'Was ist Ihr Ziel?',
      goals: [
        ['Den Koran von Grund auf lesen', '/online-arabic-classes/', 'read'],
        ['Mein Tajweed perfektionieren', '/quran-recitation-course/', 'tajweed'],
        ['Auswendig lernen & eine Ijaza erwerben', '/quran-memorization-hifz/', 'hifz'],
        ['Koranisches Arabisch verstehen', '/online-arabic-classes/', 'arabic'],
        ['Aqida, Fiqh, Tafsir oder Sira studieren', '/online-islamic-studies-classes/', 'islamic'],
      ],
      unsure: 'Unsicher? Machen Sie den 3-Minuten-Einstufungstest',
    },
    why: {
      eyebrow: 'Warum Ummah Academy',
      title: 'Wissen, das Sie <span class="accent">zurückverfolgen können.</span> Unterricht, der in Ihr Leben passt.',
      sanadKicker: 'Verifizierter Sanad',
      sanadTitle: 'Eine Kette von Lehrern bis zum Propheten ﷺ',
      sanadText: 'Jede Koranlehrkraft besitzt eine Ijaza – eine dokumentierte Überlieferungskette – und jede Lehrkraft durchläuft eine vierstufige Prüfung: Qualifikationen, Prüfung von Ijaza bzw. Zertifikat, Live-Lehrprobe und laufende Bewertung.',
      sanadLink: 'So prüfen wir unsere Lehrkräfte',
      itqan: ['Die Itqan-Methode', 'Verse nach Thema und Bedeutung gruppiert, live korrigiert – Auswendiglernen, das bleibt, statt Rezitation fürs Schaufenster.', 'So funktioniert es'],
      safe: ['Sicher für jede Familie', 'Privater Einzelunterricht, Lehrerinnen für Frauen und Mädchen und ein Bericht nach jeder Einheit.'],
      time: ['Nach Ihrer Uhr geplant', 'Morgens in Berlin oder abends in Toronto – buchen Sie jederzeit, mit WhatsApp-Erinnerung 15 Minuten vorher.'],
      price: [`Ab ${P.from} im Monat`, 'Transparente Tarife. Zuerst eine kostenlose Stunde.', 'Preise ansehen'],
    },
    how: {
      eyebrow: 'So funktioniert es',
      title: 'Was <span class="accent">nach der Buchung</span> passiert',
      lede: 'Kein Anmelde-Labyrinth – eine echte Lehrkraft und eine echte Stunde, dann entscheiden Sie.',
      steps: [
        ['Erzählen Sie uns von sich', 'Drei kurze Fragen: wer lernt, was und wann. Etwa eine Minute.'],
        ['Wir finden Ihre Lehrkraft', 'Lehrkraft und Termine bestätigen wir per WhatsApp – meist innerhalb von Minuten, spätestens nach 2 Stunden.'],
        ['Eine kostenlose Live-Stunde', 'Ihre Lehrkraft ermittelt Ihr Niveau und erstellt einen Plan rund um Ihr Ziel.'],
        ['Lernen und Fortschritt sehen', 'Ein Bericht nach jeder Einheit und ein Zertifikat für jede Stufe.'],
      ],
    },
    meet: { eyebrow: 'Ihre Lehrkräfte', title: 'Lernen Sie Ihre Lehrkräfte kennen, <span class="accent">bevor Sie buchen.</span>', lede: 'Lehrkräfte aus Al-Azhar mit geprüften Qualifikationen. Wählen Sie eine Person und buchen Sie Ihre kostenlose Stunde bei ihr.', all: 'Alle Lehrkräfte ansehen' },
    tracks: { eyebrow: 'Kurse', title: 'Vier Wege hinein. <span class="accent">Beginnen Sie dort, wo Sie stehen.</span>', lede: 'Vom ersten arabischen Buchstaben bis zur vollständigen Ijaza.' },
    stories: { eyebrow: 'Erfahrungen', title: 'Familien in über 50 Ländern, <span class="accent">ein Klassenzimmer nach dem anderen.</span>', note: 'Erfahrungsberichte, aus dem Englischen übersetzt.', all: 'Alle Erfahrungen lesen' },
    pricing: {
      eyebrow: 'Preise',
      title: 'Einfache Preise. <span class="accent">Zuerst eine kostenlose Stunde.</span>',
      text: 'Wählen Sie 30-Minuten-Einheiten für Kinder und gezieltes Üben – oder 60 Minuten für Erwachsene, Tajweed und Hifz.',
      tabs: ['30 Minuten', '60 Minuten'],
      perSession: 'pro Einheit',
      all: 'Alle Tarife & Details',
      pick: 'Wählen Sie einen Tarif und buchen Sie damit Ihre kostenlose Stunde.',
    },
    tools: {
      mushafTitle: 'Tadschwid-Mushaf',
      mushafText: 'Alle 604 Seiten in Tadschwid-Farben. Beim Abspielen leuchtet der rezitierte Vers auf.',
      mushafCta: 'Mushaf öffnen',
      bookTitle: 'Hier üben, von der Lehrkraft korrigiert werden',
      bookText: 'Ihre erste Live-Stunde ist kostenlos, ohne Kreditkarte.',
    },
    faq: {
      eyebrow: 'Fragen',
      title: 'Bevor Sie <span class="accent">buchen</span>',
      more: 'Alle Fragen',
      items: [
        {
          q: 'Ist die Probestunde wirklich kostenlos?',
          a: 'Ja. Eine vollständige Live-Stunde mit Ihrer Lehrkraft – ohne Kreditkarte, ohne Verpflichtung. Wenn Sie weitermachen, wählen Sie einen Monatstarif; wenn nicht, ist damit alles erledigt.',
        },
        {
          q: 'Was kostet es, und kann ich kündigen?',
          a: `Die Tarife liegen je nach Dauer und Häufigkeit der Einheiten zwischen ${P.from} und ${P.to} im Monat. Sie können jederzeit kündigen (wirksam zum Ende des Abrechnungsmonats), Ihr Abo pausieren und Einheiten mit 24 Stunden Vorlauf verlegen.`,
        },
        { q: 'Kann ich eine Lehrerin wählen?', a: 'Ja. Für Frauen und Mädchen stehen Lehrerinnen zur Verfügung – wählen Sie bei der Buchung einfach „Lehrerin“.' },
        { q: 'Ist mein Kind zu jung?', a: 'Ummah Cubs nimmt Kinder ab 5 Jahren auf – mit kurzen, spielbasierten 30-Minuten-Einheiten, die auf die Aufmerksamkeitsspanne kleiner Kinder zugeschnitten sind.' },
        {
          q: 'Ich spreche kein Arabisch. Werde ich etwas verstehen?',
          a: 'Ja. Jede Lehrkraft unterrichtet zweisprachig auf Arabisch und Englisch; auf Deutsch findet der Unterricht derzeit nicht statt. Viele unserer Lernenden beginnen bei null.',
        },
        {
          q: 'Ist der Unterricht live? Wird er aufgezeichnet?',
          a: 'Jede Stunde findet live und im Einzelunterricht über Zoom oder Google Meet statt. Die Lehrkraft schickt nach jeder Einheit einen Bericht; Aufzeichnungen gibt es auf Anfrage, bis die Bibliothek im Familienportal verfügbar ist.',
        },
      ],
    },
    cta: {
      eyebrow: 'Heute beginnen',
      title: 'Beginnen Sie mit <span class="accent">einer kostenlosen Stunde.</span>',
      lede: 'Lernen Sie Ihre Lehrkraft kennen, erleben Sie den Unterschied von Live-Einzelunterricht – und entscheiden Sie dann. Keine Kreditkarte, keine Verpflichtung.',
    },
  },
};
