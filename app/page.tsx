import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-asphalt text-cream">
      {/* Signature element: a hazard-stripe rule — the one visual motif
          borrowed from the tow truck's own world (chevron warning boards),
          used sparingly as a divider rather than decoration. */}
      <div className="h-2 w-full bg-hazard-stripe" />

      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="font-display text-xl font-800 tracking-tight">
          HOOK UP <span className="text-amber">TOWING</span>
        </span>
        <nav className="flex items-center gap-6 text-sm text-steel">
          <Link href="/track" className="hover:text-amber transition-colors">Track my tow</Link>
          <Link href="/customer/login" className="hover:text-amber transition-colors">Customer login</Link>
          <Link href="/driver/login" className="hover:text-amber transition-colors">Driver login</Link>
          <Link href="/admin" className="hover:text-amber transition-colors">Admin</Link>
          <Link
            href="/request"
            className="rounded-full bg-amber px-5 py-2 font-semibold text-asphalt hover:bg-amber/90 transition-colors"
          >
            Request a tow
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-2 md:py-24">
        <div>
          <p className="mb-4 font-display text-sm uppercase tracking-[0.3em] text-amber">
            Stuck on the road? Ghana-wide recovery
          </p>
          <h1 className="font-display text-5xl font-800 leading-[0.95] md:text-6xl">
            Tell us where.
            <br />
            We hook up.
            <br />
            <span className="text-amber">You keep moving.</span>
          </h1>
          <p className="mt-6 max-w-md text-steel">
            Share your location, your vehicle, and what's wrong — the nearest
            available tow truck driver gets the job in seconds, the same way
            you'd hail a ride.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/request"
              className="rounded-full bg-amber px-7 py-3 font-display text-lg font-700 text-asphalt hover:bg-amber/90 transition-colors"
            >
              Request a tow truck
            </Link>
            <Link href="/track" className="rounded-full border border-steel px-7 py-3 font-display text-lg font-700 text-cream hover:border-amber hover:text-amber transition-colors">Track my tow</Link>
            <Link
              href="/driver/register"
              className="rounded-full border border-steel px-7 py-3 font-display text-lg font-700 text-cream hover:border-amber hover:text-amber transition-colors"
            >
              Register as a driver
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-asphalt2 p-6">
          <p className="mb-4 font-display text-sm uppercase tracking-widest text-steel">How it works</p>
          <ol className="space-y-5">
            <Step n="1" title="Share your location" body="GPS pin or type your address — even a landmark works." />
            <Step n="2" title="Tell us the problem" body="Vehicle type and fault, so the right truck is sent." />
            <Step n="3" title="Set the destination" body="Garage, home, or mechanic — wherever it needs to go." />
            <Step n="4" title="Get matched instantly" body="The nearest online driver accepts and heads your way." />
          </ol>
        </div>
      </section>

      <footer className="border-t border-white/10 px-6 py-8 text-center text-xs text-steel">
        © {new Date().getFullYear()} Hook Up Towing Services, Ghana.
      </footer>
    </main>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <li className="flex gap-4">
      <span className="font-display text-2xl font-800 text-amber">{n}</span>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-steel">{body}</p>
      </div>
    </li>
  );
}
