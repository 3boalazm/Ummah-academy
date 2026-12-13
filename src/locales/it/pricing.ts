/** Pricing — italiano. */
import { prices } from '@/data/prices';

const P = prices('it');

export default {
  C: {
    ldName: 'I piani di Ummah Academy',
    allPlans: 'Tutti i piani',
    meta: {
      title: `Prezzi delle lezioni di Corano — Piani da ${P.from} al mese | Ummah Academy`,
      desc: `Piani mensili trasparenti da ${P.from} a ${P.to} per lezioni individuali dal vivo di Corano, arabo e studi islamici. Ogni piano inizia con una lezione gratuita.`,
    },
    eyebrow: 'Prezzi',
    title: 'Prezzi semplici e <span class="accent">trasparenti</span>',
    lede: 'Ogni piano inizia con una lezione gratuita. Prezzi in dollari USA, nessuna carta, nessun contratto — metti in pausa o disdici quando vuoi.',
    chips: ['1 lezione gratuita', 'Nessuna carta', 'Disdici quando vuoi'],
    finderTitle: 'Trova il tuo piano in pochi secondi',
    q1: 'Quanto deve durare ogni lezione?',
    len: [
      ['30', '30 minuti', 'Bambini e pratica mirata'],
      ['60', '60 minuti', 'Adulti, Tajweed e hifz'],
    ],
    q2: 'Quante lezioni a settimana?',
    perWeek: (n: number) => `${n} × a settimana`,
    result: 'Il tuo piano',
    perSession: 'a lezione',
    start: 'Inizia con una lezione gratuita',
    compare: 'oppure confronta tutti i piani qui sotto',
    g30: 'Lezioni da 30 minuti',
    g30s: 'Ideali per i bambini (Ummah Cubs) e il ripasso mirato.',
    g60: 'Lezioni da 60 minuti',
    g60s: 'Più profondità per adulti, Tajweed, hifz e ijaza.',
    choose: 'Scegli questo piano',
    incl: 'Ogni piano include',
    pay: 'Metodi di pagamento',
    payNote: 'Famiglie in oltre 50 paesi pagano con noi in modo sicuro e flessibile.',
    faqTitle: 'Domande sui prezzi',
    faq: [
      { q: 'Posso cambiare piano in seguito?', a: 'Sì. Il cambio vale dal mese di fatturazione successivo: basta scriverci su WhatsApp.' },
      { q: 'Posso mettere in pausa?', a: 'Sì. La sospensione congela il tuo piano senza perdere le lezioni già pagate.' },
      { q: 'Come funziona la disdetta?', a: 'Puoi disdire quando vuoi; la disdetta ha effetto alla fine del mese di fatturazione in corso. I mesi iniziati non vengono rimborsati, salvo obblighi di legge.' },
      { q: 'E se salto una lezione?', a: 'Spostala gratuitamente con almeno 24 ore di preavviso.' },
      {
        q: 'Ho più di un figlio.',
        a: 'Ogni studente ha il proprio piano e il proprio insegnante, e gestisci tutti da un unico account nell’Area famiglie. Chiedici su WhatsApp di organizzare lezioni consecutive per fratelli e sorelle.',
      },
      { q: 'Quali metodi di pagamento accettate?', a: 'Visa, Mastercard, PayPal, bonifico bancario, Western Union e MoneyGram.' },
    ],
    ctaTitle: 'Prova prima di <span class="accent">scegliere.</span>',
    ctaLede: 'Prenota prima una lezione gratuita: il tuo insegnante ti consiglierà il piano adatto al tuo obiettivo.',
  },
};
