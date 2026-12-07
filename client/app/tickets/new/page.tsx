import Header from "@/components/header";
import TicketForm from "@/components/ticket-form";
export default function Page() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-xl px-6 py-10">
        <h1 className="mb-2 text-3xl font-bold">List a ticket</h1>
        <p className="muted mb-6">
          Give another fan the chance to enjoy the event.
        </p>
        <TicketForm />
      </main>
    </>
  );
}
