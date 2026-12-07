// LP の見本の絵本（すべて架空）。CSS の本棚（ShelfScene.tsx）と
// 曲面の本棚（LandingShelfArchive）が同じデータを使う。書名・クラス名の文言は
// lp-shelf-scene-i18n.test.tsx が確かめているので、変えるときはテストも直す。

import type { Shelf3DCard } from "@/components/shelf3d/Shelf3DExperience";
import type { PageSource } from "@/components/shelf3d/usePageFaces";
import type { ArchiveBook } from "@/components/shelfArchive/types";
import type { PageData } from "@/types";
import type { Locale } from "./copy";

export interface BookData {
  title: string;
  subtitle?: string;
  paletteIdx: number;
  pages: number | null;
  author: string;
  authorColor: string;
  cover: string;
}

export interface ClassRowData {
  title: string;
  count: number;
  books: BookData[];
}

const COVERS_DIR = "/lp/covers/life";

export const FEATURED_BOOKS_JA: BookData[] = [
  { title: "看護師になった私", subtitle: "夜勤明けの空", paletteIdx: 0, pages: 6, author: "ユキ", authorColor: "#D97757", cover: `${COVERS_DIR}/featured-nurse-dawn.webp` },
  { title: "三代目のラーメン屋", subtitle: "父の味を継いで", paletteIdx: 1, pages: 8, author: "ナオ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/featured-ramen-shop.webp` },
  { title: "保育士の毎日", subtitle: "園庭でのひととき", paletteIdx: 2, pages: 5, author: "ミカ", authorColor: "#A9774D", cover: `${COVERS_DIR}/featured-nursery-teacher.webp` },
  { title: "プログラマーの夜", subtitle: "画面の向こうの世界", paletteIdx: 3, pages: 10, author: "ケン", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/featured-programmer-night.webp` },
  { title: "花屋を始めた朝", subtitle: "小さな店からのスタート", paletteIdx: 4, pages: 6, author: "サキ", authorColor: "#C7565E", cover: `${COVERS_DIR}/featured-flower-shop.webp` },
];

export const CLASS_ROWS_JA: ClassRowData[] = [
  {
    title: "3年A組",
    count: 24,
    books: [
      { title: "農家を継いで", subtitle: "実家の畑に立つ", paletteIdx: 5, pages: 4, author: "ハル", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classA-farmer-field.webp` },
      { title: "旅行会社で働く", subtitle: "空港のロビーにて", paletteIdx: 6, pages: 6, author: "リョウ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classA-travel-agent.webp` },
      { title: "獣医になった", subtitle: "動物病院の朝", paletteIdx: 7, pages: 5, author: "アヤ", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classA-veterinarian.webp` },
      { title: "消防士の出動", subtitle: "夜のサイレン", paletteIdx: 8, pages: 5, author: "ジン", authorColor: "#B85478", cover: `${COVERS_DIR}/classA-firefighter.webp` },
      { title: "パン屋の朝", subtitle: "焼きたての香り", paletteIdx: 9, pages: 4, author: "ノブ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classA-bakery-morning.webp` },
      { title: "美容師になって", subtitle: "鏡の前のお客様", paletteIdx: 0, pages: 6, author: "ミナ", authorColor: "#D97757", cover: `${COVERS_DIR}/classA-hairdresser.webp` },
      { title: "工務店の二代目", subtitle: "現場での一日", paletteIdx: 2, pages: 5, author: "タツ", authorColor: "#A9774D", cover: `${COVERS_DIR}/classA-construction.webp` },
    ],
  },
  {
    title: "3年B組",
    count: 22,
    books: [
      { title: "タクシー運転手の夜", subtitle: "街の灯りを乗せて", paletteIdx: 3, pages: 6, author: "コウ", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-taxi-driver.webp` },
      { title: "中学校の音楽教師", subtitle: "放課後の音楽室", paletteIdx: 6, pages: 4, author: "ハナ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classB-music-teacher.webp` },
      { title: "図書館司書になって", subtitle: "静かな書架のあいだ", paletteIdx: 1, pages: 5, author: "ユイ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-librarian.webp` },
      { title: "自動車整備士", subtitle: "工場でのひととき", paletteIdx: 5, pages: 8, author: "シン", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-mechanic.webp` },
      { title: "漁師になった", subtitle: "夜明けの港", paletteIdx: 7, pages: 4, author: "ナル", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classB-fisherman.webp` },
      { title: "介護の仕事", subtitle: "朝の見守り", paletteIdx: 9, pages: 5, author: "テル", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-caregiver.webp` },
      { title: "パティシエの朝", subtitle: "ケーキの仕上げ", paletteIdx: 4, pages: 6, author: "アキ", authorColor: "#C7565E", cover: `${COVERS_DIR}/classB-patissier.webp` },
    ],
  },
  {
    title: "3年C組",
    count: 19,
    books: [
      { title: "イラストレーターの仕事部屋", subtitle: "締め切り前の一枚", paletteIdx: 4, pages: 5, author: "リン", authorColor: "#C7565E", cover: `${COVERS_DIR}/classC-illustrator.webp` },
      { title: "地元に戻って農業", subtitle: "田んぼに立つ朝", paletteIdx: 2, pages: 4, author: "サト", authorColor: "#A9774D", cover: `${COVERS_DIR}/classC-rice-farmer.webp` },
      { title: "助産師になった", subtitle: "産院の夜勤", paletteIdx: 8, pages: 6, author: "マイ", authorColor: "#B85478", cover: `${COVERS_DIR}/classC-midwife.webp` },
      { title: "ITエンジニアの日々", subtitle: "在宅勤務の窓辺", paletteIdx: 1, pages: 4, author: "ヨウ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classC-it-engineer.webp` },
      { title: "雑貨店をひらく", subtitle: "開店準備の朝", paletteIdx: 0, pages: 8, author: "エミ", authorColor: "#D97757", cover: `${COVERS_DIR}/classC-zakka-shop.webp` },
      { title: "高校の体育教師", subtitle: "グラウンドの朝礼", paletteIdx: 6, pages: 5, author: "リカ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classC-pe-teacher.webp` },
      { title: "市役所で働く", subtitle: "窓口のある一日", paletteIdx: 3, pages: 6, author: "イチ", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classC-city-hall.webp` },
    ],
  },
];

const COVERS_DIR_EN = COVERS_DIR;

export const FEATURED_BOOKS_EN: BookData[] = [
  { title: "Becoming a Nurse", subtitle: "Dawn after the night shift", paletteIdx: 0, pages: 6, author: "Yuki", authorColor: "#D97757", cover: `${COVERS_DIR_EN}/featured-nurse-dawn.webp` },
  { title: "Third-Generation Ramen", subtitle: "Carrying on my father's recipe", paletteIdx: 1, pages: 8, author: "Nao", authorColor: "#3F6F4F", cover: `${COVERS_DIR_EN}/featured-ramen-shop.webp` },
  { title: "Life as a Nursery Teacher", subtitle: "Afternoons in the schoolyard", paletteIdx: 2, pages: 5, author: "Mika", authorColor: "#A9774D", cover: `${COVERS_DIR_EN}/featured-nursery-teacher.webp` },
  { title: "A Programmer's Night", subtitle: "World behind the screen", paletteIdx: 3, pages: 10, author: "Ken", authorColor: "#7A5AE0", cover: `${COVERS_DIR_EN}/featured-programmer-night.webp` },
  { title: "Opening a Flower Shop", subtitle: "The morning it all began", paletteIdx: 4, pages: 6, author: "Saki", authorColor: "#C7565E", cover: `${COVERS_DIR_EN}/featured-flower-shop.webp` },
];

export const CLASS_ROWS_EN: ClassRowData[] = [
  {
    title: "Class 3-A",
    count: 24,
    books: [
      { title: "Taking Over the Farm", subtitle: "Back on my family's land", paletteIdx: 5, pages: 4, author: "Hal", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classA-farmer-field.webp` },
      { title: "Life at a Travel Agency", subtitle: "Airport lobby, every day", paletteIdx: 6, pages: 6, author: "Leo", authorColor: "#C99C42", cover: `${COVERS_DIR}/classA-travel-agent.webp` },
      { title: "Becoming a Vet", subtitle: "Mornings at the animal clinic", paletteIdx: 7, pages: 5, author: "Ava", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classA-veterinarian.webp` },
      { title: "On Call as a Firefighter", subtitle: "Sirens in the night", paletteIdx: 8, pages: 5, author: "Jin", authorColor: "#B85478", cover: `${COVERS_DIR}/classA-firefighter.webp` },
      { title: "The Bakery at Dawn", subtitle: "Smell of fresh bread", paletteIdx: 9, pages: 4, author: "Nobu", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classA-bakery-morning.webp` },
      { title: "Becoming a Hairstylist", subtitle: "In front of the mirror", paletteIdx: 0, pages: 6, author: "Mina", authorColor: "#D97757", cover: `${COVERS_DIR}/classA-hairdresser.webp` },
      { title: "Running the Family Business", subtitle: "A day on the job site", paletteIdx: 2, pages: 5, author: "Tats", authorColor: "#A9774D", cover: `${COVERS_DIR}/classA-construction.webp` },
    ],
  },
  {
    title: "Class 3-B",
    count: 22,
    books: [
      { title: "Night Shifts as a Taxi Driver", subtitle: "City lights in the mirror", paletteIdx: 3, pages: 6, author: "Ko", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-taxi-driver.webp` },
      { title: "Teaching Music at Middle School", subtitle: "After school in the music room", paletteIdx: 6, pages: 4, author: "Hana", authorColor: "#C99C42", cover: `${COVERS_DIR}/classB-music-teacher.webp` },
      { title: "A Life in the Library", subtitle: "Between the quiet stacks", paletteIdx: 1, pages: 5, author: "Yui", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-librarian.webp` },
      { title: "Car Mechanic", subtitle: "A moment at the garage", paletteIdx: 5, pages: 8, author: "Shin", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-mechanic.webp` },
      { title: "Becoming a Fisherman", subtitle: "The harbor at dawn", paletteIdx: 7, pages: 4, author: "Naru", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classB-fisherman.webp` },
      { title: "Working in Care", subtitle: "Morning rounds", paletteIdx: 9, pages: 5, author: "Teru", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-caregiver.webp` },
      { title: "Mornings as a Pastry Chef", subtitle: "Finishing the cake", paletteIdx: 4, pages: 6, author: "Aki", authorColor: "#C7565E", cover: `${COVERS_DIR}/classB-patissier.webp` },
    ],
  },
  {
    title: "Class 3-C",
    count: 19,
    books: [
      { title: "Life as an Illustrator", subtitle: "One last drawing before the deadline", paletteIdx: 4, pages: 5, author: "Lin", authorColor: "#C7565E", cover: `${COVERS_DIR}/classC-illustrator.webp` },
      { title: "Back Home, Back to Farming", subtitle: "Standing in the rice fields", paletteIdx: 2, pages: 4, author: "Sato", authorColor: "#A9774D", cover: `${COVERS_DIR}/classC-rice-farmer.webp` },
      { title: "Becoming a Midwife", subtitle: "Night shift at the maternity ward", paletteIdx: 8, pages: 6, author: "Mai", authorColor: "#B85478", cover: `${COVERS_DIR}/classC-midwife.webp` },
      { title: "Days as an IT Engineer", subtitle: "Working from the window", paletteIdx: 1, pages: 4, author: "Yo", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classC-it-engineer.webp` },
      { title: "Opening a Gift Shop", subtitle: "Before the doors open", paletteIdx: 0, pages: 8, author: "Emi", authorColor: "#D97757", cover: `${COVERS_DIR}/classC-zakka-shop.webp` },
      { title: "Teaching P.E. at High School", subtitle: "Morning assembly on the field", paletteIdx: 6, pages: 5, author: "Rika", authorColor: "#C99C42", cover: `${COVERS_DIR}/classC-pe-teacher.webp` },
      { title: "Working at City Hall", subtitle: "A day at the service window", paletteIdx: 3, pages: 6, author: "Ichi", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classC-city-hall.webp` },
    ],
  },
];

// --- 見本の曲面の本棚・3D 本棚用 ----------------------------------------------

// 見本のページに使う挿絵。表紙と同じ絵ばかりにならないよう、全体から順に回す。
const PAGE_ILLUSTRATIONS = [
  ...FEATURED_BOOKS_JA.map((book) => book.cover),
  ...CLASS_ROWS_JA.flatMap((row) => row.books.map((book) => book.cover)),
];

const SAMPLE_STYLES = [
  "watercolor",
  "storybook",
  "showa_retro",
  "anime_fantasy",
  "oil_painting",
  "pencil_sketch",
  "crayon",
  "pop_art",
  "ink_wash",
  "ukiyoe",
] as const;

/** 表紙の画像名から、言語に依らない安定した id を作る（布の色・寸法はここから決まる）。 */
function sampleBookId(book: BookData): string {
  const file = book.cover.split("/").pop() ?? book.title;
  return `lp-${file.replace(/\.[a-z]+$/, "")}`;
}

export function toShelf3DCards(books: readonly BookData[]): Shelf3DCard[] {
  return books.map((book) => ({
    id: sampleBookId(book),
    title: book.title,
    authorName: book.author,
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt: "2026-01-01T00:00:00.000Z",
    coverImagePath: book.cover,
    likeCount: 0,
    commentCount: 0,
    publicShareUuid: null,
  }));
}

export function toArchiveBooks(books: readonly BookData[]): ArchiveBook[] {
  return books.map((book) => ({
    id: sampleBookId(book),
    title: book.title,
    subtitle: book.subtitle ?? null,
    authorName: book.author,
    isLatest: true,
    illustrationStyle: SAMPLE_STYLES[book.paletteIdx % SAMPLE_STYLES.length],
    status: "completed",
    createdAt: "2026-01-01T00:00:00.000Z",
    coverImagePath: book.cover,
    likeCount: 0,
    commentCount: 0,
    publicShareUuid: null,
  }));
}

function pageTexts(book: BookData, locale: Locale): string[] {
  const subtitle = book.subtitle ?? book.title;
  if (locale === "en") {
    return [
      `${subtitle}. If I could show my teenage self one thing, it would be this.`,
      "The days with my classmates quietly led me to the work I do now.",
      `"${book.title}" — ${book.author}'s story so far, and what comes next.`,
      "At the reunion, we opened this book together and laughed like we used to.",
    ];
  }
  return [
    `${subtitle}。あの頃の自分に、いまの私を見せてあげたい。`,
    "クラスのみんなと過ごした日々が、いまの仕事にそっとつながっている。",
    `「${book.title}」——${book.author}さんの、これまでとこれから。`,
    "同窓会の日、この一冊をみんなで開いて、あの頃みたいに笑った。",
  ];
}

/** 見本の絵本のページ（4 ページ）。通信せずに返す。 */
export function samplePages(bookId: string, books: readonly BookData[], locale: Locale): PageSource[] {
  const index = books.findIndex((book) => sampleBookId(book) === bookId);
  const book = books[Math.max(0, index)];
  const start = PAGE_ILLUSTRATIONS.indexOf(book.cover);
  return pageTexts(book, locale).map((text, page) => ({
    index: page,
    text,
    imagePath:
      page === 0
        ? book.cover
        : PAGE_ILLUSTRATIONS[(start + page * 5) % PAGE_ILLUSTRATIONS.length],
  }));
}

/** 曲面の本棚（ShelfArchive）用の見本ページ。通信せずに PageData を返す。 */
export function sampleArchivePages(bookId: string, books: readonly BookData[], locale: Locale): PageData[] {
  return samplePages(bookId, books, locale).map((page) => ({
    id: `${bookId}-page-${page.index}`,
    pageIndex: page.index,
    text: page.text,
    imagePath: page.imagePath ?? null,
    imageStatus: "completed",
  }));
}

export function featuredBooks(locale: Locale): BookData[] {
  return locale === "en" ? FEATURED_BOOKS_EN : FEATURED_BOOKS_JA;
}

export function classRows(locale: Locale): ClassRowData[] {
  return locale === "en" ? CLASS_ROWS_EN : CLASS_ROWS_JA;
}

/** ヒーローの棚に並べる 8 冊（注目の 5 冊と、3年B組から 3 冊）。 */
export function heroBooks(locale: Locale): BookData[] {
  return [...featuredBooks(locale), ...classRows(locale)[1].books.slice(0, 3)];
}
