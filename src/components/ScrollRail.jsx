import { motion, useScroll, useSpring, useTransform, useReducedMotion } from 'framer-motion';

/**
 * Thin vertical orange rail on the left edge with a glowing dot that
 * tracks scroll progress through the page. Hidden on small screens via CSS.
 */
export default function ScrollRail() {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 });

  const dotTop = useTransform(progress, [0, 1], ['0%', '100%']);
  const scaleY = useTransform(progress, [0, 1], [0.02, 1]);

  if (reduce) return null;

  return (
    <div className="scroll-rail" aria-hidden="true">
      <motion.div className="scroll-rail-progress" style={reduce ? undefined : { scaleY, transformOrigin: 'top' }} />
      <motion.div className="scroll-dot" style={{ top: dotTop }} />
    </div>
  );
}
