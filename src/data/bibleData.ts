export interface BibleBookMeta {
  name: string;
  testament: 'AT' | 'NT';
  chapters: number;
}

export const BIBLE_BOOKS: BibleBookMeta[] = [
  // Antiguo Testamento
  { name: 'Génesis', testament: 'AT', chapters: 50 },
  { name: 'Éxodo', testament: 'AT', chapters: 40 },
  { name: 'Levítico', testament: 'AT', chapters: 27 },
  { name: 'Números', testament: 'AT', chapters: 36 },
  { name: 'Deuteronomio', testament: 'AT', chapters: 34 },
  { name: 'Josué', testament: 'AT', chapters: 24 },
  { name: 'Jueces', testament: 'AT', chapters: 21 },
  { name: 'Rut', testament: 'AT', chapters: 4 },
  { name: '1 Samuel', testament: 'AT', chapters: 31 },
  { name: '2 Samuel', testament: 'AT', chapters: 24 },
  { name: '1 Reyes', testament: 'AT', chapters: 22 },
  { name: '2 Reyes', testament: 'AT', chapters: 25 },
  { name: '1 Crónicas', testament: 'AT', chapters: 29 },
  { name: '2 Crónicas', testament: 'AT', chapters: 36 },
  { name: 'Esdras', testament: 'AT', chapters: 10 },
  { name: 'Nehemías', testament: 'AT', chapters: 13 },
  { name: 'Ester', testament: 'AT', chapters: 10 },
  { name: 'Job', testament: 'AT', chapters: 42 },
  { name: 'Salmos', testament: 'AT', chapters: 150 },
  { name: 'Proverbios', testament: 'AT', chapters: 31 },
  { name: 'Eclesiastés', testament: 'AT', chapters: 12 },
  { name: 'Cantares', testament: 'AT', chapters: 8 },
  { name: 'Isaías', testament: 'AT', chapters: 66 },
  { name: 'Jeremías', testament: 'AT', chapters: 52 },
  { name: 'Lamentaciones', testament: 'AT', chapters: 5 },
  { name: 'Ezequiel', testament: 'AT', chapters: 48 },
  { name: 'Daniel', testament: 'AT', chapters: 12 },
  { name: 'Oseas', testament: 'AT', chapters: 14 },
  { name: 'Joel', testament: 'AT', chapters: 3 },
  { name: 'Amós', testament: 'AT', chapters: 9 },
  { name: 'Abdías', testament: 'AT', chapters: 1 },
  { name: 'Jonás', testament: 'AT', chapters: 4 },
  { name: 'Miqueas', testament: 'AT', chapters: 7 },
  { name: 'Nahúm', testament: 'AT', chapters: 3 },
  { name: 'Habacuc', testament: 'AT', chapters: 3 },
  { name: 'Sofonías', testament: 'AT', chapters: 3 },
  { name: 'Hageo', testament: 'AT', chapters: 2 },
  { name: 'Zacarías', testament: 'AT', chapters: 14 },
  { name: 'Malaquías', testament: 'AT', chapters: 4 },
  // Nuevo Testamento
  { name: 'Mateo', testament: 'NT', chapters: 28 },
  { name: 'Marcos', testament: 'NT', chapters: 16 },
  { name: 'Lucas', testament: 'NT', chapters: 24 },
  { name: 'Juan', testament: 'NT', chapters: 21 },
  { name: 'Hechos', testament: 'NT', chapters: 28 },
  { name: 'Romanos', testament: 'NT', chapters: 16 },
  { name: '1 Corintios', testament: 'NT', chapters: 16 },
  { name: '2 Corintios', testament: 'NT', chapters: 13 },
  { name: 'Gálatas', testament: 'NT', chapters: 6 },
  { name: 'Efesios', testament: 'NT', chapters: 6 },
  { name: 'Filipenses', testament: 'NT', chapters: 4 },
  { name: 'Colosenses', testament: 'NT', chapters: 4 },
  { name: '1 Tesalonicenses', testament: 'NT', chapters: 5 },
  { name: '2 Tesalonicenses', testament: 'NT', chapters: 3 },
  { name: '1 Timoteo', testament: 'NT', chapters: 6 },
  { name: '2 Timoteo', testament: 'NT', chapters: 4 },
  { name: 'Tito', testament: 'NT', chapters: 3 },
  { name: 'Filemón', testament: 'NT', chapters: 1 },
  { name: 'Hebreos', testament: 'NT', chapters: 13 },
  { name: 'Santiago', testament: 'NT', chapters: 5 },
  { name: '1 Pedro', testament: 'NT', chapters: 5 },
  { name: '2 Pedro', testament: 'NT', chapters: 3 },
  { name: '1 Juan', testament: 'NT', chapters: 5 },
  { name: '2 Juan', testament: 'NT', chapters: 1 },
  { name: '3 Juan', testament: 'NT', chapters: 1 },
  { name: 'Judas', testament: 'NT', chapters: 1 },
  { name: 'Apocalipsis', testament: 'NT', chapters: 22 },
];

