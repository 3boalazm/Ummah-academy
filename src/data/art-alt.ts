/**
 * Descriptive alt text for the academy artwork (src/assets/art/), in every site language.
 *
 * The illustrations are not photographs of real students or teachers, but at their main
 * placements (home hero, programme cards, course/article covers, page heroes) they carry
 * the scene the surrounding copy talks about — so they get a real, localised description
 * instead of an empty alt. Only genuinely decorative repeats stay alt="" on purpose: the
 * aria-hidden footer photo strip, the logo (its wrapper carries the accessible name) and the
 * CTA poster backdrop behind the calligraphy.
 *
 * Keys are the artwork file stems. Scenes follow src/assets/art/README.md.
 */
import type { Lang } from '@/i18n';

export type ArtKey =
  | 'hero-learning'
  | 'azhari-lesson'
  | 'evening-study'
  | 'cubs-blocks'
  | 'reading-together'
  | 'hifz-with-father'
  | 'teacher-welcome'
  | 'teacher-lesson'
  | 'teacher-desk-portrait'
  | 'teacher-desk'
  | 'certificate'
  | 'mother-daughter'
  | 'mother-tablet'
  | 'quran-stand'
  | 'arch-window'
  | 'kids-learning'
  | 'recitation-lesson'
  | 'arabic-practice'
  | 'family-stories';

/** Which artwork illustrates each programme track (the same images as src/data/tracks.ts). */
export const TRACK_ART_KEY: Record<string, ArtKey> = {
  quran: 'azhari-lesson',
  arabic: 'evening-study',
  kids: 'cubs-blocks',
  islamic: 'reading-together',
};

