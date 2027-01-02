export default function AnmeldenLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav className="top"><span className="brand">Arcava</span></nav>
      <main className="shell" style={{ maxWidth: "28rem" }}><section className="card">{children}</section></main>
    </>
  );
}
