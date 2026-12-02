import Link from "next/link";
import { business } from "@/lib/business";
import { publicMetadata } from "@/lib/seo";
import { SiteHeader } from "../components/site-header";
import { SiteFooter } from "../components/site-footer";
import "../privacy/privacy.css";

export const metadata = publicMetadata(
  "Terms of Use",
  "Simple rules for using Allied AutoTech's website and customer accounts.",
  "/terms-of-use",
);

export default function TermsOfUsePage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="public-site privacy-notice">
        <nav aria-label="Breadcrumb">
          <Link href="/">Home</Link> / Terms of Use
        </nav>
        <h1>Terms of Use</h1>
        <p className="privacy-version">Last updated 1 December 2026</p>
        <p>
          Welcome to Allied AutoTech. These terms explain how to use our website, accounts
          and online information. The website is operated by {business.legalName}. If you
          have a question, please <Link href="/contact">contact us</Link>.
        </p>
        <nav className="privacy-contents" aria-label="Terms of Use contents">
          <h2>On this page</h2>
          <ul>
            <li>
              <a href="#using-site">Using the website</a>
            </li>
            <li>
              <a href="#account">Your account</a>
            </li>
            <li>
              <a href="#listings">Listings and information</a>
            </li>
            <li>
              <a href="#reviews">Reviews and AI help</a>
            </li>
            <li>
              <a href="#security">Privacy and security</a>
            </li>
            <li>
              <a href="#updates">Changes and contact</a>
            </li>
          </ul>
        </nav>
        <h2 id="using-site">Using the website</h2>
        <p>
          You may browse services, parts and vehicles, and use the features available to
          you. Please use the website lawfully, give accurate information and respect
          other people. Do not access another person&apos;s account, interfere with the
          site, collect private data without permission or send harmful content.
        </p>
        <h2 id="account">Your account</h2>
        <p>
          Keep your sign-in details and verification codes private. Use your own contact
          details and tell us promptly if you think someone has accessed your account. We
          may restrict access when needed to protect accounts, investigate misuse or
          comply with the law. Customer Care can help you recover access or correct your
          details.
        </p>
        <h2 id="listings">Listings and information</h2>
        <p>
          We aim to keep descriptions, prices, availability and photographs accurate, but
          details can change. A listing or request form is not itself a confirmed
          appointment, order or vehicle reservation. Read our{" "}
          <Link href="/terms-and-conditions">Terms &amp; Conditions</Link> for service,
          parts and vehicle arrangements.
        </p>
        <h2 id="reviews">Reviews and AI help</h2>
        <p>
          Share only honest, relevant reviews and material you have permission to submit.
          Reviews may be checked before publication. Optional Allie AI provides general
          website guidance and can make mistakes. Confirm important details with our team.
          Never send passwords, codes or payment details to the AI helper.
        </p>
        <h2 id="security">Privacy and security</h2>
        <p>
          Our <Link href="/privacy">Privacy Policy</Link> explains how we use information
          and how to raise a privacy request. We work to protect the website, but no
          online service can promise perfect security or uninterrupted access.
        </p>
        <h2 id="updates">Changes and contact</h2>
        <p>
          We may update these terms as the website changes. We will update the date above;
          significant changes may need separate notice or agreement. Nothing here removes
          your rights under applicable consumer or data protection law.
        </p>
        <p>
          Visit our <Link href="/help">Help Centre</Link>,{" "}
          <Link href="/contact">contact the team</Link> or email{" "}
          <a href={"mailto:" + business.email}>{business.email}</a>.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
