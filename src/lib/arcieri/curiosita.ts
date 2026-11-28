import type { IconName } from "@/components/icons";

/**
 * «Lo sapevi?»: una curiosità sulla storia dell'arco e, sotto, il consiglio pratico che se ne ricava per
 * chi tira oggi (arco storico, tradizionale e istintivo soprattutto, come nel campionato FITAST).
 */
export type Curiosita = { icon: IconName; fact: string; tip: string };

export const CURIOSITA: Curiosita[] = [
  // dalla preistoria all'antichità
  {
    icon: "book",
    fact: "Ötzi, l'uomo del Similaun (circa 5.300 anni fa), aveva con sé un arco di tasso non ancora finito e una faretra con 14 frecce, quasi tutte da completare.",
    tip: "Anche lui si portava le frecce di scorta: in gara tienine sempre un paio in più, già provate, per quando se ne rompe o se ne perde una.",
  },
  {
    icon: "book",
    fact: "Gli archi compositi delle steppe univano legno, corno e tendine incollati: corti e potenti, ma sensibili a caldo e umidità.",
    tip: "Vale per ogni arco di legno: mai in auto al sole né in cantina umida. Dopo la pioggia asciugalo a temperatura ambiente, lontano dal termosifone.",
  },
  {
    icon: "book",
    fact: "Gli arcieri mongoli e ottomani tiravano con l'anello al pollice: la corda era trattenuta solo dal pollice.",
    tip: "Con qualunque presa, il rilascio buono è quello in cui le dita si rilassano e la corda scivola via da sola, senza aprirle di scatto.",
  },
  {
    icon: "book",
    fact: "A Istanbul gli arcieri ottomani avevano un campo tutto per il tiro, l'Ok Meydanı, con colonnine di pietra a ricordare i tiri più lunghi.",
    tip: "Per andare lontano conta il rilascio pulito più della forza: allungo sempre uguale e accompagnamento fermo fino a quando la freccia è arrivata.",
  },
  {
    icon: "book",
    fact: "Nel Kyūdō giapponese l'arco, lo yumi, supera i due metri e si impugna sotto il centro; la forma del tiro conta quanto colpire.",
    tip: "Ogni tanto tira senza bersaglio, a due o tre metri dal paglione e a occhi chiusi: senti solo il gesto, la mira la ritrovi dopo.",
  },
  // il longbow e il Medioevo
  {
    icon: "bow",
    fact: "Il longbow inglese era di tasso: il durame, verso la pancia, regge la compressione; l'alburno, sul dorso, regge la trazione.",
    tip: "Se il tuo arco è di legno, non scaricarlo sul pavimento e non lasciarlo incordato per giorni: si «siede» e perde potenza.",
  },
  {
    icon: "bow",
    fact: "Il tasso migliore per i longbow inglesi arrivava spesso dal continente, anche dalle Alpi e dall'Italia.",
    tip: "Prima di tirare forte, scalda l'arco di legno: qualche trazione a metà allungo, poi sempre più piena. Lo stesso vale per spalle e schiena.",
  },
  {
    icon: "bow",
    fact: "Sulla Mary Rose, nave di Enrico VIII affondata nel 1545, sono stati recuperati oltre 130 longbow e migliaia di frecce.",
    tip: "Quegli archi erano molto potenti, ma gli arcieri ci arrivavano in anni di pratica: scegli un libbraggio che tieni fermo all'ancoraggio senza tremare.",
  },
  {
    icon: "bow",
    fact: "Gli scheletri degli arcieri della Mary Rose hanno ossa della spalla e del braccio più robuste da un lato: anni di trazioni sempre uguali.",
    tip: "Il tiro lavora un lato solo: in allenamento fai qualche trazione con l'elastico anche dall'altro lato e allunga le spalle a fine giornata.",
  },
  {
    icon: "book",
    fact: "Nel 1363 Edoardo III d'Inghilterra ordinò agli uomini di esercitarsi con l'arco nei giorni di festa, invece di giocare a palla.",
    tip: "Poco e spesso batte tanto e raramente: tre allenamenti brevi a settimana fanno più di una giornata intera ogni tanto.",
  },
  {
    icon: "target",
    fact: "Una legge di Enrico VIII vietava agli adulti di allenarsi su bersagli più vicini di 220 iarde, circa 200 metri.",
    tip: "Alterna distanze corte e lunghe: da vicino si pulisce il gesto, da lontano si impara la traiettoria.",
  },
  {
    icon: "book",
    fact: "Ad Agincourt, nel 1415, il tiro fitto degli arcieri inglesi con il longbow fu decisivo contro la cavalleria francese.",
    tip: "La loro forza era la regolarità: conta le frecce e tira volée sempre uguali, con lo stesso ritmo, invece di frecce sparse.",
  },
  {
    icon: "arrow",
    fact: "Le frecce medievali avevano quasi sempre penne d'oca; quelle della Mary Rose sono in gran parte di pioppo.",
    tip: "Le tre penne vengono dalla stessa ala: destre e sinistre non si mescolano. La penna guida, di colore diverso, va lontano dall'arco.",
  },
  {
    icon: "arrow",
    fact: "Le punte medievali cambiavano con il bersaglio: strette e lunghe per passare le maglie, larghe per la caccia.",
    tip: "Il peso in punta conta: una punta più pesante fa comportare la freccia come più morbida. Cambiando punta, ricontrolla dove va il gruppo.",
  },
  {
    icon: "bow",
    fact: "Le corde antiche erano di lino, canapa o budello: con l'umidità si allungavano e perdevano forza.",
    tip: "Cera la corda quando le fibre sembrano secche o pelose, scaldandola con le dita. E tieni una corda di ricambio già tirata nella faretra.",
  },
  {
    icon: "bow",
    fact: "Gli arcieri inglesi misuravano il brace height con il «fistmele»: il pugno chiuso con il pollice alzato.",
    tip: "Controllalo ogni tanto così o con un righello: se cambia, la corda si sta allungando o attorcigliando, e cambiano rumore e rosata.",
  },
  {
    icon: "sparkle",
    fact: "«Scoccare» viene da cocca, la tacca della freccia dove entra la corda.",
    tip: "Prima di incoccare guarda la cocca: una cocca incrinata può spezzarsi al rilascio. E controlla il punto d'incocco sulla corda.",
  },
  {
    icon: "sparkle",
    fact: "La crestatura, gli anelli colorati sull'asta vicino alle penne, serviva a riconoscere le frecce di ciascun arciere.",
    tip: "Numera le tue frecce: se una va sempre fuori dal gruppo è la freccia, non tu. Mettila da parte o controllala.",
  },
  {
    icon: "arrow",
    fact: "Le frecce di legno si sono sempre raddrizzate scaldandole e piegandole a mano, controllandole a occhio lungo l'asta.",
    tip: "Prima di tirare una freccia di legno, piegala appena e ascolta: se scricchiola o vedi una crepa, non usarla. Un'asta che si spezza può ferire la mano dell'arco.",
  },
  // il volo e la tecnica
  {
    icon: "ballistics",
    fact: "La freccia si piega in volo attorno all'arco: è il «paradosso dell'arciere», capito davvero solo con le riprese ad alta velocità.",
    tip: "Per un destro con arco non centrato, frecce troppo rigide vanno a sinistra, troppo morbide a destra (al contrario per un mancino). Lo spine si sceglie anche così.",
  },
  {
    icon: "ballistics",
    fact: "Le penne fanno ruotare la freccia su sé stessa e la raddrizzano dopo il rilascio, come la coda di un aquilone.",
    tip: "Penne piegate o schiacciate frenano e deviano: dopo il paglione lisciale con il vapore di un bollitore e lasciale asciugare.",
  },
  {
    icon: "target",
    fact: "Il tiro istintivo è il più antico: cacciatori e guerrieri guardavano il bersaglio, non un mirino.",
    tip: "Mira piccolo, sbagli piccolo: fissa un punto minuscolo (un filo di paglia, un pelo della sagoma), non tutto il bersaglio.",
  },
  {
    icon: "mountain",
    fact: "Per secoli si è tirato a caccia, su distanze mai uguali e spesso in salita o in discesa.",
    tip: "In pendenza conta la distanza in orizzontale, sempre più corta di quella che vedi: in salita e in discesa mira un poco più basso.",
  },
  {
    icon: "mountain",
    fact: "Nei percorsi di caccia la distanza non si conosce: gli arcieri imparavano a stimarla a occhio.",
    tip: "Allena la stima: a passeggio indovina i metri fino a un albero e poi contali a passi. In gara aiuta più di tante frecce.",
  },
  {
    icon: "mountain",
    fact: "Le sagome 3D di oggi riprendono la caccia: le zone che valgono di più seguono cuore e polmoni dell'animale.",
    tip: "Non mirare al centro del disegno: immagina dove sta il cuore, dietro la spalla, e scegli lì il tuo punto piccolo.",
  },
  {
    icon: "posture",
    fact: "Nel 1549 il vescovo inglese Hugh Latimer raccontava che il padre gli aveva insegnato a «mettere il corpo nell'arco», non a tirare con la sola forza delle braccia.",
    tip: "In trazione avvicina le scapole e tieni il braccio della corda rilassato come un gancio: la mano tira solo con le dita.",
  },
  {
    icon: "hand",
    fact: "Il «Toxophilus» di Roger Ascham, del 1545, è il primo libro sul tiro con l'arco scritto in inglese.",
    tip: "La mano dell'arco spinge, non stringe: se dopo il tiro le nocche sono bianche, stai strozzando l'impugnatura e la freccia va di lato.",
  },
  {
    icon: "hand",
    fact: "La presa mediterranea, un dito sopra la cocca e due sotto, è usata in Europa da secoli.",
    tip: "Ancora sempre nello stesso punto del viso (angolo della bocca o sotto il mento): un centimetro di differenza sposta la freccia di molto a 30 metri.",
  },
  {
    icon: "eye",
    fact: "L'occhio dominante non è sempre dalla stessa parte della mano con cui scrivi.",
    tip: "Scopri il tuo occhio dominante: fai un triangolo con le mani, guarda un punto lontano e chiudi un occhio alla volta. Tira dal lato di quell'occhio.",
  },
  {
    icon: "breath",
    fact: "Nel Kyūdō il respiro accompagna ognuna delle otto fasi del tiro, dalla posizione dei piedi al rilascio.",
    tip: "Respira con calma prima di alzare l'arco, poi espira a metà e resta fermo: il cuore rallenta e la mira trema meno.",
  },
  {
    icon: "timer",
    fact: "Negli scontri diretti delle gare moderne ogni arciere ha 20 secondi per tirare la sua freccia.",
    tip: "Tra ancoraggio e rilascio bastano 2–4 secondi: se la mira non arriva, abbassa l'arco e ricomincia. Saper scaricare è da campioni.",
  },
  {
    icon: "follow",
    fact: "Nel Kyūdō l'ultima fase del tiro si chiama zanshin, «ciò che resta»: il gesto continua anche dopo che la freccia è partita.",
    tip: "Accompagna: dopo il rilascio tieni l'arco puntato e la mano della corda vicino al viso finché non senti la freccia nel paglione.",
  },
  // tradizione italiana e curiosità
  {
    icon: "flag",
    fact: "Nelle città italiane le compagnie di arcieri e balestrieri facevano parte della difesa cittadina; i palii di Gubbio e Sansepolcro ne tengono vivo il ricordo.",
    tip: "La compagnia è anche sicurezza: nessuno va a recuperare finché tutti non hanno finito di tirare, e l'arco si incocca solo sulla linea.",
  },
  {
    icon: "sparkle",
    fact: "Due frecce infilate una nell'altra si chiamano «Robin Hood»: capita quando il gruppo è davvero stretto.",
    tip: "Per non rovinare le frecce buone, quando il gruppo è stretto tira su più visuali o sposta la mira di una zona fra una volée e l'altra.",
  },
  {
    icon: "sparkle",
    fact: "«Avere più frecce al proprio arco» viene proprio dal tiro: più frecce, più possibilità.",
    tip: "In gara, dopo una freccia storta, pensa alla prossima e non a quella: ogni tiro riparte da zero con la stessa sequenza.",
  },
  {
    icon: "sparkle",
    fact: "Il tiro con l'arco è tra i primi sport olimpici aperti alle donne, già ai Giochi del 1904 e del 1908.",
    tip: "Il libbraggio giusto non dipende dall'età o dal sesso ma dal gesto: meglio un arco leggero tirato bene che uno pesante tirato male.",
  },
  {
    icon: "arrow",
    fact: "Il grano, unità di peso delle frecce, è antichissimo: un grano vale circa 0,065 grammi, il peso di un chicco d'orzo.",
    tip: "Con l'arco di legno o tradizionale di solito si sta sopra gli 8–9 grani per libbra: frecce troppo leggere fanno vibrare l'arco e lo affaticano.",
  },
  {
    icon: "bow",
    fact: "Tirare a vuoto, senza freccia, era temuto già un tempo: tutta l'energia finisce nei flettenti.",
    tip: "Non rilasciare mai la corda senza freccia, nemmeno per prova: può crepare i flettenti o spezzare l'arco in mano.",
  },
];

/** Una curiosità a caso, diversa da quella appena vista. */
export function randomCuriosita(not = -1) {
  if (CURIOSITA.length < 2) return 0;
  let i = Math.floor(Math.random() * CURIOSITA.length);
  if (i === not) i = (i + 1) % CURIOSITA.length;
  return i;
}