export const BIBLE_TRANSLATIONS = [
  { id: 'RV1960', name: 'Reina-Valera 1960 (RV1960)', isPublicDomain: false },
  { id: 'RVR1909', name: 'Reina-Valera 1909 (Dominio Público)', isPublicDomain: true },
  { id: 'NTV', name: 'Nueva Traducción Viviente (NTV)', isPublicDomain: false },
  { id: 'LBLA', name: 'La Biblia de las Américas (LBLA)', isPublicDomain: false },
  { id: 'PERSONAL', name: 'Traducción Personal / Autorizada (Manual)', isPublicDomain: false },
];

export function getBibleBookNumber(bookName: string): number {
  const idx = BIBLE_BOOKS.findIndex((b) => b.name === bookName);
  return idx >= 0 ? idx + 1 : 19;
}

export function getBibleBookNameByNumber(bookNumber: number): string {
  return BIBLE_BOOKS[bookNumber - 1]?.name || 'Salmos';
}

// Public Domain Reina-Valera 1909 core preaching chapters & key passages.
// Chapters not included here explicitly invite manual entry or import so no verses are ever fabricated.
export const RVR1909_CHAPTERS: Record<string, Record<number, Record<number, string>>> = {
  Génesis: {
    1: {
      1: 'En el principio crió Dios los cielos y la tierra.',
      2: 'Y la tierra estaba desordenada y vacía, y las tinieblas estaban sobre la haz del abismo, y el Espíritu de Dios se movía sobre la haz de las aguas.',
      3: 'Y dijo Dios: Sea la luz: y fué la luz.',
      27: 'Y crió Dios al hombre á su imagen, á imagen de Dios lo crió; varón y hembra los crió.',
    },
  },
  Josué: {
    1: {
      8: 'Este libro de la ley nunca se apartará de tu boca: antes de día y de noche meditarás en él, para que guardes y hagas conforme á todo lo que en él está escrito: porque entonces harás prosperar tu camino, y todo te saldrá bien.',
      9: 'Mira que te mando que te esfuerces y seas valiente: no temas ni desmayes, porque Jehová tu Dios será contigo en donde quiera que fueres.',
    },
  },
  Salmos: {
    1: {
      1: 'Bienaventurado el varón que no anduvo en consejo de malos, ni estuvo en camino de pecadores, ni en silla de escarnecedores se ha sentado;',
      2: 'Antes en la ley de Jehová está su delicia, y en su ley medita de día y de noche.',
      3: 'Y será como el árbol plantado junto á arroyos de aguas, que da su fruto en su tiempo, y su hoja no cae; y todo lo que hace, prosperará.',
    },
    23: {
      1: 'Jehová es mi pastor; nada me faltará.',
      2: 'En lugares de delicados pastos me hará yacer: junto á aguas de reposo me pastoreará.',
      3: 'Confortará mi alma; guiaráme por sendas de justicia por amor de su nombre.',
      4: 'Aunque ande en valle de sombra de muerte, no temeré mal alguno; porque tú estarás conmigo: tu vara y tu cayado me infundirán aliento.',
      5: 'Aderezarás mesa delante de mí, en presencia de mis angustiadores: ungiste mi cabeza con aceite: mi copa está rebosando.',
      6: 'Ciertamente el bien y la misericordia me seguirán todos los días de mi vida: y en la casa de Jehová moraré por largos días.',
    },
    27: {
      1: 'Jehová es mi luz y mi salvación: ¿de quién temeré? Jehová es la fortaleza de mi vida: ¿de quién he de atemorizarme?',
      4: 'Una cosa he demandado á Jehová, ésta buscaré: que esté yo en la casa de Jehová todos los días de mi vida, para contemplar la hermosura de Jehová, y para inquirir en su templo.',
    },
    46: {
      1: 'Dios es nuestro amparo y fortaleza, nuestro pronto auxilio en las tribulaciones.',
      10: 'Estad quietos, y conoced que yo soy Dios: ensalzado he de ser entre las gentes, ensalzado seré en la tierra.',
    },
    91: {
      1: 'El que habita al abrigo del Altísimo, morará bajo la sombra del Omnipotente.',
      2: 'Diré yo á Jehová: Esperanza mía, y castillo mío; mi Dios, en él confiaré.',
    },
    119: {
      105: 'Lámpara es á mis pies tu palabra, y lumbrera á mi camino.',
    },
    121: {
      1: 'Alzaré mis ojos á los montes, de donde vendrá mi socorro.',
      2: 'Mi socorro viene de Jehová, que hizo los cielos y la tierra.',
    },
  },
  Proverbios: {
    3: {
      5: 'Fíate de Jehová de todo tu corazón, y no estribes en tu prudencia.',
      6: 'Reconócelo en todos tus caminos, y él enderezará tus veredas.',
    },
  },
  Isaías: {
    40: {
      29: 'El da esfuerzo al cansado, y multiplica las fuerzas al que no tiene ningunas.',
      31: 'Mas los que esperan á Jehová tendrán nuevas fuerzas; levantarán las alas como águilas, correrán, y no se cansarán, caminarán, y no se fatigarán.',
    },
    41: {
      10: 'No temas, que yo soy contigo; no desmayes, que yo soy tu Dios que te esfuerzo: siempre te ayudaré, siempre te sustentaré con la diestra de mi justicia.',
    },
  },
  Jeremías: {
    29: {
      11: 'Porque yo sé los pensamientos que tengo acerca de vosotros, dice Jehová, pensamientos de paz, y no de mal, para daros el fin que esperáis.',
      12: 'Entonces me invocaréis, é iréis y oraréis á mí, y yo os oiré.',
      13: 'Y me buscaréis y hallaréis, porque me buscaréis de todo vuestro corazón.',
    },
  },
  Mateo: {
    5: {
      3: 'Bienaventurados los pobres en espíritu: porque de ellos es el reino de los cielos.',
      14: 'Vosotros sois la luz del mundo: una ciudad asentada sobre un monte no se puede esconder.',
      16: 'Así alumbre vuestra luz delante de los hombres, para que vean vuestras obras buenas, y glorifiquen á vuestro Padre que está en los cielos.',
    },
    6: {
      33: 'Mas buscad primeramente el reino de Dios y su justicia, y todas estas cosas os serán añadidas.',
    },
    11: {
      28: 'Venid á mí todos los que estáis trabajados y cargados, que yo os haré descansar.',
      29: 'Llevad mi yugo sobre vosotros, y aprended de mí, que soy manso y humilde de corazón; y hallaréis descanso para vuestras almas.',
    },
    28: {
      18: 'Y llegando Jesús, les habló, diciendo: Toda potestad me es dada en el cielo y en la tierra.',
      19: 'Por tanto, id, y doctrinad á todos los Gentiles, bautizándolos en el nombre del Padre, y del Hijo, y del Espíritu Santo:',
      20: 'Enseñándoles que guarden todas las cosas que os he mandado: y he aquí, yo estoy con vosotros todos los días, hasta el fin del mundo. Amén.',
    },
  },
  Lucas: {
    2: {
      41: 'É iban sus padres todos los años á Jerusalem en la fiesta de la Pascua.',
      42: 'Y cuando fué de doce años, subieron ellos á Jerusalem conforme á la costumbre de la fiesta.',
      43: 'Y acabados los días, volviendo ellos, quedóse el niño Jesús en Jerusalem, sin saberlo José y su madre.',
      44: 'Y pensando que estaba en la compañía, anduvieron camino de un día; y le buscaban entre los parientes y entre los conocidos;',
      45: 'Mas como no le hallasen, volvieron á Jerusalem en busca suya.',
      46: 'Y aconteció que tres días después le hallaron en el templo, sentado en medio de los doctores, oyéndoles y preguntándoles.',
      47: 'Y todos los que le oían, estaban atónitos de su entendimiento y respuestas.',
      48: 'Y cuando le vieron, se maravillaron; y díjole su madre: Hijo, ¿por qué nos has hecho así? He aquí, tu padre y yo te hemos buscado con dolor.',
      49: 'Entonces él les dice: ¿Qué hay? ¿por qué me buscabais? ¿No sabíais que en los negocios de mi Padre me conviene estar?',
      50: 'Mas ellos no entendieron las palabras que les habló.',
      51: 'Y descendió con ellos, y vino á Nazaret, y estaba sujeto á ellos. Y su madre guardaba todas estas cosas en su corazón.',
      52: 'Y Jesús crecía en sabiduría, y en edad, y en gracia para con Dios y los hombres.',
    },
  },
  Juan: {
    1: {
      1: 'En el principio era el Verbo, y el Verbo era con Dios, y el Verbo era Dios.',
      14: 'Y aquel Verbo fué hecho carne, y habitó entre nosotros (y vimos su gloria, gloria como del unigénito del Padre), lleno de gracia y de verdad.',
    },
    3: {
      16: 'Porque de tal manera amó Dios al mundo, que ha dado á su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.',
      17: 'Porque no envió Dios á su Hijo al mundo, para que condene al mundo, mas para que el mundo sea salvo por él.',
    },
    8: {
      32: 'Y conoceréis la verdad, y la verdad os libertará.',
    },
    14: {
      6: 'Jesús le dice: Yo soy el camino, y la verdad, y la vida: nadie viene al Padre, sino por mí.',
      27: 'La paz os dejo, mi paz os doy: no como el mundo la da, yo os la doy. No se turbe vuestro corazón, ni tenga miedo.',
    },
    15: {
      5: 'Yo soy la vid, vosotros los pámpanos: el que está en mí, y yo en él, éste lleva mucho fruto; porque sin mí nada podéis hacer.',
    },
  },
  Hechos: {
    1: {
      8: 'Mas recibiréis la virtud del Espíritu Santo que vendrá sobre vosotros; y me sereís testigos en Jerusalem, y en toda Judea, y Samaria, y hasta lo último de la tierra.',
    },
  },
  Romanos: {
    8: {
      1: 'Ahora pues, ninguna condenación hay para los que están en Cristo Jesús, los que no andan conforme á la carne, mas conforme al espíritu.',
      28: 'Y sabemos que á los que á Dios aman, todas las cosas les ayudan á bien, es á saber, á los que conforme al propósito son llamados.',
      38: 'Por lo cual estoy cierto que ni la muerte, ni la vida, ni ángeles, ni principados, ni potestades, ni lo presente, ni lo por venir,',
      39: 'Ni lo alto, ni lo bajo, ni ninguna criatura nos podrá apartar del amor de Dios, que es en Cristo Jesús Señor nuestro.',
    },
    12: {
      2: 'Y no os conforméis á este siglo; mas reformaos por la renovación de vuestro entendimiento, para que experimentéis cuál sea la buena voluntad de Dios, agradable y perfecta.',
    },
  },
  '1 Corintios': {
    13: {
      4: 'La caridad es sufrida, es benigna; la caridad no tiene envidia, la caridad no hace sinrazón, no se ensancha;',
      7: 'Todo lo sufre, todo lo cree, todo lo espera, todo lo soporta.',
      13: 'Y ahora permanecen la fe, la esperanza, y la caridad, estas tres: empero la mayor de ellas es la caridad.',
    },
  },
  '2 Corintios': {
    5: {
      17: 'De modo que si alguno está en Cristo, nueva criatura es: las cosas viejas pasaron; he aquí todas son hechas nuevas.',
    },
  },
  Gálatas: {
    5: {
      22: 'Mas el fruto del Espíritu es: caridad, gozo, paz, tolerancia, benignidad, bondad, fe,',
      23: 'Mansedumbre, templanza: contra tales cosas no hay ley.',
    },
  },
  Efesios: {
    2: {
      8: 'Porque por gracia sois salvos por la fe; y esto no de vosotros, pues es don de Dios:',
      9: 'No por obras, para que nadie se gloríe.',
    },
    6: {
      10: 'Por lo demás, hermanos míos, confortaos en el Señor, y en la potencia de su fortaleza.',
      11: 'Vestíos de toda la armadura de Dios, para que podáis estar firmes contra las asechanzas del diablo.',
    },
  },
  Filipenses: {
    4: {
      6: 'Por nada estéis afanosos; sino sean notorias vuestras peticiones delante de Dios en toda oración y ruego, con hacimiento de gracias.',
      7: 'Y la paz de Dios, que sobrepuja todo entendimiento, guardará vuestros corazones y vuestros entendimientos en Cristo Jesús.',
      13: 'Todo lo puedo en Cristo que me fortalece.',
    },
  },
  '2 Timoteo': {
    1: {
      7: 'Porque no nos ha dado Dios el espíritu de temor, sino el de fortaleza, y de amor, y de templanza.',
    },
    3: {
      16: 'Toda Escritura es inspirada divinamente y útil para enseñar, para redargüir, para corregir, para instituir en justicia,',
    },
  },
  Hebreos: {
    11: {
      1: 'Es pues la fe la sustancia de las cosas que se esperan, la demostración de las cosas que no se ven.',
      6: 'Empero sin fe es imposible agradar á Dios; porque es menester que el que á Dios se allega, crea que le hay, y que es galardonador de los que le buscan.',
    },
    12: {
      2: 'Puestos los ojos en el autor y consumador de la fe, en Jesús; el cual, habiéndole sido propuesto gozo, sufrió la cruz, menospreciando la vergüenza, y sentóse á la diestra del trono de Dios.',
    },
  },
  Santiago: {
    1: {
      5: 'Y si alguno de vosotros tiene falta de sabiduría, demándela á Dios, el cual da á todos abundantemente, y no zahiere; y le será dada.',
    },
  },
  '1 Juan': {
    4: {
      8: 'El que no ama, no conoce á Dios; porque Dios es amor.',
    },
  },
  Apocalipsis: {
    21: {
      4: 'Y limpiará Dios toda lágrima de los ojos de ellos; y la muerte no será más; y no habrá más llanto, ni clamor, ni dolor: porque las primeras cosas son pasadas.',
    },
  },
};

