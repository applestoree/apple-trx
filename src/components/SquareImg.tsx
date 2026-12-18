type SquareImgProps = {
  src: string | null | undefined;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  fallback?: string;
};

export function SquareImg({ src, alt, className = "", loading, fallback = "TRX" }: SquareImgProps) {
  return (
    <div className={className ? `square-img ${className}` : "square-img"}>
      {src ? <img src={src} alt={alt} loading={loading} /> : <span>{fallback}</span>}
    </div>
  );
}
