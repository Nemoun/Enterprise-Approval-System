-- CreateTable
CREATE TABLE `purchase_requests` (
    `application_id` BIGINT NOT NULL,
    `reason` TEXT NOT NULL,
    `expected_arrival_date` DATE NOT NULL,
    `budget_cents` BIGINT NOT NULL,
    `project` VARCHAR(100) NULL,
    `chosen_supplier_id` BIGINT NULL,
    `choice_reason` TEXT NULL,
    `single_source_reason` TEXT NULL,
    `remark` TEXT NULL,

    UNIQUE INDEX `purchase_requests_chosen_supplier_id_key`(`chosen_supplier_id`),
    PRIMARY KEY (`application_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `spec` VARCHAR(100) NULL,
    `quantity` INTEGER NOT NULL,
    `unit` VARCHAR(20) NOT NULL,
    `unit_price_cents` BIGINT NOT NULL,
    `amount_cents` BIGINT NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_quotes` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `supplier_name` VARCHAR(100) NOT NULL,
    `quote_date` DATE NOT NULL,
    `quote_amount_cents` BIGINT NULL,
    `detail` TEXT NULL,
    `link` VARCHAR(255) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_requests` (
    `application_id` BIGINT NOT NULL,
    `description` TEXT NOT NULL,
    `linked_application_id` BIGINT NULL,
    `remark` TEXT NULL,

    PRIMARY KEY (`application_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_types` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `expense_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `type_id` BIGINT NOT NULL,
    `occurred_date` DATE NOT NULL,
    `purpose` VARCHAR(255) NOT NULL,
    `amount_cents` BIGINT NOT NULL,
    `no_receipt` BOOLEAN NOT NULL DEFAULT false,
    `no_receipt_reason` VARCHAR(255) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `files` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `kind` VARCHAR(20) NOT NULL,
    `uploader_id` BIGINT NOT NULL,
    `filename` VARCHAR(255) NOT NULL,
    `stored_path` VARCHAR(500) NOT NULL,
    `mime_type` VARCHAR(50) NOT NULL,
    `size_bytes` BIGINT NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `receipt_no` VARCHAR(50) NULL,
    `uploaded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `files_stored_path_key`(`stored_path`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `file_links` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `file_id` BIGINT NOT NULL,
    `usage_type` ENUM('EXPENSE_ITEM', 'QUOTE_ATTACHMENT', 'QUOTE_SCREENSHOT', 'GENERAL_ATTACHMENT') NOT NULL,
    `expense_item_id` BIGINT NULL,
    `supplier_quote_id` BIGINT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `file_links_application_id_file_id_key`(`application_id`, `file_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `purchase_requests` ADD CONSTRAINT `purchase_requests_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_requests` ADD CONSTRAINT `purchase_requests_chosen_supplier_id_fkey` FOREIGN KEY (`chosen_supplier_id`) REFERENCES `supplier_quotes`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_quotes` ADD CONSTRAINT `supplier_quotes_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_requests` ADD CONSTRAINT `expense_requests_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_requests` ADD CONSTRAINT `expense_requests_linked_application_id_fkey` FOREIGN KEY (`linked_application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_items` ADD CONSTRAINT `expense_items_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_items` ADD CONSTRAINT `expense_items_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `expense_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `files` ADD CONSTRAINT `files_uploader_id_fkey` FOREIGN KEY (`uploader_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `file_links` ADD CONSTRAINT `file_links_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `file_links` ADD CONSTRAINT `file_links_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `file_links` ADD CONSTRAINT `file_links_expense_item_id_fkey` FOREIGN KEY (`expense_item_id`) REFERENCES `expense_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `file_links` ADD CONSTRAINT `file_links_supplier_quote_id_fkey` FOREIGN KEY (`supplier_quote_id`) REFERENCES `supplier_quotes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
