import Link from "next/link";
import { business } from "@/lib/business";
import { publicMetadata } from "@/lib/seo";
import { SiteHeader } from "../components/site-header";
import { SiteFooter } from "../components/site-footer";
import "../privacy/privacy.css";

export const metadata = publicMetadata(
  "Terms & Conditions",
  "How Allied AutoTech handles service requests, parts and vehicle enquiries.",
  "/terms-and-conditions",
);

export default function TermsAndConditionsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="public-site privacy-notice">
        <nav aria-label="Breadcrumb">
          <Link href="/">Home</Link> / Terms &amp; Conditions
        </nav>
        <h1>Terms &amp; Conditions</h1>
        <p className="privacy-version">Last updated 1 December 2026</p>
        <p>
          These terms explain how enquiries and arrangements for Allied AutoTech&apos;s
          services, parts and vehicles work. They apply alongside any specific written
          quote or agreement you accept. Our business is {business.legalName}.
        </p>
        <nav className="privacy-contents" aria-label="Terms and Conditions contents">
          <h2>On this page</h2>
          <ul>
            <li>
              <a href="#requests">Requests and confirmation</a>
            </li>
            <li>
              <a href="#services">Services and inspections</a>
            </li>
            <li>
              <a href="#parts">Parts and collection</a>
            </li>
            <li>
              <a href="#vehicles">Vehicle enquiries</a>
            </li>
            <li>
              <a href="#prices">Quotes and payments</a>
            </li>
            <li>
              <a href="#problems">Changes, problems and refunds</a>
            </li>
            <li>
              <a href="#contact">Contact and your rights</a>
            </li>
          </ul>
        </nav>
        <h2 id="requests">Requests and confirmation</h2>
        <p>
          Sending a message or selecting a preferred date does not automatically confirm a
          booking, purchase or vehicle hold. Our team must check availability and agree
          details with you. We explain next steps before confirming an arrangement.
        </p>
        <h2 id="services">Services and inspections</h2>
        <p>
          Service descriptions and estimated times help you plan. Actual work may change
          after a vehicle inspection. We discuss material changes, appointment
          availability and revised quotes before work that requires your approval. Please
          give accurate vehicle and fault information.
        </p>
        <h2 id="parts">Parts and collection</h2>
        <p>
          We check parts for availability and compatibility. A listing does not guarantee
          stock or fit. For an accepted order, we confirm the price, sourcing time and
          collection arrangements. Delivery is not offered unless we specifically confirm
          it for your order. Please wait for a ready-for-collection message before
          travelling.
        </p>
        <h2 id="vehicles">Vehicle enquiries</h2>
        <p>
          Vehicle listings invite enquiries; they are not automatic reservations or sales.
          Availability, condition, inspection, documentation and price must be checked
          with our team. We encourage an inspection before you decide. A website enquiry
          does not require a reservation payment.
        </p>
        <h2 id="prices">Quotes and payments</h2>
        <p>
          We explain applicable prices, taxes and payment steps in the quote or checkout
          before you decide. An estimate can change if the agreed work or parts change. Do
          not send money to a personal account or pay an unverified message. If a deposit
          or online payment is offered for a particular transaction, its terms must be
          shown before you agree. Live online checkout payments are not currently
          available.
        </p>
        <h2 id="problems">Changes, problems and refunds</h2>
        <p>
          Contact us quickly if you need to change or cancel an arrangement. Specific
          cancellation, collection, warranty or refund conditions should be explained in
          your confirmed agreement. We review concerns about faulty or unsuitable goods
          and services fairly. These terms do not remove remedies available under consumer
          protection law.
        </p>
        <h2 id="contact">Contact and your rights</h2>
        <p>
          If something goes wrong, share your reference number and a short explanation
          through <Link href="/contact">Customer Care</Link>, the{" "}
          <Link href="/help">Help Centre</Link> or{" "}
          <a href={"mailto:" + business.email}>{business.email}</a>. These terms do not
          limit rights Nigerian law gives you.
        </p>
        <p>
          Read our <Link href="/terms-of-use">Terms of Use</Link> for website rules and
          our <Link href="/privacy">Privacy Policy</Link> for data handling.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
