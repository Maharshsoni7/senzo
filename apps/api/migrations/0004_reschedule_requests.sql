CREATE TABLE `reschedule_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`from_date` text NOT NULL,
	`from_slot` text NOT NULL,
	`date` text NOT NULL,
	`slot` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`answered_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "from_slot_valid" CHECK("reschedule_requests"."from_slot" IN ('lunch', 'dinner', 'late')),
	CONSTRAINT "slot_valid" CHECK("reschedule_requests"."slot" IN ('lunch', 'dinner', 'late')),
	CONSTRAINT "status_valid" CHECK("reschedule_requests"."status" IN ('pending', 'accepted', 'declined'))
);
--> statement-breakpoint
CREATE INDEX `reschedule_requests_booking_idx` ON `reschedule_requests` (`booking_id`);