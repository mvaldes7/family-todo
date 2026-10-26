export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grp notice" role="status">
      <h2>{title}</h2>
      <p className="empty">{children}</p>
    </section>
  );
}
