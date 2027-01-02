import Link from "next/link";
import { notFound } from "next/navigation";
import { finishAcute, startAcute } from "../../../actions";
import { akutAuswahl } from "@/lib/akut";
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
  params: Promise<{ token: string }>; searchParams: Promise<{ use?: string; fertig?: string; zeig?: string }>;
}) {
  const { token } = await params;
  const { use, fertig, zeig } = await searchParams;
  const s = await klientLies(token);
  const c = s.clients.find(x => x.access_token === token);
  if (!c) notFound();
  const auswahl = akutAuswahl(s.acute_protocols);
  const u = use ? s.acute_uses.find(x => x.id === use && x.client_id === c.id) : undefined;
  const p = u && auswahl.find(x => x.id === u.protocol_id);
  const nurZeigen = zeig ? auswahl.find(x => x.id === zeig) : undefined;
  return (
    <>
      <nav className="top"><span className="brand">Arcava</span><Link href={"/k/" + token}>Zurück zum Programm</Link></nav>
      <main className="shell" style={{ maxWidth: "40rem" }}>
        {nurZeigen ? (
          <div className="card stack" data-testid="akut-ohne-speichern">
            <h1>{nurZeigen.title}</h1>
            <p className="muted">Hier wird nichts gespeichert, dein Coach sieht es nicht.</p>
            <Material s={s} url={nurZeigen.video_url} title={nurZeigen.title} />
            <ol className="acute-steps">{nurZeigen.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
            <Link className="btn" href={"/k/" + token + "/akut"}>Anderes Protokoll wählen</Link>
          </div>
        ) : !auswahl.length ? (
          <div className="card"><h1>Was ist gerade los?</h1><p>Hier ist noch nichts hinterlegt. Ruf jemanden an, dem du vertraust, oder nutze die Nummern unten.</p></div>
        ) : !u || !p ? (
          <form action={startAcute} className="card stack">
            <input type="hidden" name="token" value={token} />
            <h1>Was ist gerade los?</h1>
            <p>Wähle, was am ehesten passt. Wir gehen es Schritt für Schritt durch.</p>
            <div className="stack">
              {auswahl.map((x, i) => (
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
