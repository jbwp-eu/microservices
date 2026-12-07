import Header from "@/components/header";
import AuthForm from "@/components/auth-form";
export default function Page() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-md px-6 py-10">
        <h1 className="mb-2 text-3xl font-bold">Join GitTix</h1>
        <p className="muted mb-6">
          Create an account to buy and sell event tickets.
        </p>
        <AuthForm mode="signup" />
      </main>
    </>
  );
}
