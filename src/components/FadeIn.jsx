import { motion, useReducedMotion } from 'framer-motion';

/**
 * Fade + slide-up reveal on scroll.
 * Respects prefers-reduced-motion: renders children with no transition.
 */
export default function FadeIn({ children, delay = 0, y = 28, className, style }) {
  const reduce = useReducedMotion();

  if (reduce) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
