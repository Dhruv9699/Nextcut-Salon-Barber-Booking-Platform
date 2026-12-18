import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

// Constants from portfolio
const DOT_SPACING = 30;
const DOT_RADIUS = 1.3;
const MAX_DISPLACEMENT = 8;
const CURSOR_RADIUS = 130;
const SPRING_STIFFNESS = 0.04;
const DAMPING = 0.9;
const SETTLE_THRESHOLD = 0.01;
const SPEED_THRESHOLD = 0.01;
const SPEED_DECAY = 0.85;
const SPEED_SMOOTHING = 0.3;
const SPEED_DIVISOR = 1.2;
const DIRECTIONAL_PUSH = 0.3;
const HEAT_DECAY = 0.965;

// Alpha constants from portfolio
const BASE_ALPHA_DARK = 0.32;
const BASE_ALPHA_LIGHT = 0.28;
const HOVER_ALPHA_DARK = 0.75;
const HOVER_ALPHA_LIGHT = 0.60;

// Orange color #F97316
const ORANGE_R = 249;
const ORANGE_G = 115;
const ORANGE_B = 22;

export default function DotField() {
  const canvasRef = useRef(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d', { alpha: true });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    // Check for touch devices
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const isStatic = reduce || isTouch;

    // State
    let dots = [];
    let cols = 0;
    let rows = 0;
    let pointer = { x: -1000, y: -1000, prevX: -1000, prevY: -1000 };
    let speed = 0;
    let speedDirection = { x: 0, y: 0 };
    let lastMoveTime = 0;
    let animationId = null;
    let isAnimating = false;

    // Colors based on theme
    function getColors() {
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      return {
        baseAlpha: isDark ? BASE_ALPHA_DARK : BASE_ALPHA_LIGHT,
        hoverAlpha: isDark ? HOVER_ALPHA_DARK : HOVER_ALPHA_LIGHT
      };
    }

    // Initialize canvas size
    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Calculate grid dimensions
      cols = Math.ceil(rect.width / DOT_SPACING) + 2;
      rows = Math.ceil(rect.height / DOT_SPACING) + 2;

      // Initialize dots
      dots = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          dots.push({
            x: col * DOT_SPACING,
            y: row * DOT_SPACING,
            ox: 0,
            oy: 0,
            vx: 0,
            vy: 0,
            heat: 0,
            rnd: 0.6 + Math.random() * 0.4 // Random factor 0.6 to 1.0
          });
        }
      }

      // Draw initial static grid
      drawDots();
    }

    // Draw the dots
    function drawDots() {
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);

      const colors = getColors();

      // Draw each dot
      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];

        // Calculate alpha and radius based on heat
        const alpha = colors.baseAlpha + (colors.hoverAlpha - colors.baseAlpha) * dot.heat;
        const radius = DOT_RADIUS + 0.9 * dot.heat;

        ctx.fillStyle = `rgba(${ORANGE_R}, ${ORANGE_G}, ${ORANGE_B}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(dot.x + dot.ox, dot.y + dot.oy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Update physics
    function updatePhysics() {
      let allSettled = true;

      // Decay speed
      speed *= SPEED_DECAY;

      // Compute speed-based force multiplier
      const speedMultiplier = Math.min(speed / SPEED_DIVISOR, 1);

      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        const dx = dot.x - pointer.x;
        const dy = dot.y - pointer.y;
        const dist = Math.hypot(dx, dy);

        // Add heat based on cursor proximity and speed
        if (dist < CURSOR_RADIUS && speedMultiplier > 0) {
          const heatAdd = (1 - dist / CURSOR_RADIUS) * dot.rnd * speedMultiplier * 0.5;
          dot.heat = Math.min(1, dot.heat + heatAdd);
        }

        // Decay heat
        dot.heat *= HEAT_DECAY;

        // Apply cursor force (only when moving)
        if (dist < CURSOR_RADIUS && dist > 0 && speedMultiplier > 0) {
          const forceMagnitude = (1 - dist / CURSOR_RADIUS) * MAX_DISPLACEMENT * speedMultiplier;

          // Radial push (away from cursor)
          const angle = Math.atan2(dy, dx);
          const radialFx = Math.cos(angle) * forceMagnitude * 0.1;
          const radialFy = Math.sin(angle) * forceMagnitude * 0.1;

          // Directional push (along movement direction)
          const directionalFx = speedDirection.x * forceMagnitude * 0.1 * DIRECTIONAL_PUSH;
          const directionalFy = speedDirection.y * forceMagnitude * 0.1 * DIRECTIONAL_PUSH;

          dot.vx += radialFx + directionalFx;
          dot.vy += radialFy + directionalFy;
        }

        // Apply spring force (pull back to rest)
        const springFx = -dot.ox * SPRING_STIFFNESS;
        const springFy = -dot.oy * SPRING_STIFFNESS;
        dot.vx += springFx;
        dot.vy += springFy;

        // Apply damping
        dot.vx *= DAMPING;
        dot.vy *= DAMPING;

        // Update position
        dot.ox += dot.vx;
        dot.oy += dot.vy;

        // Check if settled
        if (Math.abs(dot.ox) > SETTLE_THRESHOLD || Math.abs(dot.oy) > SETTLE_THRESHOLD ||
            Math.abs(dot.vx) > SETTLE_THRESHOLD || Math.abs(dot.vy) > SETTLE_THRESHOLD ||
            dot.heat > SETTLE_THRESHOLD) {
          allSettled = false;
        }
      }

      return allSettled && speed < SPEED_THRESHOLD;
    }

    // Animation loop
    function animate() {
      const allSettled = updatePhysics();
      drawDots();

      // Stop if everything is settled
      if (allSettled) {
        stopAnimation();
      } else {
        animationId = requestAnimationFrame(animate);
      }
    }

    // Start animation
    function startAnimation() {
      if (!isAnimating && !isStatic) {
        isAnimating = true;
        animationId = requestAnimationFrame(animate);
      }
    }

    // Stop animation
    function stopAnimation() {
      if (isAnimating) {
        isAnimating = false;
        if (animationId) {
          cancelAnimationFrame(animationId);
          animationId = null;
        }
        // Draw final static grid
        drawDots();
      }
    }

    // Handle pointer move
    function handlePointerMove(e) {
      const now = Date.now();
      const dt = Math.max(now - lastMoveTime, 1);

      // Calculate movement
      const dx = e.clientX - pointer.prevX;
      const dy = e.clientY - pointer.prevY;
      const distance = Math.hypot(dx, dy);

      // Calculate speed (px per ms)
      const newSpeed = distance / dt;

      // Smooth speed
      speed = speed * (1 - SPEED_SMOOTHING) + newSpeed * SPEED_SMOOTHING;

      // Update direction (normalized)
      if (distance > 0) {
        speedDirection.x = dx / distance;
        speedDirection.y = dy / distance;
      }

      // Update pointer position
      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      lastMoveTime = now;

      startAnimation();
    }

    // Handle visibility change
    function handleVisibilityChange() {
      if (document.hidden) {
        stopAnimation();
      } else if (!isStatic && speed > SPEED_THRESHOLD) {
        startAnimation();
      }
    }

    // Handle theme change
    function handleThemeChange() {
      drawDots();
    }

    // Debounced resize
    let resizeTimer;
    function handleResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeCanvas();
      }, 150);
    }

    // Initialize
    resizeCanvas();

    // Add listeners only if not static
    if (!isStatic) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    window.addEventListener('resize', handleResize);

    // Listen for theme changes
    const themeObserver = new MutationObserver(handleThemeChange);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // Listen for system theme changes
    const systemThemeQuery = window.matchMedia('(prefers-color-scheme: light)');
    systemThemeQuery.addEventListener('change', handleThemeChange);

    // Cleanup
    return () => {
      stopAnimation();
      clearTimeout(resizeTimer);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      themeObserver.disconnect();
      systemThemeQuery.removeEventListener('change', handleThemeChange);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [reduce]);

  return (
    <canvas
      ref={canvasRef}
      className="site-canvas"
      aria-hidden="true"
    />
  );
}
