ALTER TABLE "payments" ADD COLUMN "credit_from_invoice_number" varchar(20);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_credit_from_invoice_number_invoices_invoice_number_fk" FOREIGN KEY ("credit_from_invoice_number") REFERENCES "public"."invoices"("invoice_number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Credit is now applied to invoices, not orders. Open orders that still hold
-- credit from order entry give it back: the credit is added back onto the
-- order total, and the customer can apply it to the invoice once posted.
UPDATE "orders" SET "total_amount" = "total_amount" + "credit_amount", "credit_amount" = 0, "updated_at" = now() WHERE "order_status" = 'open' AND "credit_amount" > 0;
