interface CoverFaceProps {
  title: string;
  coverImagePath: string | null;
}

export default function CoverFace({ title, coverImagePath }: CoverFaceProps) {
  return (
    <div className="picture-book-cover h-full min-h-[420px] sm:min-h-[560px] p-3 sm:p-4">
      <div className="picture-book-cover__panel">
        {coverImagePath ? (
          <img
            src={coverImagePath}
            alt="表紙"
            className="picture-book-cover__image"
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-charcoal-light">
            表紙イラストを準備中
          </div>
        )}
        <div className="picture-book-cover__title-strip">
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal leading-tight line-clamp-2">
            {title}
          </h2>
          <p className="mt-1 text-[10px] sm:text-xs font-bold tracking-[0.2em] text-charcoal-light/60 uppercase">
            Omoide Ehon
          </p>
        </div>
      </div>
    </div>
  );
}
