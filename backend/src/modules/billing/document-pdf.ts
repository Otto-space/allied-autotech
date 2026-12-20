import PDFDocument from "pdfkit";
import { env } from "../../config/env.js";
import { fileURLToPath } from "node:url";
import type {
  InvoiceDocument,
  StaffInvoiceDocument,
  ReceiptDocument,
} from "./document.schemas.js";

const font = fileURLToPath(
  new URL("../../../assets/fonts/Quicksand-Regular.ttf", import.meta.url),
);
const bold = fileURLToPath(
  new URL("../../../assets/fonts/Quicksand-Bold.ttf", import.meta.url),
);
const ink = "#01121A",
  red = "#E60301",
  muted = "#435563",
  line = "#CFD8DF",
  grey = "#F1F4F6";
const clean = (value: string) =>
  Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? " " : character;
  }).join("");
export const documentMoney = (value: string) => {
  const amount = BigInt(value);
  return `NGN ${(amount / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${(amount % 100n).toString().padStart(2, "0")}`;
};
const date = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      }).format(new Date(value))
    : "Not specified";
export function documentFilename(kind: "invoice" | "receipt", reference: string): string {
  return `${kind}-${reference.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 60) || "document"}.pdf`;
}

/** Deterministic local assets only. No HTML, remote URLs or user-supplied PDF commands. */
export function renderFinancialPdf(
  document: InvoiceDocument | StaffInvoiceDocument | ReceiptDocument,
  options?: { omitInternalReferences?: boolean },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const invoice = "invoiceNumber" in document;
    const reference = invoice ? document.invoiceNumber : document.paymentNumber;
    const pdf = new PDFDocument({
      size: "A4",
      margin: 42,
      bufferPages: true,
      info: {
        Title: `${invoice ? (document.status === "DRAFT" ? "Draft invoice" : "Invoice") : "Payment receipt"} ${reference}`,
        Author: document.issuer.name,
        Creator: "Allied AutoTech",
      },
    });
    const chunks: Buffer[] = [];
    let bytes = 0;
    pdf.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 4 * 1024 * 1024)
        pdf.destroy(new Error("Document exceeds export limit"));
      else chunks.push(chunk);
    });
    pdf.on("error", reject);
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      pdf.registerFont("Body", font).registerFont("Strong", bold).font("Body");
      const left = 42,
        right = 553,
        width = right - left;
      let y = 42;
      const text = (
        value: string,
        x: number,
        top: number,
        maxWidth: number,
        size = 10,
        color = ink,
        align: "left" | "right" = "left",
      ) => {
        pdf
          .font(size >= 12 ? "Strong" : "Body")
          .fontSize(size)
          .fillColor(color)
          .text(clean(value), x, top, { width: maxWidth, align, lineGap: 3 });
      };
      const height = (value: string, maxWidth: number, size = 10) =>
        pdf
          .font(size >= 12 ? "Strong" : "Body")
          .fontSize(size)
          .heightOfString(clean(value), { width: maxWidth, lineGap: 3 });
      const rule = (top: number, color = line) =>
        pdf
          .strokeColor(color)
          .lineWidth(color === red ? 2 : 0.6)
          .moveTo(left, top)
          .lineTo(right, top)
          .stroke();
      const newPage = () => {
        pdf.addPage();
        text(document.issuer.name, left, 32, 300, 12);
        text(reference, 330, 32, 223, 9, muted, "right");
        rule(56, red);
        y = 76;
      };
      const space = (needed: number) => {
        if (needed > 640) throw new Error("Document section exceeds export limit");
        if (y + needed > 758) newPage();
      };
      const paragraph = (value: string, size = 10, color = muted) => {
        const h = height(value, width, size);
        space(h + 12);
        text(value, left, y, width, size, color);
        y += h + 12;
      };
      const pair = (label: string, value: string, emphasis = false) => {
        const h =
          Math.max(height(label, 205), height(value, 245, emphasis ? 12 : 10)) + 18;
        space(h);
        if (emphasis) pdf.rect(left, y - 4, width, h).fill(grey);
        text(label, left + 10, y + 3, 205, emphasis ? 12 : 10);
        text(value, left + 222, y + 3, width - 232, emphasis ? 12 : 10, ink, "right");
        y += h;
        rule(y - 4);
      };
      const issuerHeight = Math.max(
        height(document.issuer.name, 255, 22) + 34,
        height(document.issuer.address, 220, 9) + 24,
      );
      text(document.issuer.name, left, y, 255, 22);
      text(
        "Built on trust driven by quality",
        left,
        y + height(document.issuer.name, 255, 22) + 8,
        255,
        9,
        muted,
      );
      text(document.issuer.address, 333, y, 220, 9, muted);
      text(
        "Whatsapp",
        333,
        y + height(document.issuer.address, 220, 9) + 8,
        220,
        9,
        muted,
      );
      pdf.link(
        333,
        y + height(document.issuer.address, 220, 9) + 8,
        60,
        14,
        "https://wa.me/2348136075567",
      );
      y += issuerHeight + 18;
      if (document.issuer.taxId) paragraph(`Tax ID: ${document.issuer.taxId}`, 9);
      if (document.issuer.cacNumber)
        paragraph(`CAC registration: ${document.issuer.cacNumber}`, 9);
      rule(y, red);
      y += 24;
      paragraph(
        invoice
          ? document.status === "DRAFT"
            ? "DRAFT INVOICE - NOT ISSUED"
            : "INVOICE"
          : "PAYMENT RECEIPT",
        22,
        ink,
      );
      if (env.DEPLOYMENT_ENV === "staging") {
        paragraph("STAGING — SYNTHETIC DATA — DO NOT POST TO COMPANY LEDGER", 10, red);
        if (invoice) paragraph("STAGING — NOT A TAX INVOICE", 12, red);
      }
      if (invoice) {
        paragraph(
          `${reference} | ${document.status === "DRAFT" ? "Draft - not issued" : document.status === "PAID" ? "Paid" : document.status === "VOID" ? "Void" : "Issued"}`,
          11,
          ink,
        );
        paragraph(
          `${document.status === "DRAFT" ? "Not issued" : `Issued: ${date(document.issuedAt)}`}${document.dueAt ? `    Due: ${date(document.dueAt)}` : ""}`,
          10,
        );
        if (document.supplyAt)
          paragraph(`Operational supply timestamp: ${date(document.supplyAt)}`, 9);
        if (document.statutoryInvoiceNumber)
          paragraph(
            `Statutory invoice number: ${document.statutoryInvoiceNumber}`,
            10,
            ink,
          );
        paragraph(`Bill to: ${document.billTo.name}`, 11, ink);
        if (document.billTo.address) paragraph(document.billTo.address);
        if (!options?.omitInternalReferences)
          paragraph(`Account reference: ${document.billTo.reference}`, 9);
        const sourceReference =
          options?.omitInternalReferences &&
          document.source.reference === document.source.id
            ? document.source.description
            : `${document.source.description}: ${document.source.reference}`;
        paragraph(sourceReference, 10);
        if (document.source.originalInvoiceNumber)
          paragraph(`Original invoice: ${document.source.originalInvoiceNumber}`, 10);
        if (document.source.amendmentReason)
          paragraph(`Additional work reason: ${document.source.amendmentReason}`, 10);
        if (document.status === "VOID")
          paragraph("This invoice is void. Do not use it to make a payment.", 11, red);
        if (document.status === "DRAFT")
          paragraph(
            "Draft preview only. This invoice has not been issued and is not available to the customer. Do not use this draft to request payment.",
            11,
            red,
          );
        const tableHeader = () => {
          space(36);
          pdf.rect(left, y, width, 30).fill(grey);
          text("Description / quantity x unit price", left + 10, y + 8, 325, 10);
          text("Amount", 400, y + 8, 143, 10, ink, "right");
          y += 39;
        };
        tableHeader();
        for (const item of document.lines) {
          const detail = `${item.quantity} x ${documentMoney(item.unitPriceKobo)}`;
          const taxDetail = item.taxCategory
            ? `VAT: ${item.taxCategory.replaceAll("_", " ")} · ${(item.taxRateBasisPoints ?? 0) / 100}%`
            : "Tax classification pending";
          const taxAmounts =
            item.taxableBaseKobo !== undefined &&
            item.discountAllocationKobo !== undefined &&
            item.taxKobo !== undefined &&
            item.grossKobo !== undefined
              ? `Taxable base ${documentMoney(item.taxableBaseKobo)} | Discount ${documentMoney(item.discountAllocationKobo)}\nVAT ${documentMoney(item.taxKobo)} | Gross ${documentMoney(item.grossKobo)}`
              : null;
          const taxText = taxAmounts ? `${taxDetail}\n${taxAmounts}` : taxDetail;
          const h =
            height(item.description, 320, 10) +
            height(detail, 320, 9) +
            height(taxText, 320, 8) +
            26;
          if (y + h > 758) {
            newPage();
            tableHeader();
          }
          text(item.description, left + 10, y, 320, 10);
          text(
            detail,
            left + 10,
            y + height(item.description, 320, 10) + 5,
            320,
            9,
            muted,
          );
          text(
            taxText,
            left + 10,
            y + height(item.description, 320, 10) + height(detail, 320, 9) + 9,
            320,
            8,
            muted,
          );
          text(documentMoney(item.subtotalKobo), 384, y, 159, 10, ink, "right");
          y += h;
          rule(y - 9);
        }
        y += 6;
        space(180);
        if (BigInt(document.discountKobo) > 0n)
          pair("Discount", `- ${documentMoney(document.discountKobo)}`);
        if (BigInt(document.deliveryKobo) > 0n)
          pair("Delivery", documentMoney(document.deliveryKobo));
        pair("Subtotal", documentMoney(document.subtotalKobo));
        const taxClassified = document.lines.every(
          (line) => line.taxCategory && line.taxCategory !== "UNCLASSIFIED",
        );
        if (taxClassified) {
          const standard = document.lines
            .filter((line) => line.taxCategory === "STANDARD_7_5")
            .reduce((sum, line) => sum + BigInt(line.taxableBaseKobo ?? "0"), 0n);
          const zero = document.lines
            .filter((line) => line.taxCategory === "ZERO_RATED_0")
            .reduce((sum, line) => sum + BigInt(line.taxableBaseKobo ?? "0"), 0n);
          const exempt = document.lines
            .filter((line) => line.taxCategory === "EXEMPT")
            .reduce(
              (sum, line) =>
                sum +
                BigInt(line.subtotalKobo) -
                BigInt(line.discountAllocationKobo ?? "0"),
              0n,
            );
          pair("Standard-rated supplies (7.5%)", documentMoney(standard.toString()));
          pair("Zero-rated supplies (0%)", documentMoney(zero.toString()));
          pair("Exempt supplies", documentMoney(exempt.toString()));
        }
        pair("VAT on standard-rated supplies", documentMoney(document.taxKobo));
        const depositCredit = BigInt(document.depositCreditKobo);
        if (depositCredit > 0n) {
          pair(
            "Gross total before deposit credit",
            documentMoney((BigInt(document.totalKobo) + depositCredit).toString()),
          );
        }
        pair("Deposit credit applied", documentMoney(document.depositCreditKobo));
        pair("Invoice total", documentMoney(document.totalKobo), true);
        if (document.servicePaymentPlan) {
          y += 16;
          pair(
            "Materials stage",
            documentMoney(document.servicePaymentPlan.materials.totalKobo),
          );
          pair(
            "Workmanship and fees stage",
            documentMoney(document.servicePaymentPlan.workmanship.totalKobo),
          );
          paragraph(
            "These stages split the single invoice total above, including allocated VAT and credits. Materials are paid separately first; workmanship and fees are payable after completion and before vehicle collection. A stage amount is not a second invoice or proof of payment.",
          );
        }
        y += 16;
        if (document.detailBasis === "LEGACY_SUMMARY")
          paragraph(
            "A historical itemized breakdown is unavailable. This document shows the recorded invoice subtotal and adjustments.",
          );
        else if (document.detailBasis === "SOURCE_RECORDS")
          paragraph(
            "Historical invoice: details are drawn from its recorded source. Unrecorded billing details are omitted.",
          );
        if (document.issuer.paymentTerms) paragraph(document.issuer.paymentTerms);
        paragraph(
          "Keep this invoice for your records. A separate receipt records a confirmed payment.",
        );
      } else {
        pair("Payment reference", reference);
        pair("Confirmed", date(document.confirmedAt));
        pair("Method", document.method);
        if (document.serviceStage)
          pair(
            "Payment stage",
            document.serviceStage === "MATERIALS" ? "Materials" : "Workmanship and fees",
          );
        y += 20;
        space(100);
        pdf.rect(left, y, width, 92).fill(ink);
        rule(y, red);
        text("Amount received", left + 18, y + 15, 450, 11, "#FFFFFF");
        text(documentMoney(document.amountKobo), left + 18, y + 40, 465, 26, "#FFFFFF");
        y += 112;
        pair(document.source.description, document.source.reference);
        pair("Account reference", document.customerReference);
        pair("Refunds completed", documentMoney(document.refundedKobo));
        y += 18;
        paragraph(
          "This receipt records the confirmed payment above. It does not confirm delivery, completion of service or full settlement of an invoice.",
        );
        paragraph(
          "Refund information reflects completed refunds when this document was generated. Pending refunds are not included.",
        );
      }
      const pages = pdf.bufferedPageRange();
      if (pages.count > 50) throw new Error("Document exceeds page limit");
      for (let index = 0; index < pages.count; index++) {
        pdf.switchToPage(index);
        rule(787);
        pdf
          .fontSize(8)
          .fillColor(muted)
          .text(
            `${invoice && document.status === "DRAFT" ? "DRAFT - NOT ISSUED | " : ""}Allied AutoTech | alliedautotech26@gmail.com`,
            left,
            798,
            {
              width: 390,
              height: 18,
              lineBreak: false,
            },
          );
        pdf.text(`${index + 1} / ${pages.count}`, 495, 798, {
          width: 58,
          height: 18,
          align: "right",
          lineBreak: false,
        });
      }
      pdf.end();
    } catch (error) {
      pdf.destroy();
      reject(error);
    }
  });
}
