import { motion, useReducedMotion } from 'framer-motion';
import {
  Scissors,
  CalendarDays,
  Clock,
  MapPin,
  BadgeCheck,
  ArrowRight,
} from 'lucide-react';

const ROWS = [
  { Icon: Scissors, label: 'Service', value: 'Signature Cut' },
  { Icon: Clock, label: 'Duration', value: '45 min' },
  { Icon: CalendarDays, label: 'Slot', value: 'Sat · 4:30 PM' },
];

export default function BookingPreview() {
  const reduce = useReducedMotion();

  const float = reduce
    ? {}
    : {
        animate: { y: [0, -12, 0] },
        transition: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
      };

  return (
    <motion.aside
      className="preview-card"
      initial={reduce ? false : { opacity: 0, y: 40, rotate: 2 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.8, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      {...float}
      aria-label="Booking preview"
    >
      <div className="preview-card-head">
        <div>
          <p className="preview-row-label">Your next appointment</p>
          <p className="preview-row-value" style={{ fontSize: '1.05rem' }}>
            Fades &amp; Blades
          </p>
        </div>
        <span className="preview-chip">
          <BadgeCheck size={13} />
          Preview
        </span>
      </div>

      {ROWS.map(({ Icon, label, value }) => (
        <div className="preview-row" key={label}>
          <span className="preview-row-icon">
            <Icon size={17} />
          </span>
          <div>
            <p className="preview-row-label">{label}</p>
            <p className="preview-row-value">{value}</p>
          </div>
        </div>
      ))}

      <div className="preview-row">
        <span className="preview-row-icon">
          <MapPin size={17} />
        </span>
        <div>
          <p className="preview-row-label">Location</p>
          <p className="preview-row-value">Downtown</p>
        </div>
      </div>

      <div className="preview-cta">
        <span className="btn btn-primary btn-block" role="presentation">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            Confirm in seconds
            <ArrowRight size={15} />
          </span>
        </span>
      </div>
    </motion.aside>
  );
}
