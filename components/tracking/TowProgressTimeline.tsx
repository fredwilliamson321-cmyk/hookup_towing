import { DRIVER_WORKFLOW_STEPS, type RequestStatus } from "@/lib/domain/towing";

export function TowProgressTimeline({ status }: { status: RequestStatus }) {
  const currentIndex = DRIVER_WORKFLOW_STEPS.findIndex((step) => step.status === status);

  return (
    <div className="rounded-2xl border border-white/10 bg-asphalt p-4">
      <p className="text-xs uppercase tracking-widest text-steel">Tow progress</p>
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        {DRIVER_WORKFLOW_STEPS.map((step, index) => {
          const done = status === "completed" || currentIndex > index;
          const current = currentIndex === index;
          const tone = done
            ? "border-emerald-300/40 bg-emerald-400/10"
            : current
              ? "border-amber/50 bg-amber/10"
              : "border-white/10 bg-white/5";

          return (
            <div key={step.status} className={`rounded-2xl border p-3 ${tone}`}>
              <p className="font-bold">{step.label}</p>
              <p className="mt-1 text-xs text-steel">{step.description}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
