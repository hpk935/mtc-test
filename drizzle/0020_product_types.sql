CREATE TABLE "product_types" (
	"code" varchar(10) PRIMARY KEY NOT NULL,
	"description" varchar(255) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Hand-written backfill: every product type already on a product becomes an
-- active product type, described by its code until someone names it.
INSERT INTO "product_types" ("code", "description")
SELECT DISTINCT "product_type", "product_type" FROM "products" WHERE trim("product_type") <> ''
ON CONFLICT ("code") DO NOTHING;
