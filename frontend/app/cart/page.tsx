import { getPublicCapabilities } from "@/lib/api/public-capabilities-server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your cart",
  robots: { index: false, follow: false },
};

export default async function Page() {
  if (!(await getPublicCapabilities()).checkoutEnabled) redirect("/contact#enquiry");
  const jar = await cookies();
  // The dashboard remains responsible for actual account authorization.
  if (jar.has("__Host-aat_session") || jar.has("aat_session"))
    redirect("/dashboard/cart");

  redirect("/login?next=%2Fdashboard%2Fcart");
}
