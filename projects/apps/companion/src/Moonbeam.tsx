import portrait from './portraits/illustrated-1.webp';

export default function Moonbeam() {
  return (
    <svg className="moonbeam" viewBox="0 0 60 88" aria-hidden="true">
      <rect className="ear-tip" x="50" y="26" width="10" height="10" fill="transparent" />
      <g className="kitten">
        <image href={portrait} x="9" y="6" width="64" height="76.8" transform="rotate(-29 41 44.4)" />
      </g>
    </svg>
  );
}