export interface BibleVerseResult {
  book: string;
  chapter: number;
  verse: number;
  text: string;
  translation: string;
}

export function searchBibleVerses(
  queryText: string,
  translation: string,
  customVerses: { translationName: string; book: string; chapter: number; verse: number; text: string }[]
): BibleVerseResult[] {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];
  const results: BibleVerseResult[] = [];

  if (translation === 'RVR1909') {
    for (const [book, chapters] of Object.entries(RVR1909_CHAPTERS)) {
      for (const [chapStr, verses] of Object.entries(chapters)) {
        for (const [verseStr, text] of Object.entries(verses)) {
          const ref = `${book} ${chapStr}:${verseStr}`.toLowerCase();
          if (text.toLowerCase().includes(q) || ref.includes(q)) {
            results.push({
              book,
              chapter: Number(chapStr),
              verse: Number(verseStr),
              text,
              translation: 'Reina-Valera 1909',
            });
          }
        }
      }
    }
  }

  for (const cv of customVerses) {
    const ref = `${cv.book} ${cv.chapter}:${cv.verse}`.toLowerCase();
    if (cv.text.toLowerCase().includes(q) || ref.includes(q)) {
      results.push({
        book: cv.book,
        chapter: cv.chapter,
        verse: cv.verse,
        text: cv.text,
        translation: cv.translationName,
      });
    }
  }

  return results.slice(0, 40);
}

