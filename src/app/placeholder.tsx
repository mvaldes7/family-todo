export function Placeholder({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <header className="hdr">
        <h1>{title}</h1>
        <p className="sub">{sub}</p>
      </header>
      <section className="grp"><p className="empty">Coming soon.</p></section>
    </>
  );
}
