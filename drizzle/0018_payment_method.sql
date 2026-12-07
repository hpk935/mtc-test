CREATE TYPE "public"."payment_method" AS ENUM('credit_card', 'check', 'cash', 'wire', 'other');--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "payment_method" "payment_method";