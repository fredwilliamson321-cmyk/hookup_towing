import Link from "next/link";

export default function DriverLanding() {
  return (
    <main className="min-h-screen bg-asphalt px-6 py-16 text-cream">
      <div className="mx-auto max-w-lg text-center">
        <h1 className="font-display text-4xl font-800">Drive for Hook Up</h1>
        <p className="mt-3 text-steel">
          Get matched with recovery jobs near you. Go online when you want to work, offline when you don't.
        </p>
        <div className="mt-8 flex justify-center gap-4">
          <Link href="/driver/register" className="btn-primary rounded-full bg-amber px-7 py-3 font-display text-lg font-700 text-asphalt">
            Register as a driver
          </Link>
          <Link href="/driver/dashboard" className="rounded-full border border-steel px-7 py-3 font-display text-lg font-700">
            I'm already registered
          </Link>
        </div>
      </div>
    </main>
  );
}
