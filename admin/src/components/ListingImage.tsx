import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { resolveImageUrl } from '../lib/format';

interface ListingImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
}

export function ListingImage({
  src,
  alt,
  className = 'h-12 w-12 rounded-xl object-cover',
  fallbackClassName = 'h-12 w-12 rounded-xl',
  iconClassName = 'h-4 w-4',
}: ListingImageProps) {
  const resolved = resolveImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center border border-slate-200 bg-slate-100 text-slate-400 ${fallbackClassName}`}
        title="Image unavailable"
      >
        <ImageOff className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
