import AdminLoginForm from "@/components/AdminLoginForm";

export const dynamic = "force-dynamic";

// Friendly admin URL. This now renders the sign-in page directly instead of
// relying on a redirect, so localhost:3000/admin always opens clearly.
export default function AdminPage() {
  return <AdminLoginForm />;
}
