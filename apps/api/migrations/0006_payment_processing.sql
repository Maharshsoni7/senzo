ALTER TABLE `bookings` ADD `processing_fee_paise` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `signature_verified_at` integer;--> statement-breakpoint
ALTER TABLE `payments` ADD `gateway_fee_paise` integer;