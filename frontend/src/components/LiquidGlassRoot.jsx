export default function LiquidGlassRoot({ children }) {
  return (
    <div className="glass-root">
      <div className="glass-backdrop" aria-hidden="true"><span /></div>
      <div className="glass-app-content">{children}</div>
    </div>
  );
}