const normalizeBookText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export interface ParsedBibleRef {
  book: string;
  chapter: number;
  verses: number[];
}

export function parseBibleReference(input: string): ParsedBibleRef | null {
  const cleaned = input
    .trim()
    .replace(/^(rvr?\s*1909|rvr?\s*1960|rv|ntv|lbla|nvi)\b[\s:.-]*/i, '')
    .trim();
  if (!cleaned) return null;

  const match = cleaned.match(/^([1-3]?\s*[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ\s]+?)\s+(\d{1,3})(?:[:.\s]+(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?)?$/);
  if (!match) return null;

  const rawBook = normalizeBookText(match[1]);
  const bookMeta = BIBLE_BOOKS.find((b) => {
    const norm = normalizeBookText(b.name);
    return norm === rawBook || norm.startsWith(rawBook) || rawBook.startsWith(norm);
  });
  if (!bookMeta) return null;

  const chapter = Math.max(1, Math.min(bookMeta.chapters, Number(match[2]) || 1));
  const startVerse = match[3] ? Number(match[3]) : null;
  const endVerse = match[4] ? Number(match[4]) : null;

  const verses: number[] = [];
  if (startVerse && startVerse >= 1 && startVerse <= 200) {
    const end = endVerse && endVerse >= startVerse && endVerse <= 200 ? endVerse : startVerse;
    for (let v = startVerse; v <= Math.min(end, startVerse + 30); v++) {
      verses.push(v);
    }
  }

  return {
    book: bookMeta.name,
    chapter,
    verses,
  };
}
