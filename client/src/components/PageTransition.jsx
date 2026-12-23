// Short page enter transition driven by CSS (keyed by pathname in App).
// The CSS animation is disabled for prefers-reduced-motion users.
export default function PageTransition({ children }) {
  return <div className="page-enter">{children}</div>;
}