const ALT: Record<ArtKey, Record<Lang, string>> = {
  'hero-learning': {
    en: 'Illustration of a woman in a lavender hijab reading an open book at a desk while her teacher teaches on a laptop screen',
    ar: 'رسم توضيحي لامرأة ترتدي حجابًا باللون اللافندر تقرأ كتابًا مفتوحًا على مكتب أثناء درس عبر الإنترنت، ومعلمتها ظاهرة على شاشة الحاسوب',
    de: 'Illustration einer Frau in einem lavendelfarbenen Hijab, die an einem Schreibtisch ein geöffnetes Buch liest, während ihre Lehrerin auf einem Laptop unterrichtet',
    fr: "Illustration d'une femme portant un hijab lavande lisant un livre ouvert à un bureau pendant un cours en ligne, son enseignante à l'écran",
    it: "Illustrazione di una donna con hijab lavanda che legge un libro aperto alla scrivania durante una lezione online, con l'insegnante sullo schermo del portatile",
  },
  'azhari-lesson': {
    en: 'Illustration of an Azhari teacher giving a boy an online Quran lesson',
    ar: 'رسم توضيحي لمعلم أزهري يقدّم درسًا في القرآن عبر الإنترنت لصبي',
    de: 'Illustration eines Azhari-Lehrers, der einem Jungen online Koranunterricht gibt',
    fr: "Illustration d'un enseignant d'Al-Azhar donnant un cours de Coran en ligne à un garçon",
    it: "Illustrazione di un insegnante di Al-Azhar che tiene una lezione di Corano online a un ragazzo",
  },
  'evening-study': {
    en: 'Illustration of a woman wearing headphones and writing notes while studying online in the evening',
    ar: 'رسم توضيحي لامرأة ترتدي سماعات الرأس وتكتب ملاحظاتها أثناء الدراسة عبر الإنترنت في المساء',
    de: 'Illustration einer Frau mit Kopfhörern, die abends beim Online-Lernen Notizen schreibt',
    fr: "Illustration d'une femme portant un casque et écrivant des notes pendant un cours en ligne le soir",
    it: 'Illustrazione di una donna con le cuffie che scrive appunti mentre studia online la sera',
  },
  'cubs-blocks': {
    en: 'Illustration of three children building a mosque from wooden blocks',
    ar: 'رسم توضيحي لثلاثة أطفال يبنون مسجدًا من المكعبات الخشبية',
    de: 'Illustration von drei Kindern, die eine Moschee aus Holzklötzen bauen',
    fr: 'Illustration de trois enfants construisant une mosquée en blocs de bois',
    it: 'Illustrazione di tre bambini che costruiscono una moschea con blocchi di legno',
  },
  'reading-together': {
    en: 'Illustration of a mother and daughter reading together by a lattice window',
    ar: 'رسم توضيحي لأم وابنتها تقرآن معًا بجانب نافذة ذات زخارف مشربية',
    de: 'Illustration einer Mutter und Tochter, die gemeinsam an einem Fenster mit Gitterwerk lesen',
    fr: "Illustration d'une mère et de sa fille lisant ensemble près d'une fenêtre à treillis",
    it: 'Illustrazione di una madre e una figlia che leggono insieme accanto a una finestra a traliccio',
  },
  'hifz-with-father': {
    en: 'Illustration of a father and son reading from a book stand together',
    ar: 'رسم توضيحي لأب وابنه يقرآن معًا من كتاب موضوع على كرسي القراءة',
    de: 'Illustration eines Vaters und Sohns, die gemeinsam aus einem Buch auf einem Leseständer lesen',
    fr: "Illustration d'un père et de son fils lisant ensemble depuis un lutrin",
    it: 'Illustrazione di un padre e un figlio che leggono insieme da un leggio',
  },
  'teacher-welcome': {
    en: 'Illustration of an online teacher welcoming a student to a lesson',
    ar: 'رسم توضيحي لمعلمة عبر الإنترنت ترحّب بطالبة في بداية الدرس',
    de: 'Illustration einer Online-Lehrerin, die eine Schülerin zu einer Stunde begrüßt',
    fr: "Illustration d'une enseignante en ligne accueillant une élève pour un cours",
    it: "Illustrazione di un'insegnante online che accoglie una studentessa a una lezione",
  },
  'teacher-lesson': {
    en: 'Illustration of a woman teacher speaking to a student on a laptop during an online lesson',
    ar: 'رسم توضيحي لمعلمة تتحدث إلى طالبة عبر الحاسوب أثناء درس عبر الإنترنت',
    de: 'Illustration einer Lehrerin, die während einer Online-Stunde mit einer Schülerin über einen Laptop spricht',
    fr: "Illustration d'une enseignante parlant à une élève sur un ordinateur pendant un cours en ligne",
    it: "Illustrazione di un'insegnante che parla con una studentessa al portatile durante una lezione online",
  },
  'teacher-desk-portrait': {
    en: 'Illustration of a woman teacher sitting at her desk with books',
    ar: 'رسم توضيحي لمعلمة جالسة على مكتبها وبجانبها كتب',
    de: 'Illustration einer Lehrerin an ihrem Schreibtisch mit Büchern',
    fr: "Illustration d'une enseignante assise à son bureau avec des livres",
    it: 'Illustrazione di un\'insegnante seduta alla sua scrivania con dei libri',
  },
  'teacher-desk': {
    en: 'Illustration of a teacher at a desk with books and a laptop',
    ar: 'رسم توضيحي لمعلمة على مكتبها مع كتب وحاسوب محمول',
    de: 'Illustration einer Lehrerin an einem Schreibtisch mit Büchern und einem Laptop',
    fr: "Illustration d'une enseignante à un bureau avec des livres et un ordinateur portable",
    it: 'Illustrazione di un\'insegnante a una scrivania con libri e un portatile',
  },
  certificate: {
    en: 'Illustration of a teacher handing a certificate to a happy girl',
    ar: 'رسم توضيحي لمعلمة تسلّم شهادة لفتاة سعيدة',
    de: 'Illustration einer Lehrerin, die einem glücklichen Mädchen eine Urkunde überreicht',
    fr: "Illustration d'une enseignante remettant un certificat à une jeune fille souriante",
    it: "Illustrazione di un'insegnante che consegna un certificato a una bambina felice",
  },
  'mother-daughter': {
    en: 'Illustration of a mother and daughter reciting together with a tablet',
    ar: 'رسم توضيحي لأم وابنتها تتلوان القرآن معًا باستخدام جهاز لوحي',
    de: 'Illustration einer Mutter und Tochter, die gemeinsam mit einem Tablet rezitieren',
    fr: "Illustration d'une mère et de sa fille récitant ensemble avec une tablette",
    it: 'Illustrazione di una madre e una figlia che recitano insieme con un tablet',
  },
  'mother-tablet': {
    en: 'Illustration of a mother and daughter sitting on a sofa with a tablet',
    ar: 'رسم توضيحي لأم وابنتها جالستان على أريكة مع جهاز لوحي',
    de: 'Illustration einer Mutter und Tochter auf einem Sofa mit einem Tablet',
    fr: "Illustration d'une mère et de sa fille assises sur un canapé avec une tablette",
    it: 'Illustrazione di una madre e una figlia sedute sul divano con un tablet',
  },
  'quran-stand': {
    en: 'Illustration of a closed book on a stand with dates and prayer beads beside it',
    ar: 'رسم توضيحي لكتاب مغلق على كرسي القراءة وبجانبه تمر ومسبحة',
    de: 'Illustration eines geschlossenen Buchs auf einem Leseständer mit Datteln und einer Gebetskette daneben',
    fr: "Illustration d'un livre fermé sur un lutrin, avec des dattes et un chapelet à côté",
    it: "Illustrazione di un libro chiuso su un leggio, con datteri e una corona di preghiera accanto",
  },
  'arch-window': {
    en: 'Illustration of a lattice window with an olive branch in a vase',
    ar: 'رسم توضيحي لنافذة ذات زخارف مشربية وغصن زيتون في مزهرية',
    de: 'Illustration eines Fensters mit Gitterwerk und einem Olivenzweig in einer Vase',
    fr: "Illustration d'une fenêtre à treillis avec une branche d'olivier dans un vase",
    it: "Illustrazione di una finestra a traliccio con un ramoscello d'ulivo in un vaso",
  },
  'kids-learning': {
    en: 'Illustration of two school-age children studying together',
    ar: 'رسم توضيحي لطفلين في سن المدرسة يدرسان معًا',
    de: 'Illustration von zwei Schulkindern, die gemeinsam lernen',
    fr: "Illustration de deux enfants d'âge scolaire apprenant ensemble",
    it: 'Illustrazione di due bambini in età scolare che studiano insieme',
  },
  'recitation-lesson': {
    en: 'Illustration of school-age Quran students learning with an online teacher',
    ar: 'رسم توضيحي لطلاب في سن المدرسة يتعلمون تلاوة القرآن مع معلم عبر الإنترنت',
    de: 'Illustration von Koranschülern im Schulalter, die mit einer Online-Lehrerin lernen',
    fr: "Illustration d'élèves d'âge scolaire apprenant la récitation du Coran avec une enseignante en ligne",
    it: "Illustrazione di studenti in età scolare che imparano la recitazione del Corano con un'insegnante online",
  },
  'arabic-practice': {
    en: 'Illustration of teenage students practising Arabic writing together',
    ar: 'رسم توضيحي لطلاب مراهقين يتدرّبون على كتابة اللغة العربية معًا',
    de: 'Illustration von Teenagern, die gemeinsam das arabische Schreiben üben',
    fr: "Illustration d'adolescents s'entraînant ensemble à l'écriture arabe",
    it: 'Illustrazione di adolescenti che si esercitano insieme nella scrittura araba',
  },
  'family-stories': {
    en: 'Illustration of a parent reading with children at home',
    ar: 'رسم توضيحي لأحد الوالدين يقرأ مع أطفاله في المنزل',
    de: 'Illustration eines Elternteils, der zu Hause mit Kindern liest',
    fr: "Illustration d'un parent lisant avec des enfants à la maison",
    it: 'Illustrazione di un genitore che legge con i bambini a casa',
  },
};

export const artAlt = (lang: Lang, key: ArtKey): string => ALT[key][lang];
