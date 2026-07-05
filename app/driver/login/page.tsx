import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default function DriverLoginPage() { redirect("/login?intent=driver"); }
