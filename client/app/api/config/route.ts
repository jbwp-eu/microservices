import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json(
    { stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
