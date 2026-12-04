-- AlterTable
ALTER TABLE `applications` ADD COLUMN `form_data` JSON NULL,
    ADD COLUMN `template_version_id` BIGINT NULL;

-- AlterTable
ALTER TABLE `process_instances` ADD COLUMN `template_version_id` BIGINT NULL;

-- AlterTable
ALTER TABLE `file_links` ADD COLUMN `field_key` VARCHAR(40) NULL,
    MODIFY `usage_type` ENUM('EXPENSE_ITEM', 'QUOTE_ATTACHMENT', 'QUOTE_SCREENSHOT', 'GENERAL_ATTACHMENT', 'CUSTOM_FIELD') NOT NULL;

-- CreateTable
CREATE TABLE `process_templates` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `status` ENUM('ENABLED', 'DISABLED') NOT NULL DEFAULT 'DISABLED',
    `current_version_id` BIGINT NULL,
    `created_by` BIGINT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `process_templates_current_version_id_key`(`current_version_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `template_versions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `template_id` BIGINT NOT NULL,
    `version_no` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `applicable_departments` JSON NOT NULL,
    `form_schema` JSON NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `published_by` BIGINT NULL,
    `published_at` DATETIME(3) NULL,

    INDEX `template_versions_template_id_status_idx`(`template_id`, `status`),
    UNIQUE INDEX `template_versions_template_id_version_no_key`(`template_id`, `version_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `template_nodes` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `template_version_id` BIGINT NOT NULL,
    `seq` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `assignee_rule` JSON NOT NULL,
    `merge_rule` ENUM('SINGLE', 'ANY') NOT NULL DEFAULT 'SINGLE',

    UNIQUE INDEX `template_nodes_template_version_id_seq_key`(`template_version_id`, `seq`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `file_links_application_id_field_key_idx` ON `file_links`(`application_id`, `field_key`);

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_template_version_id_fkey` FOREIGN KEY (`template_version_id`) REFERENCES `template_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_instances` ADD CONSTRAINT `process_instances_template_version_id_fkey` FOREIGN KEY (`template_version_id`) REFERENCES `template_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_templates` ADD CONSTRAINT `process_templates_current_version_id_fkey` FOREIGN KEY (`current_version_id`) REFERENCES `template_versions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `process_templates` ADD CONSTRAINT `process_templates_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `template_versions` ADD CONSTRAINT `template_versions_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `process_templates`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `template_versions` ADD CONSTRAINT `template_versions_published_by_fkey` FOREIGN KEY (`published_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `template_nodes` ADD CONSTRAINT `template_nodes_template_version_id_fkey` FOREIGN KEY (`template_version_id`) REFERENCES `template_versions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
