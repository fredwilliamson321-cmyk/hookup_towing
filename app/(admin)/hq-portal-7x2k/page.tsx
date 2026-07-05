import AdminLoginForm from "@/components/AdminLoginForm";

export const dynamic = "force-dynamic";

// Hidden admin URL kept for people who already bookmarked it.
export default function HiddenAdminLoginPage() {
  return <AdminLoginForm />;
}
