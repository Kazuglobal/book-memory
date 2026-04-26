import Image from "next/image";

const shelfBooks = [
  {
    key: "one",
    title: "あの頃のぼくら",
    subtitle: "みんなで",
    src: "/lp/showcase-watercolor.png",
  },
  {
    key: "two",
    title: "旅と、仕事と、",
    subtitle: "これからのこと",
    src: "/books/cmnrnksns001le557dptcv9t5/page-00.png",
  },
  {
    key: "three",
    title: "母になって",
    subtitle: "気づいたこと",
    src: "/lp/showcase-showa.png",
  },
  {
    key: "four",
    title: "いま、やりたい",
    subtitle: "100のこと",
    src: "/books/cmo773d72000y13yr3mwioxox/page-00.png",
  },
] as const;

export default function HeroVisual() {
  return (
    <div className="lp-hero-scene" data-testid="hero-visual-scene" aria-hidden="true">
      <div className="lp-hero-scene__ambient" />
      <div className="lp-hero-scene__leaf-shadow" />
      <div className="lp-hero-scene__desk-light" />

      <div className="lp-hero-scene__shelf">
        <div className="lp-hero-scene__shelf-books">
          {shelfBooks.map((book) => (
            <article
              key={book.key}
              className={`lp-hero-scene__shelf-book lp-hero-scene__shelf-book--${book.key}`}
            >
              <div className="lp-hero-scene__shelf-book-title">
                <span>{book.title}</span>
                <small>{book.subtitle}</small>
              </div>
              <div className="lp-hero-scene__shelf-book-art">
                <Image
                  src={book.src}
                  alt=""
                  fill
                  sizes="(min-width: 1280px) 140px, (min-width: 768px) 12vw, 28vw"
                  className="lp-hero-scene__art-image"
                />
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="lp-hero-scene__booklet">
        <div className="lp-hero-scene__booklet-sheets" />
        <div className="lp-hero-scene__booklet-cover">
          <Image
            src="/lp/hero-reunion-bookshelf.png"
            alt=""
            fill
            sizes="(min-width: 1280px) 180px, 22vw"
            className="lp-hero-scene__art-image"
          />
        </div>
      </div>

      <div className="lp-hero-scene__open-book">
        <div className="lp-hero-scene__open-book-stack lp-hero-scene__open-book-stack--back" />
        <div className="lp-hero-scene__open-book-stack lp-hero-scene__open-book-stack--mid" />
        <div className="lp-hero-scene__open-book-surface">
          <div className="lp-hero-scene__open-gutter" />

          <section className="lp-hero-scene__open-page lp-hero-scene__open-page--left">
            <div className="lp-hero-scene__page-copy">
              <span className="lp-hero-scene__page-eyebrow">MEMORIES</span>
              <p>再会の前に、</p>
              <p>それぞれの今を</p>
              <p>少しだけ知っておく。</p>
            </div>
            <div className="lp-hero-scene__page-art lp-hero-scene__page-art--meeting">
              <Image
                src="/lp/showcase-showa.png"
                alt=""
                fill
                sizes="(min-width: 1280px) 260px, 34vw"
                className="lp-hero-scene__art-image"
              />
            </div>
          </section>

          <section className="lp-hero-scene__open-page lp-hero-scene__open-page--right">
            <div className="lp-hero-scene__page-art lp-hero-scene__page-art--landscape">
              <Image
                src="/lp/hero-reunion-bookshelf.png"
                alt=""
                fill
                sizes="(min-width: 1280px) 260px, 34vw"
                className="lp-hero-scene__art-image"
              />
            </div>
          </section>
        </div>
      </div>

      <div className="lp-hero-scene__badge">
        <strong>質問に答えるだけ</strong>
      </div>

      <div className="lp-hero-scene__flowers">
        <span className="lp-hero-scene__flower-stem lp-hero-scene__flower-stem--one" />
        <span className="lp-hero-scene__flower-stem lp-hero-scene__flower-stem--two" />
        <span className="lp-hero-scene__flower-stem lp-hero-scene__flower-stem--three" />
      </div>
    </div>
  );
}
