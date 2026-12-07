import { useState } from 'react';
import { coinMeta } from '../lib/coins';

interface CoinIconProps {
  coinId: string;
  image?: string;
  size?: number;
  variant?: 'soft' | 'token';
}

/** Live coin icon from the market API with the design's glyph as the loading/failure fallback. */
export function CoinIcon({ coinId, image, size = 40, variant = 'soft' }: CoinIconProps) {
  const [failed, setFailed] = useState(false);
  const meta = coinMeta(coinId);
  const showImg = image && !failed;
  if (coinId === 'usd') {
    return (
      <span className={`coin coin--${variant}`} style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden>
        $
      </span>
    );
  }
  return (
    <span className={`coin coin--${variant}`} style={{ width: size, height: size, fontSize: size * 0.55 }} aria-hidden>
      {showImg ? <img src={image} alt="" width={size * 0.7} height={size * 0.7} loading="lazy" onError={() => setFailed(true)} /> : meta?.glyph ?? '•'}
    </span>
  );
}
