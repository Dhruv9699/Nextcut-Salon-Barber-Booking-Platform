import { useState } from 'react';
import {
  Pause,
  Play,
  Scissors,
  Sparkles,
  Palette,
  Smile,
  Zap,
  Wind,
  Droplet,
  Star,
} from 'lucide-react';

const SERVICES = [
  { Icon: Scissors, label: 'Haircut' },
  { Icon: Sparkles, label: 'Beard Trim' },
  { Icon: Palette, label: 'Hair Colour' },
  { Icon: Smile, label: 'Facial' },
  { Icon: Zap, label: 'Hot Shave' },
  { Icon: Wind, label: 'Styling' },
  { Icon: Droplet, label: 'Hair Wash' },
  { Icon: Star, label: 'Kids Cut' },
];

export default function ServicesStrip() {
  const [paused, setPaused] = useState(false);

  // Rendered twice for a seamless translateX(-50%) loop
  const chips = [...SERVICES, ...SERVICES];

  return (
    <section className="strip-wrap" aria-label="Popular services">
      <button
        className="strip-controls"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        title={paused ? 'Resume scrolling' : 'Pause scrolling'}
      >
        {paused ? <Play size={13} /> : <Pause size={13} />}
        {paused ? 'Resume' : 'Pause'}
      </button>

      <div className={`strip-track${paused ? ' paused' : ''}`}>
        {chips.map(({ Icon, label }, i) => (
          <span className="strip-chip" key={`${label}-${i}`}>
            <Icon size={15} />
            {label}
          </span>
        ))}
      </div>
    </section>
  );
}
