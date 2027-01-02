import Link from "next/link";
import { notFound } from "next/navigation";
import { finishAcute, startAcute } from "../../../actions";
import { klientLies } from "@/lib/zugriff";
import { Material } from "../Material";

export const dynamic = "force-dynamic";

function Scale({ name, label }: { name: string; label: string }) {
  return (
    <fieldset className="scale">
      <legend>{label}</legend>
      <div className="scale-row">
        {Array.from({ length: 11 }, (_, i) => (
          <label key={i}><input type="radio" name={name} value={i} required defaultChecked={i === 5} /><span>{i}</span></label>
        ))}
      </div>
      <div className="muted scale-ends"><span>0 ruhig</span><span>10 kaum auszuhalten</span></div>
    </fieldset>
  );
}

export default async function Acute({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ use?: string; fertig?: string }>;
}) {
  const { token } = await params;
  const { use, fertig } = await searchParams;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const u = use ? s.acute_uses.find(x => x.id === use && x.client_id === c.id) : undefined;
  const p = u && s.acute_protocols.find(x => x.id === u.protocol_id);
  return (
    <>
      <nav className="top"><span className="brand">Arcava</span><Link href={"/k/" + token}>Zurück zum Programm</Link></nav>
      <main className="shell" style={{ maxWidth: "40rem" }}>
        {!u || !p ? (
          <form action={startAcute} className="card stack">
            <input type="hidden" name="token" value={token} />
            <h1>Was ist gerade los?</h1>
            <p>Wähle, was am ehesten passt. Wir gehen es Schritt für Schritt durch.</p>
            <div className="stack">
              {s.acute_protocols.map((x, i) => (
                <label key={x.id} className="choice">
                  <input type="radio" name="protocol_id" value={x.id} required defaultChecked={i === 0} />
                  <span><strong>{x.title}</strong><br /><span className="muted">{x.when}</span></span>
                </label>
              ))}
            </div>
            <Scale name="before" label="Wie stark ist es gerade?" />
            <button type="submit">Los geht's</button>
          </form>
        ) : fertig ? (
          <div className="card">
            <h1>Gut gemacht.</h1>
            <p>Vorher {u.before}, jetzt {u.after}. {u.after !== null && u.after < u.before ? "Es ist etwas leichter geworden." : "Manchmal braucht es mehr Zeit. Dein Coach sieht, dass du das gemacht hast."}</p>
            <Link className="btn" href={"/k/" + token}>Zurück zum Programm</Link>
          </div>
        ) : (
          <form action={finishAcute} className="card stack">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="use_id" value={u.id} />
            <h1>{p.title}</h1>
            <Material s={s} url={p.video_url} title={p.title} />
            <ol className="acute-steps">{p.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
            <Scale name="after" label="Wie stark ist es jetzt?" />
            <label>Magst du deinem Coach etwas dazu sagen? (optional)<textarea name="note" /></label>
            <button type="submit">Fertig</button>
          </form>
        )}
        <p className="crisis">
          Wenn du in Gefahr bist oder daran denkst, dir etwas anzutun: Notruf <a href="tel:112">112</a> oder
          TelefonSeelsorge rund um die Uhr, kostenlos: <a href="tel:08001110111">0800 111 0 111</a>.
          Dieses Protokoll ersetzt keine Therapie.
        </p>
      </main>
    </>
  );
}
