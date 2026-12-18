import { X, Sparkles } from 'lucide-react';
import { useDemo } from '../contexts/DemoContext';

export default function DemoBanner() {
  const { demoMode, disableDemo } = useDemo();

  if (!demoMode) return null;

  return (
    <div className="demo-banner">
      <div className="demo-banner-content">
        <Sparkles size={16} className="demo-banner-icon" />
        <span className="demo-banner-text">Demo mode: sample data</span>
        <button
          type="button"
          className="demo-banner-exit"
          onClick={disableDemo}
          aria-label="Exit demo mode"
        >
          <X size={16} />
          Exit demo
        </button>
      </div>
    </div>
  );
}
